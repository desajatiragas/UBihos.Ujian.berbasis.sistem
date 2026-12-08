import { ArrowRight, Database, Pencil, Play, ShieldAlert, ShieldCheck } from 'lucide-react';
import { formatDateId, formatRupiah, formatTimestamp } from '../lib/exportUtils';
import { ZamradMark } from './ZamradLogo3D';
import {
  FREE_STUDENT_QUOTA,
  RATE_PER_EXTRA_STUDENT_IDR,
  type AttemptRecord,
  type CalendarEventRecord,
  type ExamRecord,
  type ProctorLogRecord,
  type SchoolSettingRecord,
  type StudentRecord,
  type UserProfile,
  type UserRole,
  type WorkspaceView,
} from '../types/exam';

interface OverviewViewProps {
  profile: UserProfile;
  activeRole: UserRole;
  isRealAdmin: boolean;
  exams: ExamRecord[];
  students: StudentRecord[];
  attempts: AttemptRecord[];
  proctorLogs: ProctorLogRecord[];
  events: CalendarEventRecord[];
  schoolSettings: SchoolSettingRecord;
  seeding: boolean;
  onSeedData: () => Promise<void>;
  onNavigate: (view: WorkspaceView) => void;
  onStartExam: (exam: ExamRecord) => void;
}

