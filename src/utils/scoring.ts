import type {
  ExamConfig,
  ExamPresetId,
  ExamPresetTemplate,
  GradeBreakdown,
  GradedSubmission,
  Part1ItemResult,
  Part2ItemResult,
  Part3ItemResult,
} from '../types/omr';

export const EXAM_PRESETS: Record<ExamPresetId, ExamPresetTemplate> = {
  toan10_dn: {
    id: 'toan10_dn',
    label: 'Toán 10 Đà Nẵng (10đ TN)',
    subject: 'Toán 10',
    summary: '12 câu P.I (3đ) · 4 câu P.II Đ/S (4đ) · 6 câu P.III TLN (3đ)',
    part1Count: 12,
    part2Count: 4,
    part3Count: 6,
    part1PointEach: 0.25,
    part2MaxPerQ: 1.0,
    part3PointEach: 0.5,
  },
  toan10_hk: {
    id: 'toan10_hk',
    label: 'Toán 10 Đà Nẵng (7đ TN + 3đ TL)',
    subject: 'Toán 10',
    summary: '12 câu P.I (3đ) · 2 câu P.II Đ/S (2đ) · 4 câu P.III TLN (2đ)',
    part1Count: 12,
    part2Count: 2,
    part3Count: 4,
    part1PointEach: 0.25,
    part2MaxPerQ: 1.0,
    part3PointEach: 0.5,
  },
  ly10_dn: {
    id: 'ly10_dn',
    label: 'Vật lý 10 Đà Nẵng (7đ TN + 3đ TL)',
    subject: 'Vật lý 10',
    summary: '12 câu P.I (3đ) · 2 câu P.II Đ/S (2đ) · 4 câu P.III TLN (2đ)',
    part1Count: 12,
    part2Count: 2,
    part3Count: 4,
    part1PointEach: 0.25,
    part2MaxPerQ: 1.0,
    part3PointEach: 0.5,
  },
  ly10_full: {
    id: 'ly10_full',
    label: 'Vật lý 10 (10đ TN)',
    subject: 'Vật lý 10',
    summary: '18 câu P.I (4,5đ) · 4 câu P.II Đ/S (4đ) · 6 câu P.III TLN (1,5đ)',
    part1Count: 18,
    part2Count: 4,
    part3Count: 6,
    part1PointEach: 0.25,
    part2MaxPerQ: 1.0,
    part3PointEach: 0.25,
  },
  hoa10_dn: {
    id: 'hoa10_dn',
    label: 'Hóa học 10 Đà Nẵng (7đ TN + 3đ TL)',
    subject: 'Hóa học 10',
    summary: '12 câu P.I (3đ) · 2 câu P.II Đ/S (2đ) · 4 câu P.III TLN (2đ)',
    part1Count: 12,
    part2Count: 2,
    part3Count: 4,
    part1PointEach: 0.25,
    part2MaxPerQ: 1.0,
    part3PointEach: 0.5,
  },
  hoa10_full: {
    id: 'hoa10_full',
    label: 'Hóa học 10 (10đ TN)',
    subject: 'Hóa học 10',
    summary: '18 câu P.I (4,5đ) · 4 câu P.II Đ/S (4đ) · 6 câu P.III TLN (1,5đ)',
    part1Count: 18,
    part2Count: 4,
    part3Count: 6,
    part1PointEach: 0.25,
    part2MaxPerQ: 1.0,
    part3PointEach: 0.25,
  },
  custom: {
    id: 'custom',
    label: 'Tùy chỉnh (Toán/Lý/Hóa 10)',
    subject: 'Toán 10',
    summary: 'Tự nhập số câu và thang điểm từng phần',
    part1Count: 12,
    part2Count: 2,
    part3Count: 4,
    part1PointEach: 0.25,
    part2MaxPerQ: 1.0,
    part3PointEach: 0.5,
  },
};

