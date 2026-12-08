import { useMemo, useState } from 'react';
import {
  BellRing,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LockOpen,
  Maximize2,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatTimestamp } from '../lib/exportUtils';
import type {
  AttemptRecord,
  ExamRecord,
  ProctorLogRecord,
  StudentRecord,
  UserProfile,
} from '../types/exam';

interface ProctoringViewProps {
  exams: ExamRecord[];
  students: StudentRecord[];
  attempts: AttemptRecord[];
  proctorLogs: ProctorLogRecord[];
  profile: UserProfile;
  canManage: boolean;
  defaultPocketMode?: boolean;
  onToast: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
}

interface UnifiedParticipant {
  key: string;
  studentName: string;
  className: string;
  nisn?: string;
  room?: string;
  seatNumber?: string;
  studentToken?: string;
  attempt?: AttemptRecord;
  state: 'not_joined' | 'in_progress' | 'flagged' | 'locked' | 'submitted';
}

const EVENT_LABELS: Record<string, string> = {
  tab_switch: 'Pindah Tab Browser',
  window_blur: 'Kehilangan Fokus Layar',
  fullscreen_exit: 'Keluar Layar Penuh',
  copy_attempt: 'Percobaan Salin/Tempel',
  devtools_key: 'Pintasan Terlarang',
  face_mismatch: 'Anomali Wajah',
  face_verified: 'Wajah Terverifikasi',
  offline_switch: 'Beralih ke Offline',
  online_resync: 'Sinkronisasi Ulang Daring',
};

