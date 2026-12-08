import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { AnimatePresence, motion } from 'motion/react';
import {
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  CloudCog,
  CreditCard,
  FileSpreadsheet,
  FileText,
  IdCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Pencil,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  Smartphone,
  Sun,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  formatFriendlyFirestoreError,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './lib/firebase';
import {
  clearExamDraftLocally,
  clearOfflineQueue,
  getOfflineQueueCount,
  readOfflineQueue,
} from './lib/offlineQueue';
import { seedInitialSchoolData } from './lib/seedData';
import { formatTimestamp } from './lib/exportUtils';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SplashIntro, ZamradMark } from './components/ZamradLogo3D';
import { LandingGateway } from './components/LandingGateway';
import { OverviewView } from './components/OverviewView';
import { ExamManagementView } from './components/ExamManagementView';
import { ProctoringView } from './components/ProctoringView';
import { AnalyticsView } from './components/AnalyticsView';
import { ExamCardsAndRecapView } from './components/ExamCardsAndRecapView';
import { ParentReportsView } from './components/ParentReportsView';
import { CalendarNotificationsView } from './components/CalendarNotificationsView';
import { BillingAndCloudView } from './components/BillingAndCloudView';
import { TeacherAccountsView } from './components/TeacherAccountsView';
import { SchoolProfileView } from './components/SchoolProfileView';
import { StudentMobileAppView } from './components/StudentMobileAppView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SecureExamRunner } from './components/SecureExamRunner';
import {
  emailToInviteId,
  type AiAnalyticRecord,
  type AttemptRecord,
  type BillingConfigRecord,
  type BillingInvoiceRecord,
  type CalendarEventRecord,
  type ExamRecord,
  type NotificationRecord,
  type ParentReportRecord,
  type ProctorLogRecord,
  type RoleInviteRecord,
  type SchoolSettingRecord,
  type StudentRecord,
  type UserProfile,
  type UserRole,
  type WorkspaceView,
} from './types/exam';

const BRAND_CACHE_KEY = 'ubihos_school_brand_cache';

const DEFAULT_SCHOOL_SETTINGS: SchoolSettingRecord = {
  ownerId: '',
  schoolName: 'SMA Negeri Unggulan Nusantara',
  npsn: '20219842',
  schoolLevel: 'SMA / MA',
  accreditation: 'A (Unggul)',
  tagline: '',
  logoUrl: '',
  address: '',
  city: 'Bandung',
  phone: '',
  email: '',
  website: '',
  academicYear: '2026/2027',
  semester: 'Ganjil',
  headmasterName: 'Dr. H. Rahmat Hidayat, M.Pd.',
  headmasterNip: '19720418 199802 1 003',
  homeroomName: 'Siti Aminah, S.Pd.',
  introPhaseActive: true,
  simulatedExtraStudents: 0,
};

function readCachedSchoolSettings(): SchoolSettingRecord {
  if (typeof window === 'undefined') return DEFAULT_SCHOOL_SETTINGS;
  try {
    const raw = localStorage.getItem(BRAND_CACHE_KEY);
    if (!raw) return DEFAULT_SCHOOL_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<SchoolSettingRecord>;
    return {
      ...DEFAULT_SCHOOL_SETTINGS,
      ...(typeof parsed.schoolName === 'string' && parsed.schoolName.trim()
        ? { schoolName: parsed.schoolName.slice(0, 120) }
        : {}),
      ...(typeof parsed.logoUrl === 'string' ? { logoUrl: parsed.logoUrl.slice(0, 85000) } : {}),
      ...(typeof parsed.tagline === 'string' ? { tagline: parsed.tagline.slice(0, 140) } : {}),
      ...(typeof parsed.city === 'string' ? { city: parsed.city.slice(0, 64) } : {}),
    };
  } catch {
    return DEFAULT_SCHOOL_SETTINGS;
  }
}

function saveCachedSchoolBrand(settings: SchoolSettingRecord): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      BRAND_CACHE_KEY,
      JSON.stringify({
        schoolName: settings.schoolName || '',
        logoUrl: settings.logoUrl || '',
        tagline: settings.tagline || '',
        city: settings.city || '',
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

interface ToastItem {
  id: number;
  message: string;
  tone: 'success' | 'warning' | 'error';
}

function getTimestampMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'object' && val !== null && 'toMillis' in val) {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isNaN(ms) ? 0 : ms;
  }
  return 0;
}

