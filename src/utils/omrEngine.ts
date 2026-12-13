import type { DetectedSheetData, ExamConfig, GradeBreakdown, Point2D } from '../types/omr';
import {
  getExamCodeBubble,
  getPart1Bubble,
  getPart2Bubble,
  getPart3Bubble,
  getStudentIdBubble,
  mapNormalizedToImage,
  PART3_ROW_SYMBOLS,
  USER_SAMPLE_CORNER_RATIOS,
} from './sheetTemplate';

export interface PixelSurface {
  width: number;
  height: number;
  data: Uint8ClampedArray; // RGBA
}

export interface BubbleSample {
  innerDarkness: number; // 0..1 (higher = darker)
  ringBrightness: number; // 0..1 (local paper luminance)
  contrastScore: number; // relative fill score (0..1)
}

function getLuminanceAt(surface: PixelSurface, x: number, y: number): number {
  const xi = Math.max(0, Math.min(surface.width - 1, Math.round(x)));
  const yi = Math.max(0, Math.min(surface.height - 1, Math.round(y)));
  const idx = (yi * surface.width + xi) * 4;
  const r = surface.data[idx];
  const g = surface.data[idx + 1];
  const b = surface.data[idx + 2];
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/**
 * Samples the interior of a circular bubble vs its immediate surrounding paper ring.
 * Returns a shadow-invariant contrast score in [0, 1].
 */
export function sampleBubbleFill(
  surface: PixelSurface,
  centerX: number,
  centerY: number,
  radiusPx: number
): BubbleSample {
  const rInner = Math.max(2, radiusPx * 0.65);
  const rRingMin = Math.max(rInner + 2, radiusPx * 1.15);
  const rRingMax = Math.max(rRingMin + 2, radiusPx * 1.6);

  let innerSum = 0;
  let innerCount = 0;
  let ringSum = 0;
  let ringCount = 0;

  const box = Math.ceil(rRingMax);
  const step = box > 14 ? 2 : 1;

  for (let dy = -box; dy <= box; dy += step) {
    for (let dx = -box; dx <= box; dx += step) {
      const dist = Math.hypot(dx, dy);
      if (dist <= rInner) {
        innerSum += getLuminanceAt(surface, centerX + dx, centerY + dy);
        innerCount += 1;
      } else if (dist >= rRingMin && dist <= rRingMax) {
        ringSum += getLuminanceAt(surface, centerX + dx, centerY + dy);
        ringCount += 1;
      }
    }
  }

  const innerAvg = innerCount > 0 ? innerSum / innerCount : 1;
  const ringAvg = ringCount > 0 ? ringSum / ringCount : 0.85;
  const innerDarkness = Math.max(0, Math.min(1, 1 - innerAvg));
  // Relative contrast: how much darker is the bubble interior compared to local surrounding paper?
  const denom = Math.max(0.25, ringAvg);
  const relativeDrop = Math.max(0, (ringAvg - innerAvg) / denom);
  const contrastScore = Math.max(0, Math.min(1, relativeDrop));

  return {
    innerDarkness,
    ringBrightness: ringAvg,
    contrastScore,
  };
}

/**
 * Classifies a row/column of option fill scores into the selected index, blank (-1), or MULTI (-2).
 */
export function pickFilledOption(
  scores: number[],
  absoluteThreshold = 0.24,
  dominanceMargin = 0.08
): { index: number; confidence: number; isMulti: boolean } {
  if (scores.length === 0) return { index: -1, confidence: 1, isMulti: false };

  let bestIdx = 0;
  let bestVal = -1;
  let secondVal = -1;

  for (let i = 0; i < scores.length; i++) {
    const s = scores[i];
    if (s > bestVal) {
      secondVal = bestVal;
      bestVal = s;
      bestIdx = i;
    } else if (s > secondVal) {
      secondVal = s;
    }
  }

  if (bestVal < absoluteThreshold) {
    return { index: -1, confidence: Math.min(1, (absoluteThreshold - bestVal) / absoluteThreshold + 0.6), isMulti: false };
  }

  // If second highest is ALSO clearly filled and close to best, mark MULTI
  if (secondVal >= absoluteThreshold && bestVal - secondVal < dominanceMargin) {
    return { index: -2, confidence: 0.45, isMulti: true };
  }

  const margin = Math.max(0, bestVal - Math.max(0, secondVal));
  const confidence = Math.min(1, 0.72 + margin * 0.8);
  return { index: bestIdx, confidence, isMulti: false };
}

/**
 * Attempts to locate the 4 dark black square fiducial markers in the 4 outer quadrants
 * of the Moon.vn 2025 answer sheet. Falls back gracefully to calibrated ratios.
 */
export function detectSheetCorners(surface: PixelSurface): [Point2D, Point2D, Point2D, Point2D] {
  const { width, height } = surface;
  const fallback: [Point2D, Point2D, Point2D, Point2D] = USER_SAMPLE_CORNER_RATIOS.map((p) => ({
    x: p.x * width,
    y: p.y * height,
  })) as [Point2D, Point2D, Point2D, Point2D];

  const searchRegions = [
    { x0: 0.01, y0: 0.02, x1: 0.16, y1: 0.16, fallback: fallback[0] }, // TL
    { x0: 0.82, y0: 0.02, x1: 0.98, y1: 0.16, fallback: fallback[1] }, // TR
    { x0: 0.82, y0: 0.66, x1: 0.98, y1: 0.96, fallback: fallback[2] }, // BR
    { x0: 0.02, y0: 0.66, x1: 0.18, y1: 0.96, fallback: fallback[3] }, // BL
  ];

  const patchRadius = Math.max(4, Math.round(width * 0.0075));
  const step = Math.max(3, Math.round(width * 0.005));

  const detected = searchRegions.map((reg) => {
    let bestScore = 0;
    let bestPt = reg.fallback;

    const minX = Math.max(patchRadius * 2, Math.floor(reg.x0 * width));
    const maxX = Math.min(width - patchRadius * 2, Math.floor(reg.x1 * width));
    const minY = Math.max(patchRadius * 2, Math.floor(reg.y0 * height));
    const maxY = Math.min(height - patchRadius * 2, Math.floor(reg.y1 * height));

    for (let y = minY; y <= maxY; y += step) {
      for (let x = minX; x <= maxX; x += step) {
        const centerLum = getLuminanceAt(surface, x, y);
        if (centerLum > 0.38) continue;

        // Check if it's a compact dark square surrounded by bright paper
        const sample = sampleBubbleFill(surface, x, y, patchRadius * 1.15);
        if (sample.ringBrightness > 0.45 && sample.contrastScore > bestScore) {
          bestScore = sample.contrastScore;
          bestPt = { x, y };
        }
      }
    }

    return bestScore >= 0.42 ? bestPt : reg.fallback;
  });

  return detected as [Point2D, Point2D, Point2D, Point2D];
}

/**
 * Runs complete on-device OMR detection across SBD, Mã đề, Phần I, Phần II, and Phần III.
 */
export function runLocalOmrAnalysis(
  surface: PixelSurface,
  exam: ExamConfig,
  customCorners?: [Point2D, Point2D, Point2D, Point2D]
): DetectedSheetData {
  const corners = customCorners ?? detectSheetCorners(surface);
  const sheetPixelWidth = Math.hypot(corners[1].x - corners[0].x, corners[1].y - corners[0].y);
  const warnings: string[] = [];
  let confSum = 0;
  let confCount = 0;

  // 1. SBD (8 digits)
  let studentId = '';
  for (let col = 0; col < 8; col++) {
    const scores: number[] = [];
    for (let d = 0; d <= 9; d++) {
      const b = getStudentIdBubble(col, d);
      const pt = mapNormalizedToImage(b.u, b.v, corners);
      scores.push(sampleBubbleFill(surface, pt.x, pt.y, b.radiusU * sheetPixelWidth).contrastScore);
    }
    const pick = pickFilledOption(scores, 0.24, 0.08);
    if (pick.index >= 0) {
      studentId += String(pick.index);
    } else if (pick.isMulti) {
      studentId += '?';
      warnings.push(`SBD cột ${col + 1} tô trùng nhiều ô.`);
    } else {
      studentId += '_';
    }
    confSum += pick.confidence;
    confCount += 1;
  }
  const cleanStudentId = studentId.replace(/_/g, '');

  // 2. Mã đề (4 digits)
  let examCode = '';
  for (let col = 0; col < 4; col++) {
    const scores: number[] = [];
    for (let d = 0; d <= 9; d++) {
      const b = getExamCodeBubble(col, d);
      const pt = mapNormalizedToImage(b.u, b.v, corners);
      scores.push(sampleBubbleFill(surface, pt.x, pt.y, b.radiusU * sheetPixelWidth).contrastScore);
    }
    const pick = pickFilledOption(scores, 0.24, 0.08);
    if (pick.index >= 0) {
      examCode += String(pick.index);
    } else if (pick.isMulti) {
      examCode += '?';
      warnings.push(`Mã đề cột ${col + 1} tô trùng.`);
    } else {
      examCode += '_';
    }
    confSum += pick.confidence;
    confCount += 1;
  }
  const cleanExamCode = examCode.replace(/_/g, '');

  // 3. PHẦN I (40 questions, A-D)
  const optionLetters = ['A', 'B', 'C', 'D'];
  const part1Answers: string[] = Array.from({ length: 40 }, () => '');
  for (let q = 0; q < exam.part1Count; q++) {
    const scores: number[] = [];
    for (let opt = 0; opt < 4; opt++) {
      const b = getPart1Bubble(q, opt);
      const pt = mapNormalizedToImage(b.u, b.v, corners);
      scores.push(sampleBubbleFill(surface, pt.x, pt.y, b.radiusU * sheetPixelWidth).contrastScore);
    }
    const pick = pickFilledOption(scores, 0.24, 0.08);
    if (pick.isMulti) {
      part1Answers[q] = 'MULTI';
      warnings.push(`Phần I · Câu ${q + 1} phát hiện tô hơn 1 đáp án.`);
    } else if (pick.index >= 0) {
      part1Answers[q] = optionLetters[pick.index];
    } else {
      part1Answers[q] = '';
    }
    confSum += pick.confidence;
    confCount += 1;
  }

  // 4. PHẦN II (8 questions × 4 sub-items Đ/S)
  const part2Answers: string[] = Array.from({ length: 8 }, () => '----');
  for (let q = 0; q < exam.part2Count; q++) {
    let chars = '';
    for (let sub = 0; sub < 4; sub++) {
      const bD = getPart2Bubble(q, sub, 0);
      const bS = getPart2Bubble(q, sub, 1);
      const ptD = mapNormalizedToImage(bD.u, bD.v, corners);
      const ptS = mapNormalizedToImage(bS.u, bS.v, corners);
      const sD = sampleBubbleFill(surface, ptD.x, ptD.y, bD.radiusU * sheetPixelWidth).contrastScore;
      const sS = sampleBubbleFill(surface, ptS.x, ptS.y, bS.radiusU * sheetPixelWidth).contrastScore;
      const pick = pickFilledOption([sD, sS], 0.24, 0.08);
      if (pick.isMulti) {
        chars += 'X';
        warnings.push(`Phần II · Câu ${q + 1}${['a', 'b', 'c', 'd'][sub]} tô cả Đúng & Sai.`);
      } else if (pick.index === 0) {
        chars += 'D';
      } else if (pick.index === 1) {
        chars += 'S';
      } else {
        chars += '-';
      }
      confSum += pick.confidence;
      confCount += 1;
    }
    part2Answers[q] = chars;
  }

  // 5. PHẦN III (6 questions × 4 cols)
  const part3Answers: string[] = Array.from({ length: 6 }, () => '');
  for (let q = 0; q < exam.part3Count; q++) {
    let value = '';
    for (let col = 0; col < 4; col++) {
      const candidateSymbols: string[] = [];
      const candidateScores: number[] = [];
      for (let r = 0; r < PART3_ROW_SYMBOLS.length; r++) {
        const b = getPart3Bubble(q, col, r);
        if (!b) continue;
        const pt = mapNormalizedToImage(b.u, b.v, corners);
        candidateSymbols.push(PART3_ROW_SYMBOLS[r]);
        candidateScores.push(
          sampleBubbleFill(surface, pt.x, pt.y, b.radiusU * sheetPixelWidth).contrastScore
        );
      }
      const pick = pickFilledOption(candidateScores, 0.24, 0.08);
      if (pick.index >= 0) {
        value += candidateSymbols[pick.index];
      } else if (pick.isMulti) {
        warnings.push(`Phần III · Câu ${q + 1} cột ${col + 1} tô trùng.`);
      }
      confSum += pick.confidence;
      confCount += 1;
    }
    part3Answers[q] = value;
  }

  if (!cleanStudentId) {
    warnings.push('Chưa nhận diện được Số báo danh (phiếu có thể chưa tô SBD).');
  }
  if (!cleanExamCode) {
    warnings.push('Chưa nhận diện được Mã đề thi (kiểm tra lại ô Mã đề).');
  }

  const confidence = confCount > 0 ? Math.round((confSum / confCount) * 100) : 85;

  return {
    studentId: cleanStudentId,
    examCode: cleanExamCode,
    part1Answers,
    part2Answers,
    part3Answers,
    confidence: Math.max(40, Math.min(99, confidence)),
    warnings,
    engine: 'local-omr',
    corners,
  };
}

/**
 * Draws colored OMR grading annotations (green = correct, red = wrong, cyan = key, amber = blank)
 * onto a canvas holding the student's answer sheet photo.
 */
export function drawGradedOverlay(
  ctx: CanvasRenderingContext2D,
  imageWidth: number,
  imageHeight: number,
  corners: [Point2D, Point2D, Point2D, Point2D],
  exam: ExamConfig,
  breakdown: GradeBreakdown,
  studentId: string,
  examCode: string
): void {
  const sheetW = Math.hypot(corners[1].x - corners[0].x, corners[1].y - corners[0].y);
  const lineW = Math.max(2, sheetW * 0.0032);

  // Draw corner alignment reticle
  ctx.save();
  ctx.strokeStyle = 'rgba(2, 132, 199, 0.85)';
  ctx.lineWidth = lineW;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  ctx.lineTo(corners[1].x, corners[1].y);
  ctx.lineTo(corners[2].x, corners[2].y);
  ctx.lineTo(corners[3].x, corners[3].y);
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);

  for (const pt of corners) {
    ctx.fillStyle = '#0284C7';
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, Math.max(6, sheetW * 0.009), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  const drawRing = (u: number, v: number, radiusU: number, color: string, fillAlpha = 0.22) => {
    const pt = mapNormalizedToImage(u, v, corners);
    const r = Math.max(5, radiusU * sheetW * 1.15);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.fillStyle = color.replace('1)', `${fillAlpha})`);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineW;
    ctx.stroke();
  };

  // Highlight Part I
  const letterIdx: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 };
  for (const item of breakdown.part1Details) {
    const qIdx = item.question - 1;
    const expIdx = letterIdx[item.expected];
    const actIdx = letterIdx[item.actual];
    if (item.isCorrect && actIdx !== undefined) {
      const b = getPart1Bubble(qIdx, actIdx);
      drawRing(b.u, b.v, b.radiusU, 'rgba(5, 150, 105, 1)', 0.28);
    } else {
      if (actIdx !== undefined) {
        const b = getPart1Bubble(qIdx, actIdx);
        drawRing(b.u, b.v, b.radiusU, 'rgba(220, 38, 38, 1)', 0.3);
      }
      if (expIdx !== undefined) {
        const b = getPart1Bubble(qIdx, expIdx);
        drawRing(b.u, b.v, b.radiusU, 'rgba(2, 132, 199, 1)', 0.16);
      }
    }
  }

  // Highlight Part II
  for (const item of breakdown.part2Details) {
    const qIdx = item.question - 1;
    item.subResults.forEach((sr, subIdx) => {
      const actChoice = sr.actual === 'D' ? 0 : sr.actual === 'S' ? 1 : -1;
      const expChoice = sr.expected === 'D' ? 0 : sr.expected === 'S' ? 1 : -1;
      if (sr.isCorrect && actChoice !== -1) {
        const b = getPart2Bubble(qIdx, subIdx, actChoice as 0 | 1);
        drawRing(b.u, b.v, b.radiusU, 'rgba(5, 150, 105, 1)', 0.28);
      } else {
        if (actChoice !== -1) {
          const b = getPart2Bubble(qIdx, subIdx, actChoice as 0 | 1);
          drawRing(b.u, b.v, b.radiusU, 'rgba(220, 38, 38, 1)', 0.3);
        }
        if (expChoice !== -1) {
          const b = getPart2Bubble(qIdx, subIdx, expChoice as 0 | 1);
          drawRing(b.u, b.v, b.radiusU, 'rgba(2, 132, 199, 1)', 0.16);
        }
      }
    });
  }

  // Highlight Part III
  for (const item of breakdown.part3Details) {
    const qIdx = item.question - 1;
    const chars = item.actual.split('');
    const color = item.isCorrect ? 'rgba(5, 150, 105, 1)' : 'rgba(220, 38, 38, 1)';
    chars.slice(0, 4).forEach((ch, colIdx) => {
      const rowIdx = PART3_ROW_SYMBOLS.indexOf(ch as (typeof PART3_ROW_SYMBOLS)[number]);
      if (rowIdx === -1) return;
      const b = getPart3Bubble(qIdx, colIdx, rowIdx);
      if (b) drawRing(b.u, b.v, b.radiusU, color, 0.25);
    });
  }

  // Score stamp in top-left corner of sheet with dynamic width measurement
  const mainText = `${breakdown.totalScore.toFixed(2)} / ${breakdown.maxScore.toFixed(2)}`;
  const subText = `SBD: ${studentId || '---'} · Mã đề: ${examCode || exam.examCode}`;
  const mainFontSize = Math.max(18, Math.round(sheetW * 0.036));
  const subFontSize = Math.max(12, Math.round(sheetW * 0.017));
  const padX = Math.max(14, Math.round(sheetW * 0.02));
  const padY = Math.max(12, Math.round(sheetW * 0.016));

  ctx.font = `700 ${mainFontSize}px "IBM Plex Mono", monospace`;
  const mainW = ctx.measureText(mainText).width;
  ctx.font = `500 ${subFontSize}px "Plus Jakarta Sans", sans-serif`;
  const subW = ctx.measureText(subText).width;

  const stampW = Math.min(imageWidth - 32, Math.max(mainW, subW) + padX * 2);
  const stampH = padY * 2 + mainFontSize + Math.round(subFontSize * 1.55);
  const sx = Math.max(16, corners[0].x + sheetW * 0.02);
  const sy = Math.max(16, corners[0].y + sheetW * 0.02);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.beginPath();
  ctx.roundRect(sx, sy, stampW, stampH, 12);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${mainFontSize}px "IBM Plex Mono", monospace`;
  ctx.fillText(mainText, sx + padX, sy + padY + mainFontSize * 0.85);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = `500 ${subFontSize}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(subText, sx + padX, sy + padY + mainFontSize + subFontSize * 1.25);
  ctx.restore();
}

