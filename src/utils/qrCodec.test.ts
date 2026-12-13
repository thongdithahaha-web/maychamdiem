import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeChamNhanhQr, encodeExamKeyQr, encodeResultSlipQr } from './qrCodec';
import { DEMO_EXAMS, DEMO_SUBMISSIONS } from './demoData';

test('encodeExamKeyQr and decodeChamNhanhQr roundtrip accurately with checksum', () => {
  const exam = DEMO_EXAMS[0];
  const encoded = encodeExamKeyQr(exam);
  assert.ok(encoded.startsWith('CN25:KEY:'));

  const decoded = decodeChamNhanhQr(encoded);
  assert.ok(decoded !== null && decoded.kind === 'exam-key');
  assert.equal(decoded.exam.title, exam.title);
  assert.equal(decoded.exam.examCode, exam.examCode);
  assert.equal(decoded.exam.part1Count, exam.part1Count);
  assert.deepEqual(decoded.exam.part1Key.slice(0, 12), exam.part1Key.slice(0, 12));
  assert.deepEqual(decoded.exam.part2Key.slice(0, 4), exam.part2Key.slice(0, 4));
  assert.deepEqual(decoded.exam.part3Key.slice(0, 6), exam.part3Key.slice(0, 6));
});

test('encodeResultSlipQr and decodeChamNhanhQr roundtrip student score ticket', () => {
  const sub = DEMO_SUBMISSIONS[0];
  const encoded = encodeResultSlipQr(sub);
  assert.ok(encoded.startsWith('CN25:RES:'));

  const decoded = decodeChamNhanhQr(encoded);
  assert.ok(decoded !== null && decoded.kind === 'student-result');
  assert.equal(decoded.studentId, sub.studentId);
  assert.equal(decoded.totalScore, sub.totalScore);
  assert.equal(decoded.examCode, sub.examCode);
});

test('decodeChamNhanhQr rejects tampered checksum or foreign QR strings', () => {
  const encoded = encodeExamKeyQr(DEMO_EXAMS[0]);
  const tampered = encoded.slice(0, -1) + (encoded.endsWith('A') ? 'B' : 'A');
  assert.equal(decodeChamNhanhQr(tampered), null);
  assert.equal(decodeChamNhanhQr('https://example.com'), null);
  assert.equal(decodeChamNhanhQr(''), null);
});