function ZamradApp() {
  const [showSplash, setShowSplash] = useState(true);
  const [darkMode, setDarkMode] = useState(false);

  // Auth & Profile
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Role perspective preview (allows bootstrapped admin to test every role seamlessly)
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);
  const [activeView, setActiveView] = useState<WorkspaceView>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [readBroadcastIds, setReadBroadcastIds] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('zamrad_read_notifs') || '{}');
    } catch {
      return {};
    }
  });

  // Connectivity & Offline Queue
  const [browserOnline, setBrowserOnline] = useState(() => navigator.onLine);
  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const [offlineQueueCount, setOfflineQueueCount] = useState(() => getOfflineQueueCount());
  const isOffline = simulatedOffline || !browserOnline;

  // Student / Proctor mobile kiosk mode (?mode=student or ?mode=proctor)
  const [studentKioskMode, setStudentKioskMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('mode') === 'student';
  });
  const [proctorKioskMode, setProctorKioskMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('mode') === 'proctor';
  });
  const [previewStudentKiosk, setPreviewStudentKiosk] = useState(false);

  // Live Firestore collections
  const [exams, setExams] = useState<ExamRecord[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [attempts, setAttempts] = useState<AttemptRecord[]>([]);
  const [proctorLogs, setProctorLogs] = useState<ProctorLogRecord[]>([]);
  const [events, setEvents] = useState<CalendarEventRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [invoices, setInvoices] = useState<BillingInvoiceRecord[]>([]);
  const [billingConfig, setBillingConfig] = useState<BillingConfigRecord | null>(null);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [roleInvites, setRoleInvites] = useState<RoleInviteRecord[]>([]);
  const [parentReports, setParentReports] = useState<ParentReportRecord[]>([]);
  const [aiReports, setAiReports] = useState<AiAnalyticRecord[]>([]);
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettingRecord>(() => readCachedSchoolSettings());
  const [seeding, setSeeding] = useState(false);

  // Active exam runner overlay
  const [runningExam, setRunningExam] = useState<ExamRecord | null>(null);

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastIdRef = useRef(0);
  const pushToast = useCallback((message: string, tone: 'success' | 'warning' | 'error' = 'success') => {
    const id = ++toastIdRef.current;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  // Sync Tailwind v4 dark class
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // Flush offline sync queue whenever connection returns
  const syncOfflineQueue = useCallback(async () => {
    if (!auth.currentUser || simulatedOffline || !navigator.onLine) {
      setOfflineQueueCount(getOfflineQueueCount());
      return;
    }
    const queue = readOfflineQueue();
    if (queue.drafts.length === 0 && queue.logs.length === 0) {
      setOfflineQueueCount(0);
      return;
    }

    let syncedCount = 0;
    try {
      for (const d of queue.drafts) {
        const sub = d.pendingSubmission;
        await updateDoc(doc(db, 'attempts', d.attemptId), {
          status: sub ? 'submitted' : d.violationCount > 0 ? 'flagged' : 'in_progress',
          ...(sub ? { score: sub.score, correctCount: sub.correctCount, submittedAt: sub.submittedAt } : {}),
          answeredCount: Object.keys(d.answersMap).length,
          violationCount: d.violationCount,
          ...(d.lastViolationType ? { lastViolationType: d.lastViolationType } : {}),
          faceVerified: d.faceVerified,
          ...(d.faceConfidence !== undefined ? { faceConfidence: d.faceConfidence } : {}),
          ...(d.faceCheckNote ? { faceCheckNote: d.faceCheckNote.slice(0, 230) } : {}),
          syncedFromOffline: true,
          answersMap: d.answersMap,
          updatedAt: serverTimestamp(),
        });
        if (sub) clearExamDraftLocally(d.examId);
        syncedCount += 1;
      }

      for (const l of queue.logs) {
        await addDoc(collection(db, 'proctorLogs'), {
          ownerId: auth.currentUser.uid,
          attemptId: l.attemptId,
          examId: l.examId,
          examTitle: l.examTitle.slice(0, 140),
          studentUid: l.studentUid,
          studentName: l.studentName.slice(0, 100),
          className: l.className.slice(0, 32),
          eventType: l.eventType,
          severity: l.severity,
          detail: l.detail.slice(0, 235),
          resolved: false,
          createdAt: serverTimestamp(),
        });
        syncedCount += 1;
      }

      clearOfflineQueue();
      setOfflineQueueCount(0);
      if (syncedCount > 0) {
        pushToast(`${syncedCount} data offline berhasil disinkronkan ke Firestore.`, 'success');
      }
    } catch {
      setOfflineQueueCount(getOfflineQueueCount());
      pushToast('Sebagian antrean offline menunggu koneksi stabil.', 'warning');
    }
  }, [pushToast, simulatedOffline]);

  useEffect(() => {
    const onOnline = () => {
      setBrowserOnline(true);
      void syncOfflineQueue();
    };
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [syncOfflineQueue]);

  // Trigger sync automatically when turning off simulated offline mode
  useEffect(() => {
    if (!simulatedOffline && browserOnline && firebaseUser) {
      void syncOfflineQueue();
    }
  }, [simulatedOffline, browserOnline, firebaseUser, syncOfflineQueue]);

  // Auth State Gate & Profile Provisioning (including automatic teacher role-invite claiming)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setPreviewRole(null);
        setAllUsers([]);
        setRoleInvites([]);
        setAuthReady(true);
        return;
      }

      const isBootAdmin =
        user.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

      // Check for pending admin-created teacher/wali_kelas/orang_tua invite by verified Google email
      let pendingInvite: RoleInviteRecord | null = null;
      if (!isBootAdmin && user.emailVerified && user.email && user.email.length <= 110) {
        try {
          const invId = emailToInviteId(user.email);
          const invSnap = await getDoc(doc(db, 'roleInvites', invId));
          if (invSnap.exists()) {
            const invData = invSnap.data() as Omit<RoleInviteRecord, 'id'>;
            if (invData.status === 'pending' && invData.email === user.email.toLowerCase()) {
              pendingInvite = { id: invSnap.id, ...invData };
            }
          }
        } catch {
          // Ignore if no invite or offline
        }
      }

      const roleDisplayName = (r: UserRole) =>
        r === 'guru'
          ? 'Guru Mapel'
          : r === 'wali_kelas'
          ? 'Wali Kelas'
          : r === 'pengawas'
          ? 'Pengawas Ruang'
          : r === 'orang_tua'
          ? 'Orang Tua'
          : r === 'admin'
          ? 'Admin'
          : 'Siswa';

      const isProctorRole = (r: UserRole) =>
        r === 'admin' || r === 'guru' || r === 'wali_kelas' || r === 'pengawas';

      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);

        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          if (isBootAdmin && data.role !== 'admin') {
            await updateDoc(userRef, { role: 'admin', updatedAt: serverTimestamp() });
            setProfile({ ...data, role: 'admin' });
            if (proctorKioskMode) setActiveView('proctoring');
          } else if (pendingInvite && data.role !== 'admin') {
            const inviteMeta = {
              role: pendingInvite.role,
              displayName: (pendingInvite.fullName || data.displayName).slice(0, 100),
              ...(pendingInvite.className ? { className: pendingInvite.className.slice(0, 32) } : {}),
              ...(pendingInvite.subject ? { subject: pendingInvite.subject.slice(0, 64) } : {}),
              ...(pendingInvite.room ? { room: pendingInvite.room.slice(0, 24) } : {}),
              ...(pendingInvite.nip ? { nip: pendingInvite.nip.slice(0, 32) } : {}),
            };
            await updateDoc(userRef, { ...inviteMeta, updatedAt: serverTimestamp() });
            await updateDoc(doc(db, 'roleInvites', pendingInvite.id), {
              status: 'accepted',
              acceptedUid: user.uid,
              updatedAt: serverTimestamp(),
            }).catch(() => {});
            setProfile({ ...data, ...inviteMeta });
            if (pendingInvite.role === 'pengawas' || (proctorKioskMode && isProctorRole(pendingInvite.role))) {
              setActiveView('proctoring');
            }
            pushToast(`Akses ${roleDisplayName(pendingInvite.role)} Anda telah diaktifkan otomatis.`, 'success');
          } else {
            setProfile(data);
            if (data.role === 'pengawas' || (proctorKioskMode && isProctorRole(data.role))) {
              setActiveView('proctoring');
            } else if (studentKioskMode && data.role === 'siswa') {
              setActiveView('exams');
            }
          }
        } else {
          const assignedRole: UserRole = isBootAdmin
            ? 'admin'
            : pendingInvite
            ? pendingInvite.role
            : 'siswa';
          const newProfile: UserProfile = {
            uid: user.uid,
            email: (user.email || '').slice(0, 160),
            displayName: (
              pendingInvite?.fullName ||
              user.displayName ||
              user.email?.split('@')[0] ||
              'Pengguna UBihos'
            ).slice(0, 100),
            role: assignedRole,
            schoolName: 'SMA Negeri Unggulan Nusantara',
            className: isBootAdmin
              ? 'Semua Kelas'
              : (pendingInvite?.className || 'XII IPA 1').slice(0, 32),
            ...(pendingInvite?.subject ? { subject: pendingInvite.subject.slice(0, 64) } : {}),
            ...(pendingInvite?.room ? { room: pendingInvite.room.slice(0, 24) } : {}),
            ...(pendingInvite?.nip ? { nip: pendingInvite.nip.slice(0, 32) } : {}),
          };
          await setDoc(userRef, {
            ...newProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          if (pendingInvite) {
            await updateDoc(doc(db, 'roleInvites', pendingInvite.id), {
              status: 'accepted',
              acceptedUid: user.uid,
              updatedAt: serverTimestamp(),
            }).catch(() => {});
            if (pendingInvite.role === 'pengawas' || (proctorKioskMode && isProctorRole(pendingInvite.role))) {
              setActiveView('proctoring');
            }
            pushToast(
              pendingInvite.role === 'pengawas'
                ? 'Selamat datang! Akun Pengawas Ruang aktif — Anda dapat langsung memantau token & peserta live di HP.'
                : `Selamat datang! Akun ${roleDisplayName(pendingInvite.role)} aktif — Anda dapat membuat soal & mengawasi ujian dari HP.`,
              'success'
            );
          } else if (studentKioskMode && assignedRole === 'siswa') {
            setActiveView('exams');
          } else if (proctorKioskMode && isProctorRole(assignedRole)) {
            setActiveView('proctoring');
          }
          setProfile(newProfile);
        }
      } catch (err) {
        console.error('Profile sync error:', err);
        setProfile({
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || 'Pengguna UBihos',
          role: isBootAdmin ? 'admin' : 'siswa',
          schoolName: 'SMA Negeri Unggulan Nusantara',
          className: 'XII IPA 1',
        });
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [proctorKioskMode, pushToast, studentKioskMode]);

  const isOwnerAdmin = Boolean(
    firebaseUser?.emailVerified &&
      firebaseUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  );
  const isRealAdmin = Boolean(
    isOwnerAdmin || (firebaseUser?.emailVerified && profile?.role === 'admin')
  );
  const isRealTeacher = Boolean(isRealAdmin || profile?.role === 'guru' || profile?.role === 'wali_kelas');
  const isRealProctor = Boolean(isRealTeacher || profile?.role === 'pengawas');
  const effectiveRole: UserRole = isRealAdmin && previewRole ? previewRole : profile?.role || 'siswa';
  const canManageInView = effectiveRole === 'admin' || effectiveRole === 'guru' || effectiveRole === 'wali_kelas';
  const canProctorInView = canManageInView || effectiveRole === 'pengawas';

  // Scoped, bounded Firestore real-time listeners (strictly gated on authReady & profile)
  const uid = firebaseUser?.uid;
  const realRole = profile?.role;

  useEffect(() => {
    if (!authReady || !uid || !realRole) return;
    const unsubs: Array<() => void> = [];
    const onErr = (path: string) => (err: unknown) => {
      pushToast(formatFriendlyFirestoreError(err), 'error');
      console.error(`Listener error (${path}):`, err);
    };

    // School Settings (single document live listener — reflects admin logo/profile edits immediately)
    unsubs.push(
      onSnapshot(
        doc(db, 'schoolSettings', 'default'),
        (snap) => {
          if (snap.exists()) {
            const data = { ...DEFAULT_SCHOOL_SETTINGS, ...(snap.data() as SchoolSettingRecord) };
            setSchoolSettings(data);
            saveCachedSchoolBrand(data);
          }
        },
        () => {}
      )
    );

    // Exams
    const examsQ = isRealProctor
      ? query(collection(db, 'exams'), limit(40))
      : query(collection(db, 'exams'), where('status', 'in', ['published', 'active']), limit(40));
    unsubs.push(
      onSnapshot(
        examsQ,
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExamRecord, 'id'>) }));
          list.sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
          setExams(list);
        },
        onErr('exams')
      )
    );

    // Attempts
    const attemptsQ = isRealProctor
      ? query(collection(db, 'attempts'), limit(80))
      : query(collection(db, 'attempts'), where('ownerId', '==', uid), limit(50));
    unsubs.push(
      onSnapshot(
        attemptsQ,
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AttemptRecord, 'id'>) }));
          list.sort((a, b) => getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt));
          setAttempts(list);
        },
        onErr('attempts')
      )
    );

    // Proctor Logs
    const logsQ = isRealProctor
      ? query(collection(db, 'proctorLogs'), limit(40))
      : query(collection(db, 'proctorLogs'), where('ownerId', '==', uid), limit(25));
    unsubs.push(
      onSnapshot(
        logsQ,
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProctorLogRecord, 'id'>) }));
          list.sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
          setProctorLogs(list);
        },
        onErr('proctorLogs')
      )
    );

    // Students
    const studentsQ = isRealProctor
      ? query(collection(db, 'students'), limit(100))
      : realRole === 'orang_tua'
      ? query(collection(db, 'students'), where('parentUid', '==', uid), limit(10))
      : query(collection(db, 'students'), where('studentUid', '==', uid), limit(10));
    unsubs.push(
      onSnapshot(
        studentsQ,
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudentRecord, 'id'>) }));
          list.sort((a, b) => a.fullName.localeCompare(b.fullName));
          setStudents(list);
        },
        onErr('students')
      )
    );

    // Calendar Events
    const calQ = isRealTeacher
      ? query(collection(db, 'calendarEvents'), limit(60))
      : query(collection(db, 'calendarEvents'), where('visibility', '==', 'school'), limit(50));
    unsubs.push(
      onSnapshot(
        calQ,
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CalendarEventRecord, 'id'>) }));
          setEvents(list);
        },
        onErr('calendarEvents')
      )
    );

    // Notifications
    const notifQ = isRealProctor
      ? query(collection(db, 'notifications'), limit(35))
      : query(collection(db, 'notifications'), where('targetUid', '==', 'all'), limit(30));
    unsubs.push(
      onSnapshot(
        notifQ,
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationRecord, 'id'>) }));
          list.sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
          setNotifications(list);
        },
        onErr('notifications')
      )
    );

    // Parent Reports
    const repQ = isRealTeacher
      ? query(collection(db, 'parentReports'), limit(50))
      : realRole === 'orang_tua'
      ? query(
          collection(db, 'parentReports'),
          where('parentUid', '==', uid),
          where('publishedToParent', '==', true),
          limit(10)
        )
      : query(collection(db, 'parentReports'), where('studentUid', '==', uid), limit(10));
    unsubs.push(
      onSnapshot(
        repQ,
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ParentReportRecord, 'id'>) }));
          list.sort((a, b) => getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt));
          setParentReports(list);
        },
        onErr('parentReports')
      )
    );

    // AI Analytics (Teachers & Admin only)
    if (isRealTeacher) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'aiAnalytics'), limit(15)),
          (snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AiAnalyticRecord, 'id'>) }));
            list.sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
            setAiReports(list);
          },
          onErr('aiAnalytics')
        )
      );
    }

    // Billing Invoices & Owner Payment Config (Admin only)
    if (isRealAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'billingInvoices'), limit(24)),
          (snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BillingInvoiceRecord, 'id'>) }));
            list.sort((a, b) => b.periodKey.localeCompare(a.periodKey));
            setInvoices(list);
          },
          onErr('billingInvoices')
        )
      );
      unsubs.push(
        onSnapshot(
          doc(db, 'billingConfig', 'owner'),
          (snap) => {
            setBillingConfig(snap.exists() ? (snap.data() as BillingConfigRecord) : null);
          },
          onErr('billingConfig/owner')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), limit(100)),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as UserProfile);
            list.sort((a, b) => a.displayName.localeCompare(b.displayName));
            setAllUsers(list);
          },
          onErr('users')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'roleInvites'), limit(100)),
          (snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoleInviteRecord, 'id'>) }));
            list.sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
            setRoleInvites(list);
          },
          onErr('roleInvites')
        )
      );
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, isRealAdmin, isRealProctor, isRealTeacher, pushToast, realRole, uid]);

  const handleSignInGoogle = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      pushToast('Berhasil masuk dengan akun Google.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk dengan Google.';
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('Jendela login Google ditutup sebelum selesai.');
      } else {
        setAuthError(msg);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setRunningExam(null);
    setActiveView('overview');
    pushToast('Anda telah keluar dari sesi UBihos.', 'success');
  };

  const handleSeedSchoolData = async () => {
    if (!profile || !isRealAdmin) return;
    setSeeding(true);
    try {
      await seedInitialSchoolData(profile.uid, profile.displayName);
      const snap = await getDoc(doc(db, 'schoolSettings', 'default'));
      if (snap.exists()) {
        const next = { ...DEFAULT_SCHOOL_SETTINGS, ...(snap.data() as SchoolSettingRecord) };
        setSchoolSettings(next);
        saveCachedSchoolBrand(next);
      }
      pushToast('Data awal sekolah (terenkripsi AES-GCM-256) berhasil dimuat ke Firestore.', 'success');
    } catch (err) {
      pushToast(formatFriendlyFirestoreError(err), 'error');
    } finally {
      setSeeding(false);
    }
  };

  const handleMarkNotifRead = async (n: NotificationRecord) => {
    const nextLocal = { ...readBroadcastIds, [n.id]: true };
    setReadBroadcastIds(nextLocal);
    try {
      localStorage.setItem('zamrad_read_notifs', JSON.stringify(nextLocal));
    } catch {
      // Ignore
    }
    if (!n.isRead && (isRealProctor || n.targetUid === uid)) {
      try {
        await updateDoc(doc(db, 'notifications', n.id), { isRead: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `notifications/${n.id}`);
      }
    }
  };

  const unreadNotifsCount = useMemo(
    () => notifications.filter((n) => !n.isRead && !readBroadcastIds[n.id]).length,
    [notifications, readBroadcastIds]
  );

  const navItems = useMemo(() => {
    const all: Array<{
      id: WorkspaceView;
      label: string;
      icon: typeof LayoutDashboard;
      roles: UserRole[];
      group: string;
    }> = [
      { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard, roles: ['admin', 'guru', 'wali_kelas', 'pengawas', 'siswa', 'orang_tua'], group: 'Utama' },
      { id: 'exams', label: 'Ujian & Soal', icon: FileText, roles: ['admin', 'guru', 'wali_kelas', 'siswa'], group: 'Utama' },
      { id: 'proctoring', label: 'Pengawasan Live', icon: ShieldCheck, roles: ['admin', 'guru', 'wali_kelas', 'pengawas'], group: 'Utama' },
      { id: 'analytics', label: 'Analitik AI', icon: BarChart3, roles: ['admin', 'guru', 'wali_kelas'], group: 'Utama' },
      { id: 'cards', label: 'Kartu Ujian', icon: IdCard, roles: ['admin', 'guru', 'wali_kelas'], group: 'Wali Kelas' },
      { id: 'recap', label: 'Rekap Nilai', icon: FileSpreadsheet, roles: ['admin', 'guru', 'wali_kelas'], group: 'Wali Kelas' },
      { id: 'parents', label: 'Laporan Orang Tua', icon: Users, roles: ['admin', 'guru', 'wali_kelas', 'orang_tua', 'siswa'], group: 'Wali Kelas' },
      { id: 'calendar', label: 'Kalender & Tugas', icon: CalendarDays, roles: ['admin', 'guru', 'wali_kelas', 'pengawas', 'siswa', 'orang_tua'], group: 'Akademik' },
      { id: 'mobile_app', label: 'Aplikasi HP (APK)', icon: Smartphone, roles: ['admin', 'guru', 'wali_kelas', 'pengawas', 'siswa', 'orang_tua'], group: 'Akademik' },
      { id: 'school_profile', label: 'Edit Profil Sekolah', icon: Building2, roles: ['admin'], group: 'Administrasi' },
      { id: 'teachers', label: 'Guru & Pengawas', icon: UserPlus, roles: ['admin'], group: 'Administrasi' },
      { id: 'billing', label: 'Tagihan & Bayar', icon: CreditCard, roles: ['admin'], group: 'Administrasi' },
      { id: 'cloud', label: 'Firebase & Cloud', icon: CloudCog, roles: ['admin', 'guru'], group: 'Administrasi' },
    ];
    return all.filter((item) => item.roles.includes(effectiveRole));
  }, [effectiveRole]);

  const activeNavMeta = navItems.find((n) => n.id === activeView) || navItems[0];

  useEffect(() => {
    if (!navItems.some((n) => n.id === activeView)) {
      setActiveView('overview');
    }
  }, [activeView, navItems]);

  const activeStudentCount = students.filter((s) => s.status === 'active').length;

  return (
    <>
      <SplashIntro
        visible={showSplash}
        onFinish={() => setShowSplash(false)}
        logoUrl={schoolSettings.logoUrl}
        schoolName={schoolSettings.schoolName}
      />

      {/* Toast Stack */}
      <div className="no-print fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ duration: 0.2 }}
              className={`pointer-events-auto px-4 py-3 rounded-xl text-xs font-medium border shadow-lg ${
                t.tone === 'error'
                  ? 'bg-red-950 text-red-100 border-red-600/60'
                  : t.tone === 'warning'
                  ? 'bg-amber-950 text-amber-100 border-amber-500/60'
                  : 'bg-[#050a07] text-emerald-100 border-emerald-500/50'
              }`}
            >
              {t.message}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Loading gate after splash */}
      {!authReady && !showSplash && (
        <div className="min-h-screen bg-[#050a07] text-white flex items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <ZamradMark size={40} logoUrl={schoolSettings.logoUrl} schoolName={schoolSettings.schoolName} />
            <p className="text-xs font-mono text-emerald-300">Menghubungkan sesi Firebase...</p>
          </div>
        </div>
      )}

      {/* Unauthenticated Luxury Landing Gateway (or focused ?mode=student mobile kiosk) */}
      {authReady && !firebaseUser && (
        <LandingGateway
          onSignInGoogle={handleSignInGoogle}
          authLoading={authLoading}
          authError={authError}
          onReplayIntro={() => setShowSplash(true)}
          schoolLogoUrl={schoolSettings.logoUrl}
          schoolName={schoolSettings.schoolName}
          studentKioskMode={studentKioskMode}
          proctorKioskMode={proctorKioskMode}
          onToggleStudentKiosk={(enabled) => setStudentKioskMode(enabled)}
          onExitProctorKiosk={() => setProctorKioskMode(false)}
        />
      )}

      {/* Authenticated Dashboard Shell */}
      {authReady && firebaseUser && profile && (
        <div className="min-h-screen flex bg-[#f6f8f7] dark:bg-[#050a07] text-[#07110b] dark:text-neutral-100">
          {/* Desktop Sidebar — Obsidian Emerald Luxury */}
          <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#050a07] text-white border-r border-white/10">
            <div className="h-16 px-5 flex items-center justify-between gap-2 border-b border-white/10">
              <button
                type="button"
                onClick={() => setActiveView('overview')}
                className="flex items-center gap-2.5 text-base font-display font-semibold tracking-[0.1em] text-white whitespace-nowrap min-w-0 cursor-pointer"
              >
                <ZamradMark size={28} logoUrl={schoolSettings.logoUrl} schoolName={schoolSettings.schoolName} />
                <span className="truncate">UBihos</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSplash(true)}
                title="Putar animasi logo 3D"
                className="p-1.5 text-neutral-400 hover:text-emerald-400 transition-colors cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-3.5 py-5 space-y-6">
              {['Utama', 'Wali Kelas', 'Akademik', 'Administrasi'].map((group) => {
                const items = navItems.filter((i) => i.group === group);
                if (items.length === 0) return null;
                return (
                  <div key={group} className="space-y-1">
                    <p className="px-3 pb-1 text-[11px] font-medium text-neutral-500">{group}</p>
                    {items.map((item) => {
                      const Icon = item.icon;
                      const active = activeView === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActiveView(item.id)}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-emerald-600 text-white'
                              : 'text-neutral-300 hover:bg-white/[0.06] hover:text-white'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </nav>

            {/* Admin Role Perspective Switcher + Account Footer */}
            <div className="p-4 border-t border-white/10 space-y-3">
              {isRealAdmin && (
                <div>
                  <label htmlFor="role-preview-desktop" className="block text-[11px] text-neutral-400 mb-1">
                    Pratinjau Peran
                  </label>
                  <select
                    id="role-preview-desktop"
                    value={effectiveRole}
                    onChange={(e) => setPreviewRole(e.target.value as UserRole)}
                    className="w-full px-2.5 py-1.5 text-xs bg-[#0c1711] border border-white/15 rounded-lg text-emerald-200 cursor-pointer"
                  >
                    <option value="admin">Admin / Operator</option>
                    <option value="wali_kelas">Guru / Wali Kelas</option>
                    <option value="pengawas">Pengawas Ruang</option>
                    <option value="siswa">Siswa (Peserta)</option>
                    <option value="orang_tua">Orang Tua</option>
                  </select>
                </div>
              )}

              <PWAInstallButton variant="sidebar" label="Pasang Aplikasi HP" />

              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white truncate">{profile.displayName}</p>
                  <p className="text-[11px] text-emerald-400/90 font-mono truncate">
                    {profile.role === 'admin'
                      ? 'Admin Utama'
                      : profile.role === 'guru'
                      ? 'Guru + Pengawas'
                      : profile.role === 'wali_kelas'
                      ? 'Wali Kelas + Pengawas'
                      : profile.role === 'pengawas'
                      ? 'Pengawas Ruang'
                      : profile.role === 'orang_tua'
                      ? 'Orang Tua'
                      : 'Siswa'}
                    {profile.room ? ` · R.${profile.room}` : profile.subject ? ` · ${profile.subject}` : ''}
                  </p>
                  <p className="text-[10px] text-neutral-400 truncate">{profile.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  aria-label="Keluar"
                  title="Keluar"
                  className="p-2 text-neutral-400 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </div>
          </aside>

          {/* Mobile Drawer */}
          <AnimatePresence>
            {mobileMenuOpen && (
              <div className="no-print fixed inset-0 z-40 lg:hidden flex">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setMobileMenuOpen(false)}
                  className="fixed inset-0 bg-black/60"
                />
                <motion.aside
                  initial={{ x: '-100%' }}
                  animate={{ x: 0 }}
                  exit={{ x: '-100%' }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="relative w-72 max-w-[82vw] bg-[#050a07] text-white flex flex-col z-10 h-full border-r border-white/10"
                >
                  <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
                    <span className="flex items-center gap-2 font-display font-semibold tracking-[0.1em]">
                      <ZamradMark size={24} logoUrl={schoolSettings.logoUrl} schoolName={schoolSettings.schoolName} />
                      UBihos
                    </span>
                    <button
                      type="button"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-1.5 text-neutral-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  <nav className="flex-1 overflow-y-auto p-4 space-y-1">
                    {navItems.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setActiveView(item.id);
                            setMobileMenuOpen(false);
                          }}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
                            activeView === item.id
                              ? 'bg-emerald-600 text-white'
                              : 'text-neutral-300 hover:bg-white/10'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </nav>
                  <div className="p-4 border-t border-white/10 space-y-3">
                    {isRealAdmin && (
                      <select
                        aria-label="Pratinjau peran"
                        value={effectiveRole}
                        onChange={(e) => setPreviewRole(e.target.value as UserRole)}
                        className="w-full px-2.5 py-2 text-xs bg-[#0c1711] border border-white/15 rounded-lg text-emerald-200"
                      >
                        <option value="admin">Admin / Operator</option>
                        <option value="wali_kelas">Guru / Wali Kelas</option>
                        <option value="pengawas">Pengawas Ruang</option>
                        <option value="siswa">Siswa (Peserta)</option>
                        <option value="orang_tua">Orang Tua</option>
                      </select>
                    )}
                    <PWAInstallButton variant="sidebar" label="Pasang Aplikasi HP" alwaysShowGuide />
                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      className="w-full flex items-center justify-center gap-2 py-2 text-xs border border-white/15 rounded-lg text-neutral-300 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Keluar</span>
                    </button>
                  </div>
                </motion.aside>
              </div>
            )}
          </AnimatePresence>

          {/* Main Content Viewport */}
          <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
            {/* Compact Workspace Top Bar */}
            <header className="no-print sticky top-0 z-20 h-16 bg-white/95 dark:bg-[#08110c]/95 backdrop-blur-md border-b border-neutral-200 dark:border-white/10 px-4 sm:px-8 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label="Buka menu"
                  className="lg:hidden p-2 -ml-2 text-neutral-600 dark:text-neutral-300 cursor-pointer"
                >
                  <Menu className="w-5 h-5" />
                </button>
                <div className="flex items-center gap-2 text-sm text-neutral-500 dark:text-neutral-400 truncate">
                  <ZamradMark
                    size={22}
                    logoUrl={schoolSettings.logoUrl}
                    schoolName={schoolSettings.schoolName}
                    className="lg:hidden shrink-0"
                  />
                  <span className="hidden sm:inline truncate max-w-[240px]">{schoolSettings.schoolName}</span>
                  <span className="hidden sm:inline text-neutral-300 dark:text-neutral-700">/</span>
                  <span className="font-semibold text-[#07110b] dark:text-white truncate">{activeNavMeta?.label}</span>
                  {isRealAdmin && effectiveRole === 'admin' && activeView !== 'school_profile' && (
                    <button
                      type="button"
                      onClick={() => setActiveView('school_profile')}
                      title="Edit profil & logo sekolah"
                      className="hidden md:inline-flex items-center gap-1 ml-1 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 rounded-md whitespace-nowrap cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {/* Offline / Sync Control */}
                <button
                  type="button"
                  onClick={() => {
                    if (isOffline && offlineQueueCount > 0 && browserOnline) {
                      setSimulatedOffline(false);
                    } else {
                      setSimulatedOffline((v) => !v);
                    }
                  }}
                  title={
                    isOffline
                      ? 'Sedang mode offline (klik untuk kembali daring & sinkronisasi)'
                      : 'Terhubung ke Firestore (klik untuk uji mode offline)'
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                    isOffline
                      ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                      : 'border-neutral-200 dark:border-white/15 text-neutral-600 dark:text-neutral-300 hover:border-emerald-500'
                  }`}
                >
                  {isOffline ? (
                    <WifiOff className="w-3.5 h-3.5" />
                  ) : (
                    <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  )}
                  <span className="hidden sm:inline">{isOffline ? 'Offline' : 'Daring'}</span>
                  {offlineQueueCount > 0 && (
                    <span className="font-mono text-[11px] tabular-nums">({offlineQueueCount})</span>
                  )}
                </button>

                {!isOffline && offlineQueueCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void syncOfflineQueue()}
                    title="Sinkronkan antrean offline"
                    className="p-2 border border-emerald-500 text-emerald-700 dark:text-emerald-300 rounded-lg cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                )}

                {/* Theme Toggle */}
                <button
                  type="button"
                  onClick={() => setDarkMode((d) => !d)}
                  aria-label="Ubah tema gelap atau terang"
                  className="p-2 text-neutral-600 dark:text-neutral-300 hover:text-[#07110b] dark:hover:text-white border border-neutral-200 dark:border-white/15 rounded-lg cursor-pointer"
                >
                  {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>

                {/* Notifications Bell & Popover */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setNotifOpen((o) => !o)}
                    aria-label="Notifikasi"
                    className="relative p-2 text-neutral-600 dark:text-neutral-300 hover:text-[#07110b] dark:hover:text-white border border-neutral-200 dark:border-white/15 rounded-lg cursor-pointer"
                  >
                    <Bell className="w-4 h-4" />
                    {unreadNotifsCount > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-600 text-white font-mono text-[10px] font-semibold flex items-center justify-center tabular-nums">
                        {unreadNotifsCount > 9 ? '9+' : unreadNotifsCount}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/15 rounded-2xl shadow-xl z-30 overflow-hidden">
                      <div className="px-4 py-3 border-b border-neutral-100 dark:border-white/10 flex items-center justify-between">
                        <span className="text-xs font-display font-semibold">Notifikasi Real-Time</span>
                        <button
                          type="button"
                          onClick={() => setNotifOpen(false)}
                          className="text-xs text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
                        >
                          Tutup
                        </button>
                      </div>
                      <div className="max-h-80 overflow-y-auto divide-y divide-neutral-100 dark:divide-white/10">
                        {notifications.length === 0 ? (
                          <p className="p-6 text-center text-xs text-neutral-500">Belum ada notifikasi.</p>
                        ) : (
                          notifications.map((n) => {
                            const isRead = n.isRead || Boolean(readBroadcastIds[n.id]);
                            return (
                              <button
                                key={n.id}
                                type="button"
                                onClick={() => void handleMarkNotifRead(n)}
                                className={`w-full text-left px-4 py-3 text-xs space-y-1 transition-colors cursor-pointer ${
                                  isRead
                                    ? 'opacity-65 hover:bg-neutral-50 dark:hover:bg-white/[0.02]'
                                    : 'bg-emerald-50/50 dark:bg-emerald-950/25 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span
                                    className={`font-semibold ${
                                      n.category === 'keamanan'
                                        ? 'text-red-600 dark:text-red-400'
                                        : 'text-emerald-700 dark:text-emerald-400'
                                    }`}
                                  >
                                    {n.title}
                                  </span>
                                </div>
                                <p className="text-neutral-600 dark:text-neutral-300 leading-relaxed">{n.message}</p>
                                <p className="text-[10px] font-mono text-neutral-400">
                                  {formatTimestamp(n.createdAt)}
                                </p>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </header>

            {/* Offline Notice Banner */}
            {isOffline && (
              <div className="no-print bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-800 px-6 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3">
                <span>
                  Mode Offline aktif — ujian tetap dapat berjalan dari cache lokal dan akan tersinkronisasi otomatis
                  saat koneksi tersedia.
                </span>
                {simulatedOffline && (
                  <button
                    type="button"
                    onClick={() => setSimulatedOffline(false)}
                    className="font-semibold underline whitespace-nowrap cursor-pointer"
                  >
                    Kembali Daring
                  </button>
                )}
              </div>
            )}

            {/* Main View Switcher */}
            <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-8 py-8">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeView}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                >
                  {activeView === 'overview' && (
                    <OverviewView
                      profile={profile}
                      activeRole={effectiveRole}
                      isRealAdmin={isRealAdmin}
                      exams={exams}
                      students={students}
                      attempts={attempts}
                      proctorLogs={proctorLogs}
                      events={events}
                      schoolSettings={schoolSettings}
                      seeding={seeding}
                      onSeedData={handleSeedSchoolData}
                      onNavigate={setActiveView}
                      onStartExam={setRunningExam}
                    />
                  )}

                  {activeView === 'exams' && (
                    <ExamManagementView
                      exams={exams}
                      attempts={attempts}
                      profile={profile}
                      activeRole={effectiveRole}
                      canManage={canManageInView}
                      onStartExam={setRunningExam}
                      onToast={pushToast}
                    />
                  )}

                  {activeView === 'proctoring' && (
                    <ProctoringView
                      exams={exams}
                      students={students}
                      attempts={attempts}
                      proctorLogs={proctorLogs}
                      profile={profile}
                      canManage={canProctorInView}
                      defaultPocketMode={proctorKioskMode}
                      onToast={pushToast}
                    />
                  )}

                  {activeView === 'analytics' && (
                    <AnalyticsView
                      exams={exams}
                      attempts={attempts}
                      aiReports={aiReports}
                      profile={profile}
                      canManage={canManageInView}
                      onToast={pushToast}
                    />
                  )}

                  {(activeView === 'cards' || activeView === 'recap') && (
                    <ExamCardsAndRecapView
                      mode={activeView}
                      students={students}
                      attempts={attempts}
                      schoolSettings={schoolSettings}
                      profile={profile}
                      canManage={canManageInView}
                      onToast={pushToast}
                    />
                  )}

                  {activeView === 'parents' && (
                    <ParentReportsView
                      students={students}
                      attempts={attempts}
                      reports={parentReports}
                      profile={profile}
                      canManage={canManageInView}
                      onToast={pushToast}
                    />
                  )}

                  {activeView === 'calendar' && (
                    <CalendarNotificationsView
                      events={events}
                      schoolName={schoolSettings.schoolName}
                      profile={profile}
                      canManage={canManageInView}
                      onToast={pushToast}
                    />
                  )}

                  {activeView === 'mobile_app' && (
                    <StudentMobileAppView
                      schoolName={schoolSettings.schoolName}
                      onToast={pushToast}
                      onPreviewStudentMode={() => setPreviewStudentKiosk(true)}
                    />
                  )}

                  {activeView === 'school_profile' && isRealAdmin && (
                    <SchoolProfileView
                      schoolSettings={schoolSettings}
                      profile={profile}
                      isAdmin={isRealAdmin}
                      onSaved={(next) => {
                        setSchoolSettings(next);
                        saveCachedSchoolBrand(next);
                        setProfile((prev) => (prev ? { ...prev, schoolName: next.schoolName } : prev));
                      }}
                      onReplayIntro={() => setShowSplash(true)}
                      onToast={pushToast}
                    />
                  )}

                  {activeView === 'teachers' && isRealAdmin && (
                    <TeacherAccountsView
                      profile={profile}
                      isOwnerAdmin={isOwnerAdmin}
                      users={allUsers}
                      invites={roleInvites}
                      exams={exams}
                      onToast={pushToast}
                    />
                  )}

                  {(activeView === 'billing' || activeView === 'cloud') && (
                    <BillingAndCloudView
                      mode={activeView}
                      activeStudentCount={activeStudentCount}
                      invoices={invoices}
                      billingConfig={billingConfig}
                      schoolSettings={schoolSettings}
                      profile={profile}
                      isAdmin={isRealAdmin}
                      isOwnerAdmin={isOwnerAdmin}
                      offlineQueueCount={offlineQueueCount}
                      onSyncOfflineQueue={syncOfflineQueue}
                      onToast={pushToast}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </main>
          </div>
        </div>
      )}

      {/* Inline Mobile Student App Kiosk Preview Overlay */}
      {previewStudentKiosk && profile && (
        <div className="no-print fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-[390px] bg-[#050a07] text-white border border-emerald-500/40 rounded-[28px] overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-display font-semibold tracking-[0.1em]">
                <ZamradMark size={22} logoUrl={schoolSettings.logoUrl} schoolName={schoolSettings.schoolName} />
                <span>UBihos HP</span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewStudentKiosk(false)}
                className="text-xs text-neutral-300 hover:text-white px-2.5 py-1 border border-white/15 rounded-lg cursor-pointer"
              >
                Tutup
              </button>
            </div>
            <div className="p-5 space-y-5 max-h-[78vh] overflow-y-auto">
              <div>
                <p className="text-[11px] font-mono text-emerald-400">PRATINJAU TAMPILAN SISWA</p>
                <h3 className="mt-1 text-lg font-display font-semibold">{schoolSettings.schoolName}</h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Masuk sebagai {profile.displayName} · {profile.className || 'XII IPA 1'}
                </p>
              </div>

              <div className="space-y-3">
                <p className="text-xs font-medium text-neutral-300">
                  Ujian Aktif ({exams.filter((e) => e.status === 'active' || e.status === 'published').length})
                </p>
                {exams.filter((e) => e.status === 'active' || e.status === 'published').length === 0 ? (
                  <p className="text-xs text-neutral-400 py-6 text-center border border-white/10 rounded-xl">
                    Belum ada ujian aktif. Buat soal di menu Ujian &amp; Soal.
                  </p>
                ) : (
                  exams
                    .filter((e) => e.status === 'active' || e.status === 'published')
                    .map((ex) => (
                      <div
                        key={ex.id}
                        className="p-4 rounded-xl bg-[#0c1711] border border-white/10 space-y-3"
                      >
                        <div>
                          <p className="text-[11px] font-mono text-emerald-400">
                            {ex.subject} · {ex.durationMinutes} menit · {ex.questionCount} soal
                          </p>
                          <h4 className="mt-1 text-sm font-display font-semibold text-white">{ex.title}</h4>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewStudentKiosk(false);
                            setRunningExam(ex);
                          }}
                          className="w-full min-h-[44px] py-2.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer"
                        >
                          Mulai Ujian (Masukkan Token)
                        </button>
                      </div>
                    ))
                )}
              </div>

              <div className="pt-3 border-t border-white/10">
                <PWAInstallButton variant="sidebar" label="Pasang Ikon UBihos di HP" alwaysShowGuide />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Secure Exam Runner Overlay */}
      {runningExam && profile && (
        <SecureExamRunner
          exam={runningExam}
          profile={profile}
          simulatedOffline={simulatedOffline}
          onToggleSimulatedOffline={() => setSimulatedOffline((v) => !v)}
          onClose={() => {
            setRunningExam(null);
            setOfflineQueueCount(getOfflineQueueCount());
          }}
          onSyncPending={syncOfflineQueue}
          onToast={pushToast}
        />
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ZamradApp />
    </ErrorBoundary>
  );
}
