import type { Point2D } from '../types/omr';

/**
 * Exact normalized bubble coordinates (u, v) in [0, 1] x [0, 1] relative to the
 * 4 outer black corner fiducial squares on the Moon.vn 2025 THPTQG answer sheet:
 *   TL = (0, 0)  |  TR = (1, 0)
 *   BL = (0, 1)  |  BR = (1, 1)
 */

export const USER_SAMPLE_SHEET_URL = '/assets/aistudio/0844a18c793af964a02b_3364f812.jpg';

/**
 * Default normalized ratios of the 4 outer black fiducial squares on the user's attached sheet photo.
 */
export const USER_SAMPLE_CORNER_RATIOS: [Point2D, Point2D, Point2D, Point2D] = [
  { x: 0.031, y: 0.069 }, // TL
  { x: 0.912, y: 0.057 }, // TR
  { x: 0.923, y: 0.755 }, // BR
  { x: 0.085, y: 0.769 }, // BL
];

export interface BubbleCoord {
  u: number;
  v: number;
  radiusU: number;
}

/**
 * Bilinear interpolation mapping normalized sheet coordinate (u, v) to image pixel (x, y)
 * given corners [TL, TR, BR, BL].
 */
export function mapNormalizedToImage(
  u: number,
  v: number,
  corners: [Point2D, Point2D, Point2D, Point2D]
): Point2D {
  const [tl, tr, br, bl] = corners;
  const topX = tl.x + (tr.x - tl.x) * u;
  const topY = tl.y + (tr.y - tl.y) * u;
  const botX = bl.x + (br.x - bl.x) * u;
  const botY = bl.y + (br.y - bl.y) * u;
  return {
    x: topX + (botX - topX) * v,
    y: topY + (botY - topY) * v,
  };
}

/**
 * 7. Số báo danh: 8 columns × 10 rows (digits 0..9)
 */
export function getStudentIdBubble(col: number, digit: number): BubbleCoord {
  const uStart = 0.695;
  const uStep = 0.0228;
  const vStart = 0.095;
  const vStep = 0.0233;
  return {
    u: uStart + col * uStep,
    v: vStart + digit * vStep,
    radiusU: 0.0085,
  };
}

/**
 * 8. Mã đề thi: 4 columns × 10 rows (digits 0..9)
 */
export function getExamCodeBubble(col: number, digit: number): BubbleCoord {
  const uStart = 0.888;
  const uStep = 0.0223;
  const vStart = 0.095;
  const vStep = 0.0233;
  return {
    u: uStart + col * uStep,
    v: vStart + digit * vStep,
    radiusU: 0.0085,
  };
}

/**
 * PHẦN I: 40 questions (index 0..39), optionIndex 0..3 (A, B, C, D)
 */
export function getPart1Bubble(questionIdx: number, optionIdx: number): BubbleCoord {
  const blockIdx = Math.floor(questionIdx / 10); // 0..3
  const rowIdx = questionIdx % 10; // 0..9
  const blockStartsU = [0.088, 0.312, 0.538, 0.764];
  const optionStepU = 0.0448;
  const vStart = 0.398;
  const vStep = 0.0167;
  return {
    u: blockStartsU[blockIdx] + optionIdx * optionStepU,
    v: vStart + rowIdx * vStep,
    radiusU: 0.0095,
  };
}

/**
 * PHẦN II: 8 questions (index 0..7), subIdx 0..3 (a, b, c, d), choiceIdx 0=Đúng, 1=Sai
 */
export function getPart2Bubble(
  questionIdx: number,
  subIdx: number,
  choiceIdx: 0 | 1
): BubbleCoord {
  const blockIdx = Math.floor(questionIdx / 2); // 0..3
  const inBlockQ = questionIdx % 2; // 0 or 1
  const blockStartsU = [0.092, 0.318, 0.543, 0.768];
  const qOffsetU = inBlockQ === 0 ? 0 : 0.088;
  const choiceOffsetU = choiceIdx === 0 ? 0 : 0.040;
  const vStart = 0.630;
  const vStep = 0.0180;
  return {
    u: blockStartsU[blockIdx] + qOffsetU + choiceOffsetU,
    v: vStart + subIdx * vStep,
    radiusU: 0.0092,
  };
}

/**
 * PHẦN III: 6 questions (index 0..5), colIdx 0..3, rowSymbol in ['-', ',', '0'..'9']
 * Returns null if that symbol does not exist in that column on the Moon.vn sheet.
 */
export const PART3_ROW_SYMBOLS = [
  '-',
  ',',
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
] as const;

export function getPart3Bubble(
  questionIdx: number,
  colIdx: number,
  rowIdx: number
): BubbleCoord | null {
  // Row 0 is '-' (only column 0)
  if (rowIdx === 0 && colIdx !== 0) return null;
  // Row 1 is ',' (only columns 1 and 2)
  if (rowIdx === 1 && (colIdx === 0 || colIdx === 3)) return null;

  const qStartsU = [0.072, 0.220, 0.369, 0.517, 0.665, 0.813];
  const colStepU = 0.032;
  const vStart = 0.774;
  const vStep = 0.0172;
  return {
    u: qStartsU[questionIdx] + colIdx * colStepU,
    v: vStart + rowIdx * vStep,
    radiusU: 0.0085,
  };
}
