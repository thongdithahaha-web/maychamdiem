import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const draftPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');

function readActiveRules(): string {
  if (fs.existsSync(rulesPath)) return fs.readFileSync(rulesPath, 'utf8');
  return fs.readFileSync(draftPath, 'utf8');
}

test('Firestore security rules satisfy the Eight Pillars and Dirty Dozen invariants', () => {
  const rules = readActiveRules();

  // 1. Default-deny safety net
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);

  // 2. Verified email requirement on writes
  assert.match(rules, /request\.auth\.token\.email_verified == true/);

  // 3. Path variable ID poisoning guard
  assert.match(rules, /function isValidId\(id\)/);
  assert.match(rules, /isValidId\(examId\)/);
  assert.match(rules, /isValidId\(submissionId\)/);

  // 4. Validation Blueprint helpers used on both create and update
  assert.match(rules, /function isValidExam\(data\)/);
  assert.match(rules, /function isValidSubmission\(data\)/);
  assert.match(rules, /allow create:[\s\S]*isValidExam\(incoming\(\)\)/);
  assert.match(rules, /allow update:[\s\S]*isValidExam\(incoming\(\)\)/);
  assert.match(rules, /allow create:[\s\S]*isValidSubmission\(incoming\(\)\)/);
  assert.match(rules, /allow update:[\s\S]*isValidSubmission\(incoming\(\)\)/);

  // 5. Shadow-field & update-gap prevention (hasOnly + affectedKeys)
  assert.match(rules, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rules, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(/);

  // 6. Strict list query enforcement (no blanket isSignedIn list)
  assert.match(rules, /allow list: if isSignedIn\(\) && existing\(\)\.ownerId == request\.auth\.uid;/);

  // 7. Referential integrity on submission creation (parent exam exists and belongs to owner)
  assert.match(rules, /exists\(\/databases\/\$\(database\)\/documents\/exams\/\$\(incoming\(\)\.examId\)\)/);
  assert.match(rules, /get\(\/databases\/\$\(database\)\/documents\/exams\/\$\(incoming\(\)\.examId\)\)\.data\.ownerId == request\.auth\.uid/);

  // 8. Server timestamp & immutable field checks
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rules, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.match(rules, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
});
