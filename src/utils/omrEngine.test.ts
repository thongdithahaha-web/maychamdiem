import test from 'node:test';
import assert from 'node:assert/strict';
import { pickFilledOption, runLocalOmrAnalysis, type PixelSurface } from './omrEngine';
import {
  getExamCodeBubble,
  getPart1Bubble,
  getPart2Bubble,
  getPart3Bubble,
  getStudentIdBubble,
  mapNormalizedToImage,
  PART3_ROW_SYMBOLS,
} from './sheetTemplate';
import { DEMO_EXAMS } from './demoData';
import type { Point2D } from '../types/omr';

function createSyntheticSheetSurface(width: number, height: number): PixelSurface {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 242;
    data[i + 1] = 242;
    data[i + 2] = 242;
    data[i + 3] = 255;
  }
  return { width, height, data };
}

function paintCircle(surface: PixelSurface, cx: number, cy: number, radius: number, gray = 25): void {
  const r2 = radius * radius;
  const minX = Math.max(0, Math.floor(cx - radius));
  const maxX = Math.min(surface.width - 1, Math.ceil(cx + radius));
  const minY = Math.max(0, Math.floor(cy - radius));
  const maxY = Math.min(surface.height - 1, Math.ceil(cy + radius));
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r2) {
        const idx = (y * surface.width + x) * 4;
        surface.data[idx] = gray;
        surface.data[idx + 1] = gray;
        surface.data[idx + 2] = gray;
      }
    }
  }
}

test('pickFilledOption detects single filled, blank, and multi-bubble cases', () => {
  assert.equal(pickFilledOption([0.04, 0.62, 0.05, 0.03]).index, 1);
  assert.equal(pickFilledOption([0.05, 0.06, 0.04, 0.02]).index, -1);
  const multi = pickFilledOption([0.58, 0.56, 0.04, 0.03]);
  assert.equal(multi.isMulti, true);
  assert.equal(multi.index, -2);
});

test('runLocalOmrAnalysis decodes synthetic Moon.vn sheet across SBD, Mã đề, and Parts I–III', () => {
  const W = 900;
  const H = 1200;
  const surface = createSyntheticSheetSurface(W, H);
  const corners: [Point2D, Point2D, Point2D, Point2D] = [
    { x: 50, y: 80 },
    { x: 850, y: 80 },
    { x: 850, y: 1100 },
    { x: 50, y: 1100 },
  ];
  const sheetW = 800;

  const paintBubble = (u: number, v: number, radiusU: number) => {
    const pt = mapNormalizedToImage(u, v, corners);
    paintCircle(surface, pt.x, pt.y, radiusU * sheetW, 22);
  };

  // SBD: 01024859
  '01024859'.split('').forEach((d, col) => {
    const b = getStudentIdBubble(col, Number(d));
    paintBubble(b.u, b.v, b.radiusU);
  });

  // Mã đề: 0101
  '0101'.split('').forEach((d, col) => {
    const b = getExamCodeBubble(col, Number(d));
    paintBubble(b.u, b.v, b.radiusU);
  });

  // Part I: first 4 questions A, C, B, D
  const letterIdx: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 };
  ['A', 'C', 'B', 'D'].forEach((ans, q) => {
    const b = getPart1Bubble(q, letterIdx[ans]);
    paintBubble(b.u, b.v, b.radiusU);
  });

  // Part II: Q1 DSDS
  'DSDS'.split('').forEach((ch, sub) => {
    const b = getPart2Bubble(0, sub, ch === 'D' ? 0 : 1);
    paintBubble(b.u, b.v, b.radiusU);
  });

  // Part III: Q1 "-1,5"
  ['-', '1', ',', '5'].forEach((ch, col) => {
    const rIdx = PART3_ROW_SYMBOLS.indexOf(ch as (typeof PART3_ROW_SYMBOLS)[number]);
    const b = getPart3Bubble(0, col, rIdx);
    assert.ok(b !== null);
    paintBubble(b.u, b.v, b.radiusU);
  });

  const result = runLocalOmrAnalysis(surface, DEMO_EXAMS[0], corners);
  assert.equal(result.studentId, '01024859');
  assert.equal(result.examCode, '0101');
  assert.deepEqual(result.part1Answers.slice(0, 4), ['A', 'C', 'B', 'D']);
  assert.equal(result.part2Answers[0], 'DSDS');
  assert.equal(result.part3Answers[0], '-1,5');
});
