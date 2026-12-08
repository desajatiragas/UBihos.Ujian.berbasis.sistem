# ZAMRAD CBT — Security Specification (Phase 0 TDD)

## 1. Master Source of Truth & Relationship Mapping
- **Bootstrapped Admin**: Verified Google account matching `desajatiragas3@gmail.com` (`request.auth.token.email_verified == true`) OR presence in `/admins/{uid}`.
- **Role Lookup**: Server-trusted roles reside strictly in `/users/{uid}.role` (`admin`, `guru`, `wali_kelas`, `siswa`, `orang_tua`). Self-registration ALWAYS pins `role == 'siswa'`.
- **Relational Integrity**:
  - `attempts/{attemptId}` MUST reference an existing `/exams/{examId}` on create.
  - `proctorLogs/{logId}` MUST reference an existing `/attempts/{attemptId}` on create.
  - `billingInvoices/{invoiceId}` is isolated strictly to admins/invoice owners.
  - `users/{userId}` PII (`email`, `nisn`) is strictly restricted to owner or admin.
  - `students/{studentId}` PII (`parentPhone`) is strictly restricted to admin, teacher, or the linked student/parent UID.

## 2. Data Invariants
1. No unauthenticated user may read or write any collection (global catch-all deny).
2. No unverified email token (`email_verified != true`) may perform write operations or claim admin email match.
3. A newly registered user cannot assign themselves `admin`, `guru`, or `wali_kelas` roles.
4. Once an `Attempt` reaches terminal status `submitted`, a student can no longer mutate `answersMap`, `score`, `correctCount`, or `violationCount`.
5. Once an `Exam` reaches terminal status `closed`, non-admin teachers cannot reopen or mutate `encryptedQuestions`.
6. Once a `BillingInvoice` reaches terminal status `paid`, non-admin users cannot alter `amountIdr` or `status`.
7. `createdAt` must equal `request.time` on creation and remain immutable on update.
8. Every document ID on single-doc operations must pass `^[a-zA-Z0-9_\-]+$` with length <= 128.
9. Every `allow list` rule enforces explicit `resource.data` or verified RBAC constraints.
10. Every string field carries an explicit `.size()` boundary.

## 3. The "Dirty Dozen" Attack Payloads (Must Return PERMISSION_DENIED)
1. **Self-Role Escalation (Create)**: `users/attacker` with `{ role: "admin", ... }` by non-admin.
2. **Self-Role Escalation (Update)**: `users/student1` updating `affectedKeys: ['role']` to `"guru"`.
3. **Unverified Admin Email Spoof**: Token `{ email: "desajatiragas3@gmail.com", email_verified: false }`.
4. **Shadow Ghost Field Injection**: `exams/e1` create adding undocumented field `bypassLock: true`.
5. **Orphaned Attempt Write**: `attempts/a1` referencing nonexistent `examId: "does_not_exist"`.
6. **Orphaned Proctor Log Write**: `proctorLogs/p1` referencing nonexistent `attemptId: "fake_id"`.
7. **Post-Submission Score Tampering**: Student updating `attempts/a1` where existing `status == "submitted"` to set `score: 100`.
8. **Violation Erasure by Student**: Student decrementing `violationCount` on an active attempt.
9. **ID Poisoning / 1KB Key**: Creating `students/` with a 300-character ID or invalid characters `../admin`.
10. **PII Blanket Read**: Student reading another user's `/users/otherUid` or `/students/otherStudent`.
11. **Billing Tampering**: Student/teacher creating or modifying `/billingInvoices/inv_2026_12` to `amountIdr: 0, status: "paid"`.
12. **Client Timestamp Forgery**: Creating any document with `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()`.
