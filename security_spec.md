# Security Specification & Payload-First TDD (`ChấmNhanh 2025`)

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document in `/exams/{examId}` and `/submissions/{submissionId}` belongs strictly to `ownerId == request.auth.uid`. No user may read, list, update, or delete another user's exams or student grading records.
2. **Verified Identity**: All authenticated writes require `request.auth.token.email_verified == true`.
3. **Referential Integrity**: A `/submissions/{submissionId}` document may only be created if its `examId` references an existing `/exams/{examId}` document owned by the same `request.auth.uid`.
4. **Immutable Audit Fields**: `ownerId`, `createdAt` (and `examId` on submissions) are immutable after creation. `createdAt` on create and `updatedAt` on create/update must strictly equal `request.time`.
5. **Bounded Payload & Path Hardening**: All document IDs match `^[a-zA-Z0-9_-]{1,128}$`. All strings enforce explicit `.size()` bounds. Arrays (`part1Key`, `part2Key`, `part3Key`, `part1Answers`, `part2Answers`, `part3Answers`) are strictly bounded (`<= 40`, `<= 8`, `<= 6`) and type-guarded. No base64 image blobs may be stored in Firestore.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Create**: Creating an exam with `request.auth == null`.
2. **Unverified Email Write**: Creating an exam where `email_verified == false`.
3. **Identity Spoofing**: Creating an exam with `ownerId: "victim_uid"` while authenticated as `"attacker_uid"`.
4. **Shadow / Ghost Field Injection**: Creating an exam with an extra key `isAdmin: true` or `verified: true`.
5. **Path ID Poisoning**: Creating `/exams/invalid..id!@#` or an ID > 128 characters.
6. **Client Timestamp Tampering**: Creating an exam where `createdAt` is a client-fabricated timestamp instead of `request.time`.
7. **Orphaned Submission**: Creating a submission referencing a non-existent `examId`.
8. **Cross-Tenant Submission Hijack**: Creating a submission referencing an `examId` owned by another teacher.
9. **Immutable Field Mutation**: Updating an exam to change `ownerId` or `createdAt`.
10. **Unbounded Array / DoW Attack**: Creating an exam with `part1Key` containing 45 entries (> 40 limit) or a 10KB title string.
11. **Value Poisoning on Allowed Update Field**: Updating `part1Score` on a submission to a string `"hacked"` instead of a number.
12. **Blanket List Scraping**: Listing `/exams` or `/submissions` without filtering by `ownerId == request.auth.uid`.
