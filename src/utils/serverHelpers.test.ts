import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyGeminiError,
  extractJsonObject,
  isAuthApiError,
  isRateLimitError,
  isRetryableGeminiError,
} from './serverHelpers.ts';

test('extractJsonObject parses raw JSON, fenced JSON, and JSON wrapped in prose', () => {
  assert.deepEqual(extractJsonObject('{"examCode":"1001"}'), { examCode: '1001' });

  const fenced = 'Đây là đề tìm được:\n```json\n{"title":"Toán 10","examCode":"1002"}\n```\nChúc bạn học tốt!';
  assert.deepEqual(extractJsonObject(fenced), { title: 'Toán 10', examCode: '1002' });

  const prose = 'Kết quả: {"ok": true, "count": 12} kết thúc.';
  assert.deepEqual(extractJsonObject(prose), { ok: true, count: 12 });

  assert.equal(extractJsonObject('không có json ở đây'), null);
});

test('isRateLimitError and classifyGeminiError map 429 RESOURCE_EXHAUSTED cleanly', () => {
  const err = new Error(
    '{"error":{"code":429,"message":"You exceeded your current quota","status":"RESOURCE_EXHAUSTED"}}'
  );
  assert.equal(isRateLimitError(err), true);
  assert.equal(isRetryableGeminiError(err), true);
  const classified = classifyGeminiError(err, 'tìm đề lớp 10 Đà Nẵng');
  assert.equal(classified.status, 429);
  assert.equal(classified.code, 'RESOURCE_EXHAUSTED');
  assert.match(classified.userMessage, /Settings > Secrets/);
  assert.match(classified.userMessage, /OMR Siêu Tốc/);
});

test('isRetryableGeminiError and classifyGeminiError map 503 UNAVAILABLE cleanly', () => {
  const err = new Error(
    '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}'
  );
  assert.equal(isRetryableGeminiError(err), true);
  const classified = classifyGeminiError(err, 'tìm đề lớp 10 Đà Nẵng');
  assert.equal(classified.status, 503);
  assert.equal(classified.code, 'SERVICE_UNAVAILABLE');
  assert.match(classified.userMessage, /503/);
});

test('isAuthApiError and classifyGeminiError map 403 / API_KEY_INVALID cleanly', () => {
  const err = new Error('API_KEY_INVALID: bad key');
  assert.equal(isAuthApiError(err), true);
  const classified = classifyGeminiError(err, 'chấm AI Vision');
  assert.equal(classified.status, 403);
  assert.equal(classified.code, 'AUTH_ERROR');
  assert.match(classified.userMessage, /Settings > Secrets/);
});