export function roundScore(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Official 2025 Vietnamese Ministry of Education (Bộ GD&ĐT) tiered scoring for Part II (Đúng/Sai):
 * 1 correct = 10% (0.10), 2 correct = 25% (0.25), 3 correct = 50% (0.50), 4 correct = 100% (1.00).
 */
export function scorePart2Tiered(correctSubCount: number, maxPointsPerQuestion: number): number {
  const ratioMap: Record<number, number> = {
    0: 0,
    1: 0.1,
    2: 0.25,
    3: 0.5,
    4: 1.0,
  };
  const clamped = Math.max(0, Math.min(4, Math.floor(correctSubCount)));
  return roundScore(ratioMap[clamped] * maxPointsPerQuestion);
}

/**
 * Normalizes a Part III short-answer numeric string so "-1,5" matches "-1.5" and "2,50" matches "2,5".
 */
export function normalizeShortAnswer(raw: string): string {
  const cleaned = (raw ?? '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/,/g, '.')
    .replace(/−/g, '-');
  if (!cleaned) return '';
  const asNum = Number(cleaned);
  if (!Number.isNaN(asNum) && Number.isFinite(asNum)) {
    return Object.is(asNum, -0) ? '0' : String(asNum);
  }
  return cleaned.toUpperCase();
}

export function normalizePart2String(raw: string): string {
  const clean = (raw ?? '')
    .toUpperCase()
    .replace(/Đ/g, 'D')
    .replace(/T/g, 'D')
    .replace(/F/g, 'S')
    .replace(/[^DSX-]/g, '');
  return clean.padEnd(4, '-').slice(0, 4);
}

export function calculateMaxScore(exam: Pick<ExamConfig, 'part1Count' | 'part2Count' | 'part3Count' | 'part1PointEach' | 'part2MaxPerQ' | 'part3PointEach'>): number {
  return roundScore(
    exam.part1Count * exam.part1PointEach +
      exam.part2Count * exam.part2MaxPerQ +
      exam.part3Count * exam.part3PointEach
  );
}

export function gradeSheet(
  exam: ExamConfig,
  answers: {
    part1Answers: string[];
    part2Answers: string[];
    part3Answers: string[];
  }
): GradeBreakdown {
  const part1Details: Part1ItemResult[] = [];
  let part1Score = 0;
  let part1CorrectCount = 0;

  for (let i = 0; i < exam.part1Count; i++) {
    const expected = (exam.part1Key[i] ?? '').trim().toUpperCase();
    const actual = (answers.part1Answers[i] ?? '').trim().toUpperCase();
    const isMulti = actual === 'MULTI';
    const isBlank = actual === '' || actual === '-';
    const isCorrect = expected !== '' && !isMulti && actual === expected;
    const earned = isCorrect ? roundScore(exam.part1PointEach) : 0;
    if (isCorrect) part1CorrectCount += 1;
    part1Score = roundScore(part1Score + earned);
    part1Details.push({
      question: i + 1,
      expected,
      actual: isBlank ? '' : actual,
      isCorrect,
      isBlank,
      isMulti,
      earned,
      maxPoints: exam.part1PointEach,
    });
  }

  const part2Details: Part2ItemResult[] = [];
  let part2Score = 0;
  let part2FullCorrectCount = 0;
  const subLabels: Array<'a' | 'b' | 'c' | 'd'> = ['a', 'b', 'c', 'd'];

  for (let i = 0; i < exam.part2Count; i++) {
    const expected = normalizePart2String(exam.part2Key[i] ?? '----');
    const actual = normalizePart2String(answers.part2Answers[i] ?? '----');
    let correctCount = 0;
    const subResults = subLabels.map((sub, idx) => {
      const expChar = expected[idx] ?? '-';
      const actChar = actual[idx] ?? '-';
      const isCorrect = (expChar === 'D' || expChar === 'S') && actChar === expChar;
      if (isCorrect) correctCount += 1;
      return {
        sub,
        expected: expChar,
        actual: actChar,
        isCorrect,
      };
    });
    const earned = scorePart2Tiered(correctCount, exam.part2MaxPerQ);
    if (correctCount === 4) part2FullCorrectCount += 1;
    part2Score = roundScore(part2Score + earned);
    part2Details.push({
      question: i + 1,
      expected,
      actual,
      subResults,
      correctCount,
      earned,
      maxPoints: exam.part2MaxPerQ,
    });
  }

  const part3Details: Part3ItemResult[] = [];
  let part3Score = 0;
  let part3CorrectCount = 0;

  for (let i = 0; i < exam.part3Count; i++) {
    const expected = (exam.part3Key[i] ?? '').trim();
    const actual = (answers.part3Answers[i] ?? '').trim();
    const isBlank = actual === '';
    const normExp = normalizeShortAnswer(expected);
    const normAct = normalizeShortAnswer(actual);
    const isCorrect = normExp !== '' && normAct === normExp;
    const earned = isCorrect ? roundScore(exam.part3PointEach) : 0;
    if (isCorrect) part3CorrectCount += 1;
    part3Score = roundScore(part3Score + earned);
    part3Details.push({
      question: i + 1,
      expected,
      actual,
      isCorrect,
      isBlank,
      earned,
      maxPoints: exam.part3PointEach,
    });
  }

  const part1Max = roundScore(exam.part1Count * exam.part1PointEach);
  const part2Max = roundScore(exam.part2Count * exam.part2MaxPerQ);
  const part3Max = roundScore(exam.part3Count * exam.part3PointEach);
  const maxScore = roundScore(part1Max + part2Max + part3Max);
  const totalScore = roundScore(part1Score + part2Score + part3Score);

  return {
    totalScore,
    maxScore,
    part1Score,
    part1Max,
    part1CorrectCount,
    part2Score,
    part2Max,
    part2FullCorrectCount,
    part3Score,
    part3Max,
    part3CorrectCount,
    part1Details,
    part2Details,
    part3Details,
  };
}

/**
 * Parses quick text input for Part I (e.g., "1A 2B 3C 4D" or "1.A 2.B" or "ABCDABCD").
 */
export function parseQuickPart1Text(input: string, maxCount = 40): string[] {
  const result = Array.from({ length: maxCount }, () => '');
  const trimmed = input.trim();
  if (!trimmed) return result;

  // Check for numbered pairs like "1A", "1.A", "1: A", "12-D"
  const numberedMatches = [...trimmed.matchAll(/(\d{1,2})\s*[.:)\-]?\s*([A-Da-d])\b/g)];
  if (numberedMatches.length > 0) {
    for (const m of numberedMatches) {
      const qNum = parseInt(m[1], 10);
      const ans = m[2].toUpperCase();
      if (qNum >= 1 && qNum <= maxCount) {
        result[qNum - 1] = ans;
      }
    }
    return result;
  }

  // Otherwise take sequential A/B/C/D characters
  const letters = trimmed.toUpperCase().replace(/[^ABCD]/g, '');
  for (let i = 0; i < Math.min(letters.length, maxCount); i++) {
    result[i] = letters[i];
  }
  return result;
}

/**
 * Parses quick text input for Part II (e.g., "1: ĐSĐS 2: SĐĐS" or "DSDS SDDS DDSS SSSD").
 */
export function parseQuickPart2Text(input: string, maxCount = 8): string[] {
  const result = Array.from({ length: maxCount }, () => '----');
  const trimmed = input.trim();
  if (!trimmed) return result;

  const normalized = trimmed.toUpperCase().replace(/Đ/g, 'D');
  const numberedMatches = [...normalized.matchAll(/(\d)\s*[.:)\-]?\s*([DS\-]{4})/g)];
  if (numberedMatches.length > 0) {
    for (const m of numberedMatches) {
      const qNum = parseInt(m[1], 10);
      if (qNum >= 1 && qNum <= maxCount) {
        result[qNum - 1] = m[2];
      }
    }
    return result;
  }

  const chunks = normalized.match(/[DS\-]{4}/g);
  if (chunks) {
    for (let i = 0; i < Math.min(chunks.length, maxCount); i++) {
      result[i] = chunks[i];
    }
  }
  return result;
}

