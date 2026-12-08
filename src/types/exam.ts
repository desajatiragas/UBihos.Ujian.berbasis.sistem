export type UserRole = 'admin' | 'guru' | 'wali_kelas' | 'pengawas' | 'siswa' | 'orang_tua';

export type WorkspaceView =
  | 'overview'
  | 'exams'
  | 'proctoring'
  | 'analytics'
  | 'cards'
  | 'recap'
  | 'parents'
  | 'calendar'
  | 'mobile_app'
  | 'school_profile'
  | 'teachers'
  | 'billing'
  | 'cloud';

export function emailToInviteId(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

export const FREE_STUDENT_QUOTA = 50;
export const RATE_PER_EXTRA_STUDENT_IDR = 200;

export const FIELD_LIMITS = {
  displayName: 100,
  schoolName: 120,
  className: 32,
  nisn: 20,
  examTitle: 140,
  subject: 64,
  tokenCode: 16,
  eventTitle: 120,
  eventDesc: 400,
  notifTitle: 120,
  notifMessage: 400,
  detail: 240,
  payerNote: 240,
} as const;

export const ASSETS = {
  heroHall: '/src/assets/images/hero_emerald_architecture_1796702996909.jpg',
  avatarMale: '/src/assets/images/avatar_student_male_1796702998470.jpg',
  avatarFemale: '/src/assets/images/avatar_student_female_1796702998394.jpg',
  securityPrism: '/src/assets/images/security_emerald_prism_1796702999592.jpg',
} as const;

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  schoolName: string;
  className?: string;
  subject?: string;
  room?: string;
  nip?: string;
  nisn?: string;
  childStudentId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoleInviteRecord {
  id: string;
  ownerId: string;
  email: string;
  fullName: string;
  role: 'guru' | 'wali_kelas' | 'pengawas' | 'orang_tua' | 'siswa';
  subject?: string;
  className?: string;
  room?: string;
  nip?: string;
  status: 'pending' | 'accepted' | 'revoked';
  acceptedUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentRecord {
  id: string;
  ownerId: string;
  studentUid?: string;
  parentUid?: string;
  nisn: string;
  examNumber: string;
  fullName: string;
  className: string;
  room: string;
  seatNumber: string;
  gender: 'L' | 'P';
  parentName?: string;
  parentPhone?: string;
  status: 'active' | 'inactive';
  tokenCode: string;
  avatarKey: 'male' | 'female' | 'initials';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExamQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
  competency?: string;
}

export interface ExamRecord {
  id: string;
  ownerId: string;
  authorName?: string;
  title: string;
  subject: string;
  className: string;
  durationMinutes: number;
  scheduledDate: string;
  scheduledTime: string;
  tokenCode: string;
  status: 'draft' | 'published' | 'active' | 'closed';
  requireFaceVerify: boolean;
  strictAntiCheat: boolean;
  maxViolations: number;
  passingScore: number;
  questionCount: number;
  encryptionAlgo: string;
  encryptionIv: string;
  encryptionSalt: string;
  encryptedQuestions: string;
  keyHint?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttemptRecord {
  id: string;
  ownerId: string;
  examId: string;
  examTitle: string;
  subject: string;
  studentId?: string;
  studentUid: string;
  studentName: string;
  nisn?: string;
  className: string;
  status: 'in_progress' | 'submitted' | 'flagged' | 'locked';
  score: number;
  correctCount: number;
  totalQuestions: number;
  answeredCount: number;
  violationCount: number;
  lastViolationType?: string;
  faceVerified: boolean;
  faceConfidence?: number;
  faceCheckNote?: string;
  syncedFromOffline: boolean;
  answersMap: Record<string, number>;
  aiFeedback?: string;
  submittedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ProctorEventType =
  | 'tab_switch'
  | 'window_blur'
  | 'fullscreen_exit'
  | 'copy_attempt'
  | 'devtools_key'
  | 'face_mismatch'
  | 'face_verified'
  | 'offline_switch'
  | 'online_resync';

export interface ProctorLogRecord {
  id: string;
  ownerId: string;
  attemptId: string;
  examId: string;
  examTitle: string;
  studentUid: string;
  studentName: string;
  className: string;
  eventType: ProctorEventType;
  severity: 'info' | 'warning' | 'critical';
  detail: string;
  resolved: boolean;
  createdAt?: unknown;
}

export interface CalendarEventRecord {
  id: string;
  ownerId: string;
  title: string;
  description?: string;
  category: 'ujian' | 'tugas' | 'materi' | 'rapor';
  className: string;
  eventDate: string;
  eventTime: string;
  subject: string;
  visibility: 'school' | 'private';
  completed: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationRecord {
  id: string;
  ownerId: string;
  targetRole: 'all' | 'siswa' | 'guru' | 'orang_tua' | 'admin';
  targetUid: string;
  title: string;
  message: string;
  category: 'jadwal' | 'materi' | 'keamanan' | 'nilai' | 'tagihan';
  isRead: boolean;
  createdAt?: unknown;
}

export interface BillingInvoiceRecord {
  id: string;
  ownerId: string;
  periodLabel: string;
  periodKey: string;
  schoolName: string;
  totalStudents: number;
  freeQuota: number;
  billableStudents: number;
  ratePerStudent: number;
  amountIdr: number;
  status: 'free_tier' | 'unpaid' | 'pending_verification' | 'paid';
  paymentMethod?: string;
  paymentChannel?: string;
  referenceCode?: string;
  payerNote?: string;
  paidAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ParentReportRecord {
  id: string;
  ownerId: string;
  studentId: string;
  studentUid?: string;
  parentUid?: string;
  studentName: string;
  nisn?: string;
  className: string;
  periodLabel: string;
  averageScore: number;
  examsCompleted: number;
  integrityScore: number;
  attendanceNote?: string;
  aiSummary: string;
  recommendation?: string;
  publishedToParent: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AiAnalyticRecord {
  id: string;
  ownerId: string;
  scopeLabel: string;
  summary: string;
  strengths: string;
  risks: string;
  recommendations: string;
  createdAt?: unknown;
}

export interface SchoolSettingRecord {
  ownerId: string;
  schoolName: string;
  npsn?: string;
  schoolLevel?: string;
  accreditation?: string;
  tagline?: string;
  logoUrl?: string;
  address?: string;
  city?: string;
  phone?: string;
  email?: string;
  website?: string;
  academicYear: string;
  semester: string;
  headmasterName?: string;
  headmasterNip?: string;
  homeroomName?: string;
  introPhaseActive?: boolean;
  introPhaseEndDate?: string;
  simulatedExtraStudents?: number;
  updatedAt?: unknown;
}

export interface BillingConfigRecord {
  ownerId: string;
  accountHolder: string;
  contactWhatsapp?: string;
  bankBca?: string;
  bankMandiri?: string;
  bankBni?: string;
  bankBri?: string;
  customBankName?: string;
  customBankAccount?: string;
  ewalletGopay?: string;
  ewalletOvo?: string;
  ewalletDana?: string;
  qrisLabel?: string;
  qrisPayload?: string;
  updatedAt?: unknown;
}