export function OverviewView({
  profile,
  activeRole,
  isRealAdmin,
  exams,
  students,
  attempts,
  proctorLogs,
  events,
  schoolSettings,
  seeding,
  onSeedData,
  onNavigate,
  onStartExam,
}: OverviewViewProps) {
  const activeExams = exams.filter((e) => e.status === 'active' || e.status === 'published');
  const submitted = attempts.filter((a) => a.status === 'submitted');
  const avgScore =
    submitted.length > 0
      ? (submitted.reduce((acc, a) => acc + a.score, 0) / submitted.length).toFixed(1)
      : '—';
  const unresolvedAlerts = proctorLogs.filter((l) => !l.resolved && l.severity !== 'info');
  const activeStudents = students.filter((s) => s.status === 'active').length;
  const totalWithSim = activeStudents + Number(schoolSettings.simulatedExtraStudents || 0);
  const billable = Math.max(0, totalWithSim - FREE_STUDENT_QUOTA);
  const estBill = billable * RATE_PER_EXTRA_STUDENT_IDR;
  const upcomingEvents = [...events]
    .filter((e) => !e.completed)
    .sort((a, b) => `${a.eventDate} ${a.eventTime}`.localeCompare(`${b.eventDate} ${b.eventTime}`))
    .slice(0, 4);

  const isEmpty = exams.length === 0 && students.length === 0;
  const roleLabel =
    activeRole === 'admin'
      ? 'Administrator Sekolah'
      : activeRole === 'guru' || activeRole === 'wali_kelas'
      ? 'Guru & Pengawas Ujian'
      : activeRole === 'pengawas'
      ? 'Pengawas Ruang Ujian'
      : activeRole === 'orang_tua'
      ? 'Portal Orang Tua'
      : 'Peserta Didik';

  return (
    <div className="space-y-8">
      {/* Executive Welcome Hero Strip */}
      <div className="bg-[#050a07] text-white border border-emerald-500/25 rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="flex items-start gap-4 sm:gap-5 min-w-0">
          <ZamradMark
            size={56}
            logoUrl={schoolSettings.logoUrl}
            schoolName={schoolSettings.schoolName}
            className="mt-0.5 hidden sm:inline-flex"
          />
          <div className="space-y-2 min-w-0">
            <p className="text-xs font-mono text-emerald-400">
              {schoolSettings.schoolName} · TA {schoolSettings.academicYear} ({schoolSettings.semester}) · {roleLabel}
            </p>
            <h2 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight">
              Selamat datang di UBihos
            </h2>
            {schoolSettings.tagline && (
              <p className="text-xs font-medium text-emerald-200/90 italic">
                &ldquo;{schoolSettings.tagline}&rdquo;
              </p>
            )}
            <p className="text-sm text-neutral-300 max-w-xl leading-relaxed">
              {activeRole === 'siswa'
                ? 'Pilih jadwal ujian aktif di bawah untuk memulai sesi terenkripsi dengan verifikasi wajah dan perlindungan mode offline.'
                : activeRole === 'pengawas'
                ? 'Buka Pengawasan Live untuk melihat token ujian aktif, memantau kehadiran & progres peserta di HP, serta mengunci atau membuka sesi ujian.'
                : activeRole === 'orang_tua'
                ? 'Pantau perkembangan nilai, skor integritas ujian, serta jadwal akademik putra-putri Anda secara real-time.'
                : 'Kelola ujian terenkripsi AES-GCM-256, pantau token & integritas layar peserta dari HP, cetak kartu QR, dan analisis performa kelas dengan AI.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {isRealAdmin && activeRole === 'admin' && (
            <button
              type="button"
              onClick={() => onNavigate('school_profile')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border border-emerald-400/50 bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-200 hover:text-white rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit Profil &amp; Logo</span>
            </button>
          )}
          {isRealAdmin && isEmpty && (
            <button
              type="button"
              disabled={seeding}
              onClick={() => void onSeedData()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Database className="w-4 h-4" />
              <span>{seeding ? 'Mengisi Data...' : 'Muat Data Contoh Sekolah'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate(activeRole === 'orang_tua' ? 'parents' : 'exams')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-white text-[#050a07] hover:bg-emerald-100 rounded-lg whitespace-nowrap cursor-pointer"
          >
            <span>{activeRole === 'orang_tua' ? 'Buka Laporan Belajar' : 'Lihat Daftar Ujian'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Explicit Empty State Prompt for Admin */}
      {isRealAdmin && isEmpty && (
        <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-display font-semibold text-[#052e16] dark:text-emerald-200">
              Basis data Firestore sekolah Anda masih kosong
            </h3>
            <p className="mt-1 text-xs text-emerald-900/80 dark:text-emerald-300/80 leading-relaxed">
              Isi 6 data siswa, 3 paket ujian terenkripsi AES-GCM-256 (Matematika, Fisika, Bahasa Inggris), log
              anti-kecurangan, jadwal kalender, dan laporan orang tua dengan satu klik agar seluruh fitur dapat langsung
              diuji.
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={() => void onSeedData()}
            className="px-5 py-2.5 text-xs font-semibold bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            {seeding ? 'Memproses...' : 'Isi Data Awal Sekolah'}
          </button>
        </div>
      )}

      {/* 4-Column KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-xl p-5">
          <p className="text-xs text-neutral-500">Ujian Aktif / Terjadwal</p>
          <p className="mt-2 text-3xl font-mono font-semibold text-[#07110b] dark:text-white tabular-nums">
            {activeExams.length}
          </p>
          <p className="mt-1 text-[11px] text-neutral-400">Terenkripsi AES-GCM-256</p>
        </div>

        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-xl p-5">
          <p className="text-xs text-neutral-500">Rata-rata Nilai</p>
          <p className="mt-2 text-3xl font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {avgScore}
          </p>
          <p className="mt-1 text-[11px] text-neutral-400 tabular-nums">{submitted.length} ujian dinilai</p>
        </div>

        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-xl p-5">
          <p className="text-xs text-neutral-500">Peringatan Integritas</p>
          <p
            className={`mt-2 text-3xl font-mono font-semibold tabular-nums ${
              unresolvedAlerts.length > 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {unresolvedAlerts.length}
          </p>
          <p className="mt-1 text-[11px] text-neutral-400">
            {unresolvedAlerts.length > 0 ? 'Perlu tinjauan pengawas' : 'Seluruh sesi aman'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-xl p-5">
          <p className="text-xs text-neutral-500">
            {activeRole === 'admin' ? 'Estimasi Tagihan Bulan Ini' : 'Peserta Aktif'}
          </p>
          <p className="mt-2 text-2xl sm:text-3xl font-mono font-semibold text-[#07110b] dark:text-white tabular-nums truncate">
            {activeRole === 'admin' ? (estBill === 0 ? 'Gratis' : formatRupiah(estBill)) : totalWithSim}
          </p>
          <p className="mt-1 text-[11px] text-neutral-400 font-mono tabular-nums">
            {totalWithSim}/{FREE_STUDENT_QUOTA} kuota gratis
          </p>
        </div>
      </div>

      {/* Main Split: Active Exams + Live Alerts & Upcoming Schedule */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-neutral-200 dark:border-white/10 flex items-center justify-between">
            <h3 className="text-base font-display font-semibold">Sesi Ujian Tersedia</h3>
            <button
              type="button"
              onClick={() => onNavigate('exams')}
              className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              Semua ujian
            </button>
          </div>
          <div className="divide-y divide-neutral-100 dark:divide-white/10">
            {activeExams.length === 0 ? (
              <p className="p-8 text-center text-sm text-neutral-500">Belum ada ujian aktif saat ini.</p>
            ) : (
              activeExams.slice(0, 4).map((exam) => (
                <div key={exam.id} className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs text-neutral-500">
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        {exam.status === 'active' ? 'Aktif' : 'Terjadwal'}
                      </span>{' '}
                      · {exam.subject} · {exam.className} ·{' '}
                      <span className="font-mono">{exam.durationMinutes} mnt</span>
                    </p>
                    <p className="text-sm font-semibold text-[#07110b] dark:text-white truncate">{exam.title}</p>
                    <p className="text-xs text-neutral-500 font-mono tabular-nums">
                      {formatDateId(exam.scheduledDate)} · {exam.scheduledTime} · Token: {exam.tokenCode}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartExam(exam)}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>{activeRole === 'siswa' ? 'Kerjakan' : 'Buka Sesi'}</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          {/* Integrity Alerts Summary */}
          <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-neutral-200 dark:border-white/10 flex items-center justify-between">
              <h3 className="text-base font-display font-semibold">Aktivitas Keamanan Terbaru</h3>
              {activeRole !== 'siswa' && activeRole !== 'orang_tua' && (
                <button
                  type="button"
                  onClick={() => onNavigate('proctoring')}
                  className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Pantau
                </button>
              )}
            </div>
            <div className="divide-y divide-neutral-100 dark:divide-white/10">
              {proctorLogs.length === 0 ? (
                <div className="p-6 flex items-center gap-2.5 text-xs text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Tidak ada pelanggaran layar yang tercatat.</span>
                </div>
              ) : (
                proctorLogs.slice(0, 3).map((log) => (
                  <div key={log.id} className="px-6 py-3.5 space-y-0.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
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
                        {log.studentName}
                      </span>
                      <span className="text-[11px] font-mono text-neutral-400">{formatTimestamp(log.createdAt)}</span>
                    </div>
                    <p className="text-neutral-600 dark:text-neutral-300 line-clamp-2">{log.detail}</p>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Upcoming Calendar Tasks */}
          <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-neutral-200 dark:border-white/10 flex items-center justify-between">
              <h3 className="text-base font-display font-semibold">Agenda &amp; Tugas Terdekat</h3>
              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                Kalender
              </button>
            </div>
            <div className="divide-y divide-neutral-100 dark:divide-white/10">
              {upcomingEvents.length === 0 ? (
                <p className="p-6 text-xs text-neutral-500">Tidak ada tugas atau jadwal mendatang.</p>
              ) : (
                upcomingEvents.map((ev) => (
                  <div key={ev.id} className="px-6 py-3 text-xs flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-[#07110b] dark:text-white truncate">{ev.title}</p>
                      <p className="text-neutral-500">
                        {ev.subject} · {ev.className}
                      </p>
                    </div>
                    <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 whitespace-nowrap tabular-nums">
                      {formatDateId(ev.eventDate)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