/**
 * Parses quick text input for Part III (e.g., "1: -1,5 | 2: 24,8 | 3: 120" or "-1,5 ; 24,8 ; 120").
 */
export function parseQuickPart3Text(input: string, maxCount = 6): string[] {
  const result = Array.from({ length: maxCount }, () => '');
  const trimmed = input.trim();
  if (!trimmed) return result;

  const tokens = trimmed
    .split(/[|;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let sequentialIdx = 0;
  for (const token of tokens) {
    const numbered = token.match(/^(\d)\s*[.:)\-]\s*(.+)$/);
    if (numbered) {
      const qNum = parseInt(numbered[1], 10);
      const val = numbered[2].trim().slice(0, 6);
      if (qNum >= 1 && qNum <= maxCount) {
        result[qNum - 1] = val;
      }
    } else if (sequentialIdx < maxCount) {
      result[sequentialIdx] = token.slice(0, 6);
      sequentialIdx += 1;
    }
  }
  return result;
}

export interface ClassStats {
  count: number;
  average: number;
  highest: number;
  lowest: number;
  passRate: number; // >= 50% of maxScore
  excellentRate: number; // >= 80% of maxScore
  distribution: Array<{ bucket: string; count: number }>;
  hardestQuestions: Array<{ label: string; accuracy: number; wrongCount: number }>;
}

export function computeClassStats(
  submissions: GradedSubmission[],
  exam?: ExamConfig
): ClassStats {
  if (submissions.length === 0) {
    return {
      count: 0,
      average: 0,
      highest: 0,
      lowest: 0,
      passRate: 0,
      excellentRate: 0,
      distribution: [
        { bucket: '0–4', count: 0 },
        { bucket: '4–6', count: 0 },
        { bucket: '6–8', count: 0 },
        { bucket: '8–9', count: 0 },
        { bucket: '9–10', count: 0 },
      ],
      hardestQuestions: [],
    };
  }

  const scores = submissions.map((s) => s.totalScore);
  const sum = scores.reduce((acc, v) => acc + v, 0);
  const average = roundScore(sum / submissions.length);
  const highest = Math.max(...scores);
  const lowest = Math.min(...scores);

  const passCount = submissions.filter((s) => s.maxScore > 0 && s.totalScore / s.maxScore >= 0.5).length;
  const excellentCount = submissions.filter((s) => s.maxScore > 0 && s.totalScore / s.maxScore >= 0.8).length;

  const buckets = [
    { bucket: '0–4', count: 0 },
    { bucket: '4–6', count: 0 },
    { bucket: '6–8', count: 0 },
    { bucket: '8–9', count: 0 },
    { bucket: '9–10', count: 0 },
  ];

  for (const s of submissions) {
    const normalized10 = s.maxScore > 0 ? (s.totalScore / s.maxScore) * 10 : s.totalScore;
    if (normalized10 < 4) buckets[0].count += 1;
    else if (normalized10 < 6) buckets[1].count += 1;
    else if (normalized10 < 8) buckets[2].count += 1;
    else if (normalized10 < 9) buckets[3].count += 1;
    else buckets[4].count += 1;
  }

  const hardestQuestions: Array<{ label: string; accuracy: number; wrongCount: number }> = [];
  if (exam) {
    for (let i = 0; i < exam.part1Count; i++) {
      const exp = (exam.part1Key[i] ?? '').trim().toUpperCase();
      if (!exp) continue;
      let wrong = 0;
      for (const s of submissions) {
        if ((s.part1Answers[i] ?? '').toUpperCase() !== exp) wrong += 1;
      }
      hardestQuestions.push({
        label: `Phần I · Câu ${i + 1}`,
        wrongCount: wrong,
        accuracy: Math.round(((submissions.length - wrong) / submissions.length) * 100),
      });
    }
    for (let i = 0; i < exam.part2Count; i++) {
      const exp = normalizePart2String(exam.part2Key[i] ?? '----');
      if (exp === '----') continue;
      let wrong = 0;
      for (const s of submissions) {
        const act = normalizePart2String(s.part2Answers[i] ?? '----');
        if (act !== exp) wrong += 1;
      }
      hardestQuestions.push({
        label: `Phần II · Câu ${i + 1}`,
        wrongCount: wrong,
        accuracy: Math.round(((submissions.length - wrong) / submissions.length) * 100),
      });
    }
    for (let i = 0; i < exam.part3Count; i++) {
      const exp = normalizeShortAnswer(exam.part3Key[i] ?? '');
      if (!exp) continue;
      let wrong = 0;
      for (const s of submissions) {
        if (normalizeShortAnswer(s.part3Answers[i] ?? '') !== exp) wrong += 1;
      }
      hardestQuestions.push({
        label: `Phần III · Câu ${i + 1}`,
        wrongCount: wrong,
        accuracy: Math.round(((submissions.length - wrong) / submissions.length) * 100),
      });
    }
    hardestQuestions.sort((a, b) => a.accuracy - b.accuracy || b.wrongCount - a.wrongCount);
  }

  return {
    count: submissions.length,
    average,
    highest,
    lowest,
    passRate: Math.round((passCount / submissions.length) * 100),
    excellentRate: Math.round((excellentCount / submissions.length) * 100),
    distribution: buckets,
    hardestQuestions: hardestQuestions.slice(0, 6),
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportSubmissionsToCsv(submissions: GradedSubmission[]): string {
  const headers = [
    'STT',
    'Số báo danh',
    'Họ tên thí sinh',
    'Mã đề',
    'Tên kỳ thi',
    'Điểm Phần I',
    'Điểm Phần II',
    'Điểm Phần III',
    'Tổng điểm',
    'Thang điểm',
    'Độ tin cậy (%)',
    'Chế độ chấm',
    'Thời gian chấm',
  ];
  const rows = submissions.map((s, idx) => [
    idx + 1,
    s.studentId || 'Chưa rõ',
    s.studentName || '',
    s.examCode || '',
    s.examTitle,
    s.part1Score.toFixed(2),
    s.part2Score.toFixed(2),
    s.part3Score.toFixed(2),
    s.totalScore.toFixed(2),
    s.maxScore.toFixed(2),
    Math.round(s.confidence),
    s.engine === 'gemini-vision' ? 'AI Vision' : s.engine === 'local-omr' ? 'OMR Cục bộ' : 'Thủ công',
    s.createdAt,
  ]);

  const bom = '\uFEFF';
  return (
    bom +
    [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n')
  );
}