export function ProctoringView({
  exams,
  students,
  attempts,
  proctorLogs,
  profile,
  canManage,
  defaultPocketMode = false,
  onToast,
}: ProctoringViewProps) {
  const activeExams = useMemo(
    () => exams.filter((e) => e.status === 'active' || e.status === 'published'),
    [exams]
  );

  const availableRooms = useMemo(() => {
    const set = new Set<string>();
    for (const s of students) {
      if (s.room) set.add(s.room);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [students]);

  const [selectedExamId, setSelectedExamId] = useState<string>('all');
  const [selectedRoom, setSelectedRoom] = useState<string>(() => profile.room || 'all');
  const [participantFilter, setParticipantFilter] = useState<
    'all' | 'in_progress' | 'not_joined' | 'issue' | 'submitted'
  >('all');
  const [searchParticipant, setSearchParticipant] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'critical' | 'warning' | 'info'>('all');
  const [tokensVisible, setTokensVisible] = useState(true);
  const [copiedTokenId, setCopiedTokenId] = useState<string | null>(null);
  const [zoomedExam, setZoomedExam] = useState<ExamRecord | null>(null);
  const [pocketMode, setPocketMode] = useState(defaultPocketMode);
  const [pocketTab, setPocketTab] = useState<'tokens' | 'participants' | 'alerts'>('tokens');
  const [warnMessage, setWarnMessage] = useState('');
  const [sendingWarn, setSendingWarn] = useState(false);

  const effectiveRoom =
    selectedRoom !== 'all' && availableRooms.length > 0 && !availableRooms.includes(selectedRoom)
      ? 'all'
      : selectedRoom;

  // Attempts filtered by selected exam
  const examScopedAttempts = useMemo(() => {
    if (selectedExamId === 'all') return attempts;
    return attempts.filter((a) => a.examId === selectedExamId);
  }, [attempts, selectedExamId]);

  // Unified live participant list: joins active students roster + live attempts
  const unifiedParticipants = useMemo<UnifiedParticipant[]>(() => {
    const activeStudents = students.filter((s) => s.status === 'active');
    const matchedAttemptIds = new Set<string>();
    const rows: UnifiedParticipant[] = [];

    for (const s of activeStudents) {
      if (effectiveRoom !== 'all' && s.room !== effectiveRoom) continue;
      const match = examScopedAttempts.find(
        (a) =>
          (s.studentUid && a.studentUid === s.studentUid) ||
          (s.nisn && a.nisn && a.nisn === s.nisn) ||
          a.studentId === s.id ||
          a.studentName.trim().toLowerCase() === s.fullName.trim().toLowerCase()
      );
      if (match) matchedAttemptIds.add(match.id);
      rows.push({
        key: `stu_${s.id}`,
        studentName: s.fullName,
        className: s.className,
        nisn: s.nisn,
        room: s.room,
        seatNumber: s.seatNumber,
        studentToken: s.tokenCode,
        attempt: match,
        state: match ? match.status : 'not_joined',
      });
    }

    // Also include live attempts from Google accounts not yet linked to a student card
    if (effectiveRoom === 'all') {
      for (const a of examScopedAttempts) {
        if (matchedAttemptIds.has(a.id)) continue;
        rows.push({
          key: `att_${a.id}`,
          studentName: a.studentName,
          className: a.className,
          nisn: a.nisn,
          attempt: a,
          state: a.status,
        });
      }
    }

    const order: Record<UnifiedParticipant['state'], number> = {
      locked: 0,
      flagged: 1,
      in_progress: 2,
      not_joined: 3,
      submitted: 4,
    };
    rows.sort((a, b) => order[a.state] - order[b.state] || a.studentName.localeCompare(b.studentName));
    return rows;
  }, [students, examScopedAttempts, effectiveRoom]);

  const filteredParticipants = useMemo(() => {
    const q = searchParticipant.trim().toLowerCase();
    return unifiedParticipants.filter((p) => {
      const matchTab =
        participantFilter === 'all'
          ? true
          : participantFilter === 'issue'
          ? p.state === 'locked' || p.state === 'flagged' || (p.attempt?.violationCount ?? 0) > 0
          : p.state === participantFilter;
      if (!matchTab) return false;
      if (!q) return true;
      return (
        p.studentName.toLowerCase().includes(q) ||
        p.className.toLowerCase().includes(q) ||
        (p.room || '').toLowerCase().includes(q) ||
        (p.nisn || '').toLowerCase().includes(q) ||
        (p.studentToken || '').toLowerCase().includes(q)
      );
    });
  }, [unifiedParticipants, participantFilter, searchParticipant]);

  const countInProgress = unifiedParticipants.filter((p) => p.state === 'in_progress').length;
  const countNotJoined = unifiedParticipants.filter((p) => p.state === 'not_joined').length;
  const countIssues = unifiedParticipants.filter(
    (p) => p.state === 'locked' || p.state === 'flagged' || (p.attempt?.violationCount ?? 0) > 0
  ).length;
  const countSubmitted = unifiedParticipants.filter((p) => p.state === 'submitted').length;

  const scopedLogs = useMemo(() => {
    return proctorLogs.filter((l) => {
      const matchExam = selectedExamId === 'all' || l.examId === selectedExamId;
      const matchSev = severityFilter === 'all' || l.severity === severityFilter;
      return matchExam && matchSev;
    });
  }, [proctorLogs, selectedExamId, severityFilter]);

  const unresolvedCount = proctorLogs.filter((l) => !l.resolved && l.severity !== 'info').length;

  const handleCopyToken = async (id: string, code: string, label: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedTokenId(id);
      onToast(`Token ${label} (${code}) disalin.`, 'success');
      window.setTimeout(() => setCopiedTokenId(null), 1800);
    } catch {
      onToast(`Token: ${code}`, 'success');
    }
  };

  const handleResolveLog = async (logId: string) => {
    try {
      await updateDoc(doc(db, 'proctorLogs', logId), { resolved: true });
      onToast('Peringatan ditandai sudah ditinjau.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `proctorLogs/${logId}`);
    }
  };

  const handleUpdateAttemptStatus = async (
    attempt: AttemptRecord,
    nextStatus: 'in_progress' | 'locked'
  ) => {
    try {
      await updateDoc(doc(db, 'attempts', attempt.id), {
        status: nextStatus,
        ...(nextStatus === 'locked' ? { lastViolationType: 'Dikunci pengawas ruang' } : {}),
        updatedAt: serverTimestamp(),
      });
      onToast(
        nextStatus === 'in_progress'
          ? `Sesi ${attempt.studentName} dibuka kembali oleh pengawas.`
          : `Sesi ${attempt.studentName} dikunci sementara oleh pengawas.`,
        nextStatus === 'in_progress' ? 'success' : 'warning'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `attempts/${attempt.id}`);
    }
  };

  const handleBroadcastAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!warnMessage.trim()) return;
    setSendingWarn(true);
    try {
      await addDoc(collection(db, 'notifications'), {
        ownerId: profile.uid,
        targetRole: 'siswa',
        targetUid: 'all',
        title: `Instruksi Pengawas (${profile.displayName.slice(0, 40)})`,
        message: warnMessage.trim().slice(0, 390),
        category: 'keamanan',
        isRead: false,
        createdAt: serverTimestamp(),
      });
      setWarnMessage('');
      onToast('Pesan pengingat integritas dikirim real-time ke seluruh peserta.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'notifications');
    } finally {
      setSendingWarn(false);
    }
  };

  const stateMeta = (state: UnifiedParticipant['state']) => {
    switch (state) {
      case 'submitted':
        return { label: 'Selesai', tone: 'text-emerald-700 dark:text-emerald-400' };
      case 'locked':
        return { label: 'Terkunci', tone: 'text-red-600 dark:text-red-400' };
      case 'flagged':
        return { label: 'Ditandai', tone: 'text-amber-700 dark:text-amber-400' };
      case 'in_progress':
        return { label: 'Mengerjakan', tone: 'text-emerald-700 dark:text-emerald-400' };
      default:
        return { label: 'Belum Masuk', tone: 'text-neutral-500 dark:text-neutral-400' };
    }
  };

  const examsToShowInTokenStrip =
    selectedExamId === 'all'
      ? activeExams
      : exams.filter((e) => e.id === selectedExamId);

  return (
    <div className="space-y-7">
      {/* Header + Quick Mode Pengawas HP CTA */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-display font-semibold text-[#07110b] dark:text-white">
            Pengawasan Live &amp; Token Ujian
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Pantau token ruang ujian, kehadiran peserta, aktivitas layar, verifikasi wajah, serta kunci/buka sesi
            langsung dari HP atau desktop.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setTokensVisible((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-neutral-200 dark:border-white/15 bg-white dark:bg-[#0b140f] text-neutral-700 dark:text-neutral-200 hover:border-emerald-500 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            {tokensVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{tokensVisible ? 'Sembunyikan Token' : 'Tampilkan Token'}</span>
          </button>
          <button
            type="button"
            onClick={() => setPocketMode(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Mode Pengawas HP</span>
          </button>
        </div>
      </div>

      {/* Live Token Strip — Obsidian Luxury */}
      <div className="bg-[#050a07] text-white border border-emerald-500/30 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
            <KeyRound className="w-4 h-4 shrink-0" />
            <span>TOKEN UJIAN AKTIF ({examsToShowInTokenStrip.length})</span>
            {effectiveRoom !== 'all' && (
              <>
                <span aria-hidden="true">·</span>
                <span>RUANG {effectiveRoom.toUpperCase()}</span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter paket ujian"
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className="px-3 py-1.5 text-xs bg-[#0c1711] border border-white/15 rounded-lg text-neutral-100 cursor-pointer max-w-[220px]"
            >
              <option value="all">Semua Ujian Aktif</option>
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.subject} — {ex.className}
                </option>
              ))}
            </select>

            {availableRooms.length > 0 && (
              <select
                aria-label="Filter ruang ujian"
                value={effectiveRoom}
                onChange={(e) => setSelectedRoom(e.target.value)}
                className="px-3 py-1.5 text-xs bg-[#0c1711] border border-white/15 rounded-lg text-neutral-100 cursor-pointer"
              >
                <option value="all">Semua Ruang</option>
                {availableRooms.map((rm) => (
                  <option key={rm} value={rm}>
                    Ruang {rm}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {examsToShowInTokenStrip.length === 0 ? (
          <p className="text-sm text-neutral-400 py-3">
            Belum ada ujian berstatus aktif atau terjadwal. Terbitkan paket soal di menu Ujian &amp; Soal.
          </p>
        ) : (
          <div className="divide-y divide-white/10">
            {examsToShowInTokenStrip.map((ex) => {
              const exAttempts = attempts.filter((a) => a.examId === ex.id);
              const running = exAttempts.filter((a) => a.status === 'in_progress' || a.status === 'flagged').length;
              const done = exAttempts.filter((a) => a.status === 'submitted').length;
              return (
                <div
                  key={ex.id}
                  className="py-3.5 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-display font-semibold text-white truncate">{ex.title}</p>
                    <p className="text-xs text-neutral-400 mt-0.5 tabular-nums">
                      {ex.subject} · {ex.className} · {ex.durationMinutes} mnt · {ex.scheduledTime} ·{' '}
                      <span className="text-emerald-400 font-mono">
                        {running} berjalan / {done} selesai
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-3.5 py-2 rounded-lg bg-[#0d1d14] border border-emerald-500/40 font-mono text-lg sm:text-xl font-semibold tracking-[0.22em] text-emerald-300 tabular-nums select-all">
                      {tokensVisible ? ex.tokenCode : '••••••'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyToken(ex.id, ex.tokenCode, ex.subject)}
                      aria-label={`Salin token ${ex.title}`}
                      className="p-2.5 text-neutral-300 hover:text-white bg-white/[0.06] hover:bg-white/15 rounded-lg cursor-pointer"
                    >
                      {copiedTokenId === ex.id ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoomedExam(ex)}
                      aria-label={`Perbesar token ${ex.title}`}
                      title="Tampilkan token ukuran besar"
                      className="p-2.5 text-neutral-300 hover:text-white bg-white/[0.06] hover:bg-white/15 rounded-lg cursor-pointer"
                    >
                      <Maximize2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Sedang Mengerjakan',
            value: String(countInProgress),
            tone: 'text-emerald-700 dark:text-emerald-400',
          },
          {
            label: 'Belum Masuk Sesi',
            value: String(countNotJoined),
            tone: 'text-[#07110b] dark:text-white',
          },
          {
            label: 'Ditandai / Terkunci',
            value: String(countIssues),
            tone: countIssues > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400',
          },
          {
            label: 'Sudah Selesai',
            value: String(countSubmitted),
            tone: 'text-[#07110b] dark:text-white',
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-xl p-5"
          >
            <p className="text-xs text-neutral-500 dark:text-neutral-400">{stat.label}</p>
            <p className={`mt-2 text-3xl font-mono font-semibold tabular-nums ${stat.tone}`}>{stat.value}</p>
          </div>
        ))}
      </div>

      {/* Live Participant Roster (Responsive: Cards on Mobile, Table on Desktop) */}
      <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-neutral-200 dark:border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-base font-display font-semibold">
              Daftar Peserta Ujian ({filteredParticipants.length})
            </h3>
            <span className="text-xs font-mono text-neutral-400 lg:hidden">
              {unresolvedCount > 0 ? `${unresolvedCount} alert` : 'Aman'}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 dark:bg-[#050a07] rounded-lg overflow-x-auto">
              {[
                { id: 'all', label: 'Semua' },
                { id: 'in_progress', label: 'Aktif' },
                { id: 'not_joined', label: 'Belum' },
                { id: 'issue', label: 'Masalah' },
                { id: 'submitted', label: 'Selesai' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setParticipantFilter(t.id as typeof participantFilter)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                    participantFilter === t.id
                      ? 'bg-white dark:bg-[#17281e] text-[#07110b] dark:text-white shadow-xs'
                      : 'text-neutral-500 dark:text-neutral-400'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <input
              type="search"
              value={searchParticipant}
              onChange={(e) => setSearchParticipant(e.target.value)}
              placeholder="Cari nama, ruang, token..."
              className="px-3 py-1.5 text-xs bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg w-full sm:w-52"
            />
          </div>
        </div>

        {/* Mobile Stacked Participant Cards (< md) */}
        <div className="md:hidden divide-y divide-neutral-200 dark:divide-white/10">
          {filteredParticipants.length === 0 ? (
            <p className="p-8 text-center text-sm text-neutral-500">Tidak ada peserta pada filter ini.</p>
          ) : (
            filteredParticipants.map((p) => {
              const meta = stateMeta(p.state);
              const a = p.attempt;
              const pct = a && a.totalQuestions > 0 ? Math.round((a.answeredCount / a.totalQuestions) * 100) : 0;
              return (
                <div key={p.key} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-[#07110b] dark:text-white truncate">
                        {p.studentName}
                      </p>
                      <p className="text-xs text-neutral-500 font-mono truncate">
                        {p.className}
                        {p.room ? ` · ${p.room}` : ''}
                        {p.seatNumber ? ` #${p.seatNumber}` : ''}
                      </p>
                    </div>
                    <span className={`text-xs font-semibold whitespace-nowrap ${meta.tone}`}>{meta.label}</span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                    {p.studentToken && (
                      <button
                        type="button"
                        onClick={() => void handleCopyToken(p.key, p.studentToken!, p.studentName)}
                        className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 cursor-pointer"
                      >
                        <KeyRound className="w-3 h-3" />
                        <span>{tokensVisible ? p.studentToken : '••••'}</span>
                      </button>
                    )}
                    {a ? (
                      <span>
                        {a.status === 'submitted'
                          ? `Nilai: ${a.score}`
                          : `Soal: ${a.answeredCount}/${a.totalQuestions}`}
                        {' · '}
                        {a.faceVerified ? 'Wajah OK' : 'Belum Wajah'}
                        {' · '}
                        <span className={a.violationCount > 0 ? 'text-red-600 dark:text-red-400 font-semibold' : ''}>
                          {a.violationCount}x pelanggaran
                        </span>
                      </span>
                    ) : (
                      <span className="text-neutral-400">Menunggu login siswa</span>
                    )}
                  </div>

                  {a && a.status !== 'submitted' && (
                    <div className="w-full h-1.5 bg-neutral-100 dark:bg-white/10 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  )}

                  {canManage && a && a.status !== 'submitted' && (
                    <div className="pt-1 flex gap-2">
                      {a.status === 'locked' ? (
                        <button
                          type="button"
                          onClick={() => void handleUpdateAttemptStatus(a, 'in_progress')}
                          className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg cursor-pointer"
                        >
                          <LockOpen className="w-3.5 h-3.5" />
                          <span>Buka Kunci Sesi</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleUpdateAttemptStatus(a, 'locked')}
                          className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 text-xs font-medium border border-red-300 dark:border-red-700/60 text-red-700 dark:text-red-300 rounded-lg cursor-pointer"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Kunci Sesi</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Ledger Table (>= md) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-white/10 text-xs text-neutral-500 dark:text-neutral-400 bg-neutral-50/70 dark:bg-white/[0.02]">
                <th className="py-3 px-6 font-medium">Peserta &amp; Ruang</th>
                <th className="py-3 px-4 font-medium">Token Kartu</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium">Wajah</th>
                <th className="py-3 px-4 font-medium text-right">Pelanggaran</th>
                <th className="py-3 px-4 font-medium text-right">Progres / Nilai</th>
                <th className="py-3 px-6 font-medium text-right">Aksi Pengawas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-white/10">
              {filteredParticipants.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-neutral-500">
                    Tidak ada peserta pada filter ini.
                  </td>
                </tr>
              ) : (
                filteredParticipants.map((p) => {
                  const meta = stateMeta(p.state);
                  const a = p.attempt;
                  return (
                    <tr key={p.key} className="hover:bg-neutral-50/60 dark:hover:bg-white/[0.02]">
                      <td className="py-3.5 px-6">
                        <p className="font-medium text-[#07110b] dark:text-white">{p.studentName}</p>
                        <p className="text-xs text-neutral-500 font-mono">
                          {p.className}
                          {p.room ? ` · ${p.room}` : ''}
                          {p.seatNumber ? ` · Kursi ${p.seatNumber}` : ''}
                          {a?.syncedFromOffline ? ' · Offline Sync' : ''}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-neutral-700 dark:text-emerald-300">
                        {p.studentToken ? (
                          <button
                            type="button"
                            onClick={() => void handleCopyToken(p.key, p.studentToken!, p.studentName)}
                            className="inline-flex items-center gap-1 hover:underline cursor-pointer"
                          >
                            <span>{tokensVisible ? p.studentToken : '••••••'}</span>
                            <Copy className="w-3 h-3 opacity-60" />
                          </button>
                        ) : (
                          <span className="text-neutral-400">—</span>
                        )}
                      </td>
                      <td className={`py-3.5 px-4 text-xs font-semibold ${meta.tone}`}>
                        {meta.label}
                        {a && <span className="block font-normal text-[11px] text-neutral-400">{a.subject}</span>}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono tabular-nums">
                        {!a ? (
                          <span className="text-neutral-400">—</span>
                        ) : a.faceVerified ? (
                          <span className="text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            {a.faceConfidence ? `${a.faceConfidence}%` : 'Valid'}
                          </span>
                        ) : (
                          <span className="text-amber-700 dark:text-amber-400">Belum</span>
                        )}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono tabular-nums font-semibold ${
                          (a?.violationCount ?? 0) >= 2
                            ? 'text-red-600 dark:text-red-400'
                            : (a?.violationCount ?? 0) === 1
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-neutral-400'
                        }`}
                      >
                        {a ? `${a.violationCount}x` : '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold">
                        {!a ? (
                          <span className="text-neutral-400 font-normal text-xs">Belum mulai</span>
                        ) : a.status === 'submitted' ? (
                          a.score
                        ) : (
                          `${a.answeredCount}/${a.totalQuestions}`
                        )}
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        {canManage && a && a.status === 'locked' ? (
                          <button
                            type="button"
                            onClick={() => void handleUpdateAttemptStatus(a, 'in_progress')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-emerald-600 text-emerald-700 dark:text-emerald-400 rounded-md hover:bg-emerald-50 dark:hover:bg-emerald-950 whitespace-nowrap cursor-pointer"
                          >
                            <LockOpen className="w-3.5 h-3.5" />
                            <span>Buka Kunci</span>
                          </button>
                        ) : canManage && a && (a.status === 'in_progress' || a.status === 'flagged') ? (
                          <button
                            type="button"
                            onClick={() => void handleUpdateAttemptStatus(a, 'locked')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-neutral-200 dark:border-white/15 text-neutral-600 dark:text-neutral-300 hover:border-red-500 hover:text-red-600 rounded-md whitespace-nowrap cursor-pointer"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            <span>Kunci</span>
                          </button>
                        ) : (
                          <span className="text-xs text-neutral-400">
                            {a ? formatTimestamp(a.updatedAt) : 'Menunggu'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Broadcast Instant Warning + Event Feed */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-neutral-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-display font-semibold">
              Log Aktivitas Layar Real-Time
              {unresolvedCount > 0 && (
                <span className="ml-2 text-xs font-mono text-red-600 dark:text-red-400">
                  · {unresolvedCount} baru
                </span>
              )}
            </h3>
            <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 dark:bg-[#050a07] rounded-lg">
              {[
                { id: 'all', label: 'Semua' },
                { id: 'critical', label: 'Kritis' },
                { id: 'warning', label: 'Peringatan' },
                { id: 'info', label: 'Info' },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSeverityFilter(s.id as typeof severityFilter)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    severityFilter === s.id
                      ? 'bg-white dark:bg-[#17281e] text-[#07110b] dark:text-white'
                      : 'text-neutral-500'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-neutral-100 dark:divide-white/10">
            {scopedLogs.length === 0 ? (
              <p className="p-8 text-center text-sm text-neutral-500">Belum ada log aktivitas pada kategori ini.</p>
            ) : (
              scopedLogs.map((log) => (
                <div key={log.id} className="px-6 py-4 flex items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs">
                      <span
                        className={`font-semibold inline-flex items-center gap-1 ${
                          log.severity === 'critical'
                            ? 'text-red-600 dark:text-red-400'
                            : log.severity === 'warning'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        {EVENT_LABELS[log.eventType] || log.eventType}
                      </span>
                      <span className="text-neutral-400">·</span>
                      <span className="font-medium text-[#07110b] dark:text-white">{log.studentName}</span>
                      <span className="text-neutral-400">·</span>
                      <span className="text-neutral-500">{log.className}</span>
                    </div>
                    <p className="text-xs text-neutral-600 dark:text-neutral-300">{log.detail}</p>
                    <p className="text-[11px] font-mono text-neutral-400">
                      {log.examTitle} · {formatTimestamp(log.createdAt)}
                    </p>
                  </div>

                  {canManage && !log.resolved ? (
                    <button
                      type="button"
                      onClick={() => void handleResolveLog(log.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-neutral-200 dark:border-white/15 hover:border-emerald-500 rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Tandai Aman</span>
                    </button>
                  ) : (
                    <span className="text-xs text-neutral-400 whitespace-nowrap">
                      {log.resolved ? 'Ditinjau' : 'Aktif'}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {canManage && (
          <form
            onSubmit={handleBroadcastAlert}
            className="lg:col-span-4 bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-sm font-display font-semibold">
              <BellRing className="w-4 h-4 text-emerald-600" />
              <span>Kirim Peringatan Massal</span>
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
              Kirim instruksi atau pengingat integritas langsung ke panel notifikasi seluruh siswa yang sedang ujian.
            </p>
            <textarea
              rows={3}
              required
              maxLength={390}
              value={warnMessage}
              onChange={(e) => setWarnMessage(e.target.value)}
              placeholder="Contoh: Waktu tersisa 10 menit. Mohon tetap berada di layar penuh dan periksa kembali jawaban."
              className="w-full px-3 py-2 text-xs bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
            />
            <button
              type="submit"
              disabled={sendingWarn}
              className="w-full py-2.5 px-4 text-xs font-semibold bg-[#050a07] dark:bg-emerald-600 hover:bg-emerald-800 text-white rounded-lg cursor-pointer"
            >
              {sendingWarn ? 'Mengirim...' : 'Siarkan Notifikasi Real-Time'}
            </button>
          </form>
        )}
      </div>

      {/* Fullscreen Zoomed Token Display Modal */}
      {zoomedExam && (
        <div className="no-print fixed inset-0 z-50 bg-[#050a07]/95 backdrop-blur-md flex flex-col items-center justify-center p-6 text-white text-center">
          <button
            type="button"
            onClick={() => setZoomedExam(null)}
            aria-label="Tutup tampilan token besar"
            className="absolute top-6 right-6 p-3 rounded-xl border border-white/20 text-neutral-300 hover:text-white cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
          <p className="text-xs font-mono tracking-[0.2em] text-emerald-400 uppercase">TOKEN RUANG UJIAN</p>
          <h3 className="mt-2 text-xl sm:text-2xl font-display font-semibold max-w-xl">{zoomedExam.title}</h3>
          <p className="mt-1 text-sm text-neutral-400">
            {zoomedExam.subject} · {zoomedExam.className} · {zoomedExam.durationMinutes} menit
          </p>
          <p
            className="mt-8 px-8 py-6 rounded-2xl bg-[#0c1d14] border border-emerald-500/50 font-mono font-bold text-emerald-300 tracking-[0.26em] tabular-nums select-all"
            style={{ fontSize: 'clamp(2.6rem, 11vw, 6.2rem)' }}
          >
            {zoomedExam.tokenCode}
          </p>
          <button
            type="button"
            onClick={() => void handleCopyToken(zoomedExam.id, zoomedExam.tokenCode, zoomedExam.subject)}
            className="mt-8 inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl cursor-pointer"
          >
            <Copy className="w-4 h-4" />
            <span>Salin Token</span>
          </button>
        </div>
      )}

      {/* Focused Fullscreen Mobile Proctor Pocket Monitor Overlay */}
      {pocketMode && (
        <div className="no-print fixed inset-0 z-50 bg-[#050a07] text-white flex flex-col">
          {/* Compact Top Header */}
          <header className="px-4 h-14 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <p className="text-[10px] font-mono text-emerald-400 tracking-wider">MODE PENGAWAS HP</p>
              <p className="text-sm font-display font-semibold truncate">
                {profile.displayName}
                {effectiveRoom !== 'all' ? ` · Ruang ${effectiveRoom}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPocketMode(false)}
              className="px-3 py-1.5 text-xs font-medium border border-white/20 rounded-lg text-neutral-200 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              Keluar
            </button>
          </header>

          {/* Compact Filter Bar */}
          <div className="px-4 py-2.5 bg-[#09130d] border-b border-white/10 flex items-center gap-2 shrink-0">
            <select
              aria-label="Pilih ujian di mode HP"
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className="flex-1 min-w-0 px-2.5 py-2 text-xs bg-[#050a07] border border-white/15 rounded-lg text-white"
            >
              <option value="all">Semua Ujian ({activeExams.length})</option>
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.subject} — {ex.className}
                </option>
              ))}
            </select>
            {availableRooms.length > 0 && (
              <select
                aria-label="Pilih ruang di mode HP"
                value={effectiveRoom}
                onChange={(e) => setSelectedRoom(e.target.value)}
                className="px-2.5 py-2 text-xs bg-[#050a07] border border-white/15 rounded-lg text-white shrink-0"
              >
                <option value="all">Semua Ruang</option>
                {availableRooms.map((rm) => (
                  <option key={rm} value={rm}>
                    R. {rm}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto px-4 py-4 max-w-xl w-full mx-auto space-y-4">
            {pocketTab === 'tokens' && (
              <>
                <div className="grid grid-cols-4 gap-2 text-center">
                  {[
                    { label: 'Aktif', val: countInProgress, tone: 'text-emerald-400' },
                    { label: 'Belum', val: countNotJoined, tone: 'text-neutral-200' },
                    { label: 'Alert', val: countIssues, tone: countIssues > 0 ? 'text-amber-400' : 'text-emerald-400' },
                    { label: 'Selesai', val: countSubmitted, tone: 'text-white' },
                  ].map((m) => (
                    <div key={m.label} className="p-3 rounded-xl bg-[#0c1711] border border-white/10">
                      <p className={`text-xl font-mono font-semibold tabular-nums ${m.tone}`}>{m.val}</p>
                      <p className="text-[10px] text-neutral-400 mt-0.5">{m.label}</p>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between pt-1">
                  <p className="text-xs font-mono text-neutral-400">TOKEN PAKET UJIAN</p>
                  <button
                    type="button"
                    onClick={() => setTokensVisible((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs text-emerald-400 cursor-pointer"
                  >
                    {tokensVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{tokensVisible ? 'Sembunyikan' : 'Tampilkan'}</span>
                  </button>
                </div>

                {examsToShowInTokenStrip.length === 0 ? (
                  <p className="text-center text-sm text-neutral-400 py-10">Belum ada ujian aktif saat ini.</p>
                ) : (
                  examsToShowInTokenStrip.map((ex) => (
                    <div
                      key={ex.id}
                      className="p-5 rounded-2xl bg-[#0b1610] border border-emerald-500/35 space-y-4"
                    >
                      <div>
                        <p className="text-xs text-emerald-400 font-mono">
                          {ex.subject} · {ex.className} · {ex.durationMinutes} menit
                        </p>
                        <h4 className="mt-1 text-base font-display font-semibold text-white">{ex.title}</h4>
                      </div>
                      <div className="py-4 px-4 rounded-xl bg-[#050a07] border border-white/10 text-center">
                        <p className="text-[10px] font-mono text-neutral-400">TOKEN MASUK</p>
                        <p className="mt-1 text-3xl font-mono font-bold tracking-[0.26em] text-emerald-300 tabular-nums select-all">
                          {tokensVisible ? ex.tokenCode : '••••••'}
                        </p>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyToken(ex.id, ex.tokenCode, ex.subject)}
                          className="min-h-[44px] inline-flex items-center justify-center gap-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl cursor-pointer"
                        >
                          {copiedTokenId === ex.id ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                          <span>{copiedTokenId === ex.id ? 'Tersalin' : 'Salin Token'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setZoomedExam(ex)}
                          className="min-h-[44px] inline-flex items-center justify-center gap-2 text-xs font-medium border border-white/20 text-neutral-200 rounded-xl cursor-pointer"
                        >
                          <Maximize2 className="w-4 h-4" />
                          <span>Perbesar</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </>
            )}

            {pocketTab === 'participants' && (
              <>
                <input
                  type="search"
                  value={searchParticipant}
                  onChange={(e) => setSearchParticipant(e.target.value)}
                  placeholder="Cari nama siswa, kelas, token kartu..."
                  className="w-full px-3.5 py-2.5 text-sm bg-[#0c1711] border border-white/15 rounded-xl text-white"
                />

                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {[
                    { id: 'all', label: `Semua (${unifiedParticipants.length})` },
                    { id: 'in_progress', label: `Aktif (${countInProgress})` },
                    { id: 'not_joined', label: `Belum (${countNotJoined})` },
                    { id: 'issue', label: `Masalah (${countIssues})` },
                    { id: 'submitted', label: `Selesai (${countSubmitted})` },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setParticipantFilter(tab.id as typeof participantFilter)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                        participantFilter === tab.id
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#0c1711] text-neutral-300 border border-white/10'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-2.5">
                  {filteredParticipants.length === 0 ? (
                    <p className="text-center text-sm text-neutral-400 py-10">Tidak ada peserta.</p>
                  ) : (
                    filteredParticipants.map((p) => {
                      const a = p.attempt;
                      const meta = stateMeta(p.state);
                      const pct = a && a.totalQuestions > 0 ? Math.round((a.answeredCount / a.totalQuestions) * 100) : 0;
                      return (
                        <div
                          key={p.key}
                          className="p-4 rounded-xl bg-[#0c1711] border border-white/10 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-white truncate">{p.studentName}</p>
                              <p className="text-[11px] font-mono text-neutral-400">
                                {p.className}
                                {p.room ? ` · R.${p.room}` : ''}
                                {p.seatNumber ? ` #${p.seatNumber}` : ''}
                                {p.studentToken ? ` · Token ${tokensVisible ? p.studentToken : '••••'}` : ''}
                              </p>
                            </div>
                            <span
                              className={`text-xs font-semibold whitespace-nowrap ${
                                p.state === 'locked'
                                  ? 'text-red-400'
                                  : p.state === 'flagged'
                                  ? 'text-amber-400'
                                  : p.state === 'not_joined'
                                  ? 'text-neutral-400'
                                  : 'text-emerald-400'
                              }`}
                            >
                              {meta.label}
                            </span>
                          </div>

                          {a && (
                            <>
                              <div className="flex items-center justify-between text-xs font-mono text-neutral-300 tabular-nums">
                                <span>
                                  {a.status === 'submitted'
                                    ? `Nilai Akhir: ${a.score}`
                                    : `Terjawab: ${a.answeredCount}/${a.totalQuestions} (${pct}%)`}
                                </span>
                                <span className={a.violationCount > 0 ? 'text-amber-400' : 'text-neutral-400'}>
                                  {a.faceVerified ? 'Wajah OK' : 'Belum Wajah'} · {a.violationCount}x
                                </span>
                              </div>
                              {a.status !== 'submitted' && (
                                <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                                  <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
                                </div>
                              )}
                              {canManage && a.status !== 'submitted' && (
                                <div className="pt-1">
                                  {a.status === 'locked' ? (
                                    <button
                                      type="button"
                                      onClick={() => void handleUpdateAttemptStatus(a, 'in_progress')}
                                      className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg cursor-pointer"
                                    >
                                      <LockOpen className="w-3.5 h-3.5" />
                                      <span>Buka Kunci Sesi</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => void handleUpdateAttemptStatus(a, 'locked')}
                                      className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 text-xs font-medium border border-red-500/40 text-red-300 rounded-lg cursor-pointer"
                                    >
                                      <Lock className="w-3.5 h-3.5" />
                                      <span>Kunci Sesi Peserta</span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}

            {pocketTab === 'alerts' && (
              <>
                {canManage && (
                  <form onSubmit={handleBroadcastAlert} className="p-4 rounded-xl bg-[#0c1711] border border-white/10 space-y-2.5">
                    <p className="text-xs font-medium text-emerald-400">Kirim Pesan ke HP Seluruh Peserta</p>
                    <input
                      type="text"
                      required
                      maxLength={390}
                      value={warnMessage}
                      onChange={(e) => setWarnMessage(e.target.value)}
                      placeholder="Contoh: Waktu tersisa 15 menit..."
                      className="w-full px-3 py-2.5 text-xs bg-[#050a07] border border-white/15 rounded-lg text-white"
                    />
                    <button
                      type="submit"
                      disabled={sendingWarn}
                      className="w-full min-h-[42px] text-xs font-semibold bg-emerald-600 text-white rounded-lg cursor-pointer"
                    >
                      {sendingWarn ? 'Mengirim...' : 'Siarkan Pengumuman'}
                    </button>
                  </form>
                )}

                <div className="space-y-2.5">
                  {scopedLogs.length === 0 ? (
                    <p className="text-center text-sm text-neutral-400 py-8">Belum ada peringatan pelanggaran.</p>
                  ) : (
                    scopedLogs.map((log) => (
                      <div
                        key={log.id}
                        className="p-4 rounded-xl bg-[#0c1711] border border-white/10 flex items-start justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <p
                            className={`text-xs font-semibold ${
                              log.severity === 'critical'
                                ? 'text-red-400'
                                : log.severity === 'warning'
                                ? 'text-amber-400'
                                : 'text-emerald-400'
                            }`}
                          >
                            {EVENT_LABELS[log.eventType] || log.eventType} · {log.studentName}
                          </p>
                          <p className="text-xs text-neutral-300">{log.detail}</p>
                          <p className="text-[10px] font-mono text-neutral-500">{formatTimestamp(log.createdAt)}</p>
                        </div>
                        {canManage && !log.resolved && (
                          <button
                            type="button"
                            onClick={() => void handleResolveLog(log.id)}
                            className="px-3 py-2 text-xs font-medium bg-white/10 hover:bg-emerald-600 text-white rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Aman
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>

          {/* Mobile Bottom Thumb Navigation Bar */}
          <nav className="border-t border-white/10 bg-[#08110c] grid grid-cols-3 shrink-0 pb-[env(safe-area-inset-bottom)]">
            {[
              { id: 'tokens', label: 'Token', icon: KeyRound, count: examsToShowInTokenStrip.length },
              { id: 'participants', label: 'Peserta', icon: Users, count: unifiedParticipants.length },
              { id: 'alerts', label: 'Peringatan', icon: ShieldAlert, count: unresolvedCount },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = pocketTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPocketTab(tab.id as typeof pocketTab)}
                  className={`py-3 flex flex-col items-center justify-center gap-1 text-[11px] font-medium cursor-pointer ${
                    active ? 'text-emerald-400' : 'text-neutral-400'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="tabular-nums">
                    {tab.label} {tab.count > 0 ? `(${tab.count})` : ''}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>
      )}
    </div>
  );
}
