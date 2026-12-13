export type DanangSubject = 'Toán 10' | 'Vật lý 10' | 'Hóa học 10';

export type ExamPresetId =
  | 'toan10_dn'
  | 'toan10_hk'
  | 'ly10_dn'
  | 'ly10_full'
  | 'hoa10_dn'
  | 'hoa10_full'
  | 'custom';

export type Part1Choice = '' | 'A' | 'B' | 'C' | 'D' | 'MULTI';
export type Part2SubChoice = '' | 'D' | 'S' | 'MULTI';
export type GradingEngine = 'local-omr' | 'gemini-vision' | 'manual';

export interface WebSourceLink {
  title: string;
  uri: string;
}

export interface ExamQuestionPreview {
  part: 1 | 2 | 3;
  number: number;
  prompt: string;
  options?: string[];
  answerSummary: string;
}

export interface ExamConfig {
  id: string;
  ownerId: string;
  title: string;
  subject: string;
  school?: string;
  term?: string;
  examCode: string; // e.g. "1001"
  preset: ExamPresetId;
  part1Count: number; // 0..40
  part2Count: number; // 0..8
  part3Count: number; // 0..6
  part1PointEach: number;
  part2MaxPerQ: number;
  part3PointEach: number;
  part1Key: string[]; // length up to 40, values 'A'|'B'|'C'|'D'|''
  part2Key: string[]; // length up to 8, values 4-char e.g. 'DSDS' or '----'
  part3Key: string[]; // length up to 6, values numeric string e.g. '-1,5'
  questions?: ExamQuestionPreview[]; // Local study preview (never stored in Firestore doc to stay compact)
  sources?: WebSourceLink[]; // Web citations when fetched online
  createdAt?: string;
  updatedAt?: string;
}

export interface DetectedSheetData {
  studentId: string; // 8 digits SBD
  examCode: string; // 4 digits Mã đề
  part1Answers: string[]; // length 40, 'A'|'B'|'C'|'D'|''|'MULTI'
  part2Answers: string[]; // length 8, 4-char e.g. 'DSD-' ('-' means blank, 'X' means multi)
  part3Answers: string[]; // length 6, e.g. '-1,5'
  confidence: number; // 0..100
  warnings: string[];
  engine: GradingEngine;
  corners?: [Point2D, Point2D, Point2D, Point2D]; // TL, TR, BR, BL in image pixel coordinates
}

export interface Point2D {
  x: number;
  y: number;
}

export interface Part1ItemResult {
  question: number;
  expected: string;
  actual: string;
  isCorrect: boolean;
  isBlank: boolean;
  isMulti: boolean;
  earned: number;
  maxPoints: number;
}

export interface Part2ItemResult {
  question: number;
  expected: string; // 4 chars
  actual: string; // 4 chars
  subResults: Array<{
    sub: 'a' | 'b' | 'c' | 'd';
    expected: string;
    actual: string;
    isCorrect: boolean;
  }>;
  correctCount: number; // 0..4
  earned: number;
  maxPoints: number;
}

export interface Part3ItemResult {
  question: number;
  expected: string;
  actual: string;
  isCorrect: boolean;
  isBlank: boolean;
  earned: number;
  maxPoints: number;
}

export interface GradeBreakdown {
  totalScore: number;
  maxScore: number;
  part1Score: number;
  part1Max: number;
  part1CorrectCount: number;
  part2Score: number;
  part2Max: number;
  part2FullCorrectCount: number;
  part3Score: number;
  part3Max: number;
  part3CorrectCount: number;
  part1Details: Part1ItemResult[];
  part2Details: Part2ItemResult[];
  part3Details: Part3ItemResult[];
}

export interface GradedSubmission {
  id: string;
  ownerId: string;
  examId: string;
  examTitle: string;
  examCode: string;
  studentId: string;
  studentName: string;
  engine: GradingEngine;
  totalScore: number;
  maxScore: number;
  part1Score: number;
  part2Score: number;
  part3Score: number;
  part1Answers: string[];
  part2Answers: string[];
  part3Answers: string[];
  confidence: number;
  createdAt: string;
  updatedAt: string;
  localPreviewUrl?: string; // Never sent to Firestore!
}

export interface ExamPresetTemplate {
  id: ExamPresetId;
  label: string;
  subject: string;
  summary: string;
  part1Count: number;
  part2Count: number;
  part3Count: number;
  part1PointEach: number;
  part2MaxPerQ: number;
  part3PointEach: number;
}