/**
 * Generates a realistic filled demo sheet on top of the user's real Moon.vn sheet photo
 * by painting soft dark pencil marks inside the exact bubbles for the given answers.
 */
export async function generateDemoFilledSheetDataUrl(
  baseImageUrl: string,
  sampleAnswers: {
    studentId: string;
    examCode: string;
    part1Answers: string[];
    part2Answers: string[];
    part3Answers: string[];
  }
): Promise<{ dataUrl: string; corners: [Point2D, Point2D, Point2D, Point2D] }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Không thể tải ảnh phiếu mẫu.'));
    el.src = baseImageUrl;
  });

  const targetWidth = Math.min(1200, img.naturalWidth);
  const scale = targetWidth / img.naturalWidth;
  const targetHeight = Math.round(img.naturalHeight * scale);

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không thể khởi tạo canvas.');

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const corners: [Point2D, Point2D, Point2D, Point2D] = USER_SAMPLE_CORNER_RATIOS.map((p) => ({
    x: p.x * targetWidth,
    y: p.y * targetHeight,
  })) as [Point2D, Point2D, Point2D, Point2D];

  const sheetW = Math.hypot(corners[1].x - corners[0].x, corners[1].y - corners[0].y);

  const paintPencilBubble = (u: number, v: number, radiusU: number) => {
    const pt = mapNormalizedToImage(u, v, corners);
    const r = Math.max(4, radiusU * sheetW * 0.92);
    const grad = ctx.createRadialGradient(pt.x, pt.y, r * 0.15, pt.x, pt.y, r);
    grad.addColorStop(0, 'rgba(26, 28, 32, 0.94)');
    grad.addColorStop(0.78, 'rgba(34, 37, 42, 0.88)');
    grad.addColorStop(1, 'rgba(48, 52, 58, 0.25)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.fill();
  };

  // Fill SBD
  sampleAnswers.studentId.split('').slice(0, 8).forEach((ch, col) => {
    const digit = parseInt(ch, 10);
    if (!Number.isNaN(digit) && digit >= 0 && digit <= 9) {
      const b = getStudentIdBubble(col, digit);
      paintPencilBubble(b.u, b.v, b.radiusU);
    }
  });

  // Fill Mã đề
  sampleAnswers.examCode.split('').slice(0, 4).forEach((ch, col) => {
    const digit = parseInt(ch, 10);
    if (!Number.isNaN(digit) && digit >= 0 && digit <= 9) {
      const b = getExamCodeBubble(col, digit);
      paintPencilBubble(b.u, b.v, b.radiusU);
    }
  });

  // Fill Phần I
  const letterIdx: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 };
  sampleAnswers.part1Answers.slice(0, 40).forEach((ans, q) => {
    const opt = letterIdx[ans];
    if (opt !== undefined) {
      const b = getPart1Bubble(q, opt);
      paintPencilBubble(b.u, b.v, b.radiusU);
    }
  });

  // Fill Phần II
  sampleAnswers.part2Answers.slice(0, 8).forEach((ansStr, q) => {
    ansStr.split('').slice(0, 4).forEach((ch, sub) => {
      if (ch === 'D' || ch === 'S') {
        const b = getPart2Bubble(q, sub, ch === 'D' ? 0 : 1);
        paintPencilBubble(b.u, b.v, b.radiusU);
      }
    });
  });

  // Fill Phần III
  sampleAnswers.part3Answers.slice(0, 6).forEach((val, q) => {
    const chars = val.trim().replace(/\./g, ',').split('').slice(0, 4);
    chars.forEach((ch, col) => {
      const rowIdx = PART3_ROW_SYMBOLS.indexOf(ch as (typeof PART3_ROW_SYMBOLS)[number]);
      if (rowIdx !== -1) {
        const b = getPart3Bubble(q, col, rowIdx);
        if (b) paintPencilBubble(b.u, b.v, b.radiusU);
      }
    });
  });

  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.92),
    corners,
  };
}
