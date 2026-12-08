/**
 * ZAMRAD CBT — Firestore Security Rules Adversarial Specification ("Dirty Dozen")
 * Matches /security_spec.md and /firestore.rules Eight Pillars validation matrix.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  pillar: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  auth: { uid: string; email: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  guardClause: string;
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Self-Role Escalation on Profile Creation',
    pillar: 'Tiered Identity Logic',
    path: '/users/attacker_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'attacker_uid', email: 'attacker@school.id', email_verified: true },
    payload: { uid: 'attacker_uid', email: 'attacker@school.id', displayName: 'Attacker', role: 'admin', schoolName: 'SMA X' },
    guardClause: "incoming().role == 'siswa'"
  },
  {
    id: 2,
    name: 'Self-Role Escalation on Profile Update',
    pillar: 'Action-Based Update Pattern',
    path: '/users/student_01',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'student_01', email: 's01@school.id', email_verified: true },
    payload: { role: 'guru' },
    guardClause: "affectedKeys().hasOnly(['displayName', 'schoolName', 'className', 'nisn', 'updatedAt'])"
  },
  {
    id: 3,
    name: 'Unverified Admin Email Spoof Attack',
    pillar: 'Verified Identity Gate',
    path: '/billingInvoices/inv_2026_12',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'spoof_uid', email: 'desajatiragas3@gmail.com', email_verified: false },
    guardClause: 'isVerified() && request.auth.token.email_verified == true'
  },
  {
    id: 4,
    name: 'Shadow Ghost Field Injection on Exam',
    pillar: 'Validation Blueprints (hasOnly)',
    path: '/exams/exam_01',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'teacher_01', email: 'guru@school.id', email_verified: true },
    payload: { title: 'Matematika', bypassLock: true },
    guardClause: 'data.keys().hasOnly([...])'
  },
  {
    id: 5,
    name: 'Orphaned Attempt referencing nonexistent Exam',
    pillar: 'Global Consistency Invariant',
    path: '/attempts/att_fake',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'student_01', email: 's01@school.id', email_verified: true },
    payload: { examId: 'nonexistent_exam_999', status: 'in_progress' },
    guardClause: 'exists(/databases/$(database)/documents/exams/$(incoming().examId))'
  },
  {
    id: 6,
    name: 'Orphaned Proctor Log referencing nonexistent Attempt',
    pillar: 'Global Consistency Invariant',
    path: '/proctorLogs/log_fake',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'student_01', email: 's01@school.id', email_verified: true },
    payload: { attemptId: 'fake_attempt_000', eventType: 'tab_switch' },
    guardClause: 'exists(/databases/$(database)/documents/attempts/$(incoming().attemptId))'
  },
  {
    id: 7,
    name: 'Post-Submission Score Tampering by Student',
    pillar: 'Terminal State Locking',
    path: '/attempts/att_submitted',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'student_01', email: 's01@school.id', email_verified: true },
    payload: { score: 100, status: 'submitted' },
    guardClause: "existing().status in ['in_progress', 'flagged']"
  },
  {
    id: 8,
    name: 'Anti-Cheat Violation Count Decrement',
    pillar: 'Monotonic Integrity Check',
    path: '/attempts/att_active',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'student_01', email: 's01@school.id', email_verified: true },
    payload: { violationCount: 0 },
    guardClause: 'incoming().violationCount >= existing().violationCount'
  },
  {
    id: 9,
    name: 'Document ID Poisoning (>128 chars or path traversal)',
    pillar: 'Path Variable Hardening',
    path: '/students/' + 'a'.repeat(200),
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'teacher_01', email: 'guru@school.id', email_verified: true },
    guardClause: "isValidId(id): id.size() <= 128 && id.matches('^[a-zA-Z0-9_\\\\-]+$')"
  },
  {
    id: 10,
    name: 'Cross-Student PII Blanket Read on /users',
    pillar: 'PII Isolation',
    path: '/users/other_student_uid',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'student_01', email: 's01@school.id', email_verified: true },
    guardClause: 'isOwner(userId) || isAdmin()'
  },
  {
    id: 11,
    name: 'Billing Invoice Arithmetic / Rate Forgery',
    pillar: 'Validation Blueprints & Admin Isolation',
    path: '/billingInvoices/inv_2026_12',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'student_01', email: 's01@school.id', email_verified: true },
    payload: { totalStudents: 120, freeQuota: 50, billableStudents: 10, ratePerStudent: 200, amountIdr: 0 },
    guardClause: 'isAdmin() && amountIdr == billableStudents * 200'
  },
  {
    id: 12,
    name: 'Client Timestamp Forgery on Creation',
    pillar: 'Temporal Integrity',
    path: '/calendarEvents/ev_backdated',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'student_01', email: 's01@school.id', email_verified: true },
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    guardClause: 'incoming().createdAt == request.time'
  }
];
