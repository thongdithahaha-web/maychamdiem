import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMaxScore,
  computeClassStats,
  exportSubmissionsToCsv,
  gradeSheet,
  normalizeShortAnswer,
  parseQuickPart1Text,
  parseQuickPart2Text,
  parseQuickPart3Text,
  scorePart2Tiered,
} from './scoring';
import { DEMO_EXAMS, DEMO_SUBMISSIONS } from './demoData';

test('scorePart2Tiered applies exact 2025 Ministry of Education tiered rules', () => {
  assert.equal(scorePart2Tiered(0, 1.0), 0);
  assert.equal(scorePart2Tiered(1, 1.0), 0.1);
  assert.equal(scorePart2Tiered(2, 1.0), 0.25);
  assert.equal(scorePart2Tiered(3, 1.0), 0.5);
  assert.equal(scorePart2Tiered(4, 1.0), 1.0);
});

test('normalizeShortAnswer normalizes Vietnamese comma decimals and trailing zeroes', () => {
  assert.equal(normalizeShortAnswer('-1,5'), '-1.5');
  assert.equal(normalizeShortAnswer('-1.50'), '-1.5');
  assert.equal(normalizeShortAnswer(' 24,80 '), '24.8');
  assert.equal(normalizeShortAnswer('0,0'), '0');
  assert.equal(normalizeShortAnswer(''), '');
});

test('gradeSheet calculates total score accurately across Parts I, II, and III', () => {
  const mathExam = DEMO_EXAMS[0]; // 12*0.25 + 4*1.0 + 6*0.5 = 10.0
  assert.equal(calculateMaxScore(mathExam), 10);

  const perfect = gradeSheet(mathExam, {
    part1Answers: mathExam.part1Key,
    part2Answers: mathExam.part2Key,
    part3Answers: ['-1.5', '24,80', '12', '0.75', '18', '5,5'],
  });
  assert.equal(perfect.totalScore, 10);
  assert.equal(perfect.part1Score, 3);
  assert.equal(perfect.part2Score, 4);
  assert.equal(perfect.part3Score, 3);

  // One wrong in Part I (-0.25), one sub wrong in Part II Q1 (3/4 = 0.5 instead of 1.0 -> -0.5), one blank in Part III (-0.5)
  const partialP1 = [...mathExam.part1Key];
  partialP1[0] = 'D'; // expected A
  const partialP2 = [...mathExam.part2Key];
  partialP2[0] = 'DSDD'; // expected DSDS -> 3/4 correct -> 0.5
  const partialP3 = [...mathExam.part3Key];
  partialP3[2] = ''; // blank
  const partial = gradeSheet(mathExam, {
    part1Answers: partialP1,
    part2Answers: partialP2,
    part3Answers: partialP3,
  });
  assert.equal(partial.part1Score, 2.75);
  assert.equal(partial.part2Score, 3.5);
  assert.equal(partial.part3Score, 2.5);
  assert.equal(partial.totalScore, 8.75);
});

test('quick text parsers handle numbered and compact formats', () => {
  const p1Numbered = parseQuickPart1Text('1A 2.C 3:B 4-D', 12);
  assert.deepEqual(p1Numbered.slice(0, 4), ['A', 'C', 'B', 'D']);

  const p1Seq = parseQuickPart1Text('ACBD', 12);
  assert.deepEqual(p1Seq.slice(0, 4), ['A', 'C', 'B', 'D']);

  const p2 = parseQuickPart2Text('1: ĐSĐS 2: SĐĐS', 4);
  assert.deepEqual(p2.slice(0, 2), ['DSDS', 'SDDS']);

  const p3 = parseQuickPart3Text('1: -1,5 | 2: 24,8 | 3: 12', 6);
  assert.deepEqual(p3.slice(0, 3), ['-1,5', '24,8', '12']);
});

test('computeClassStats and exportSubmissionsToCsv produce accurate summaries', () => {
  const stats = computeClassStats(DEMO_SUBMISSIONS, DEMO_EXAMS[0]);
  assert.equal(stats.count, DEMO_SUBMISSIONS.length);
  assert.ok(stats.highest >= stats.average && stats.average >= stats.lowest);
  assert.ok(stats.hardestQuestions.length > 0);

  const csv = exportSubmissionsToCsv(DEMO_SUBMISSIONS);
  assert.ok(csv.startsWith('\uFEFFSTT,Số báo danh'));
  assert.ok(csv.includes('Nguyễn Gia Bảo'));
});
