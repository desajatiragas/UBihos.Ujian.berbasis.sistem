import { useState } from 'react';
import { Printer, RefreshCw, Send } from 'lucide-react';
import { addDoc, collection, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatTimestamp, sanitizeId } from '../lib/exportUtils';
import type { AttemptRecord, ParentReportRecord, StudentRecord, UserProfile } from '../types/exam';

interface ParentReportsViewProps {
  students: StudentRecord[];
  attempts: AttemptRecord[];
  reports: ParentReportRecord[];
  profile: UserProfile;
  canManage: boolean;
  onToast: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
}

export function ParentReportsView({
  students,
  attempts,
  reports,
  profile,
  canManage,
  onToast,
}: ParentReportsViewProps) {
  const [selectedStudentId, setSelectedStudentId] = useState<string>(students[0]?.id || '');
  const [generating, setGenerating] = useState(false);

  const handleGenerateReport = async () => {
    const stu = students.find((s) => s.id === (selectedStudentId || students[0]?.id));
    if (!stu) {
      onToast('Pilih siswa terlebih dahulu.', 'warning');
      return;
    }
    setGenerating(true);
    try {
      const stuAttempts = attempts.filter(
        (a) =>
          (a.studentId === stu.id || a.nisn === stu.nisn || a.studentName.toLowerCase() === stu.fullName.toLowerCase()) &&
          a.status === 'submitted'
      );
      const avg =
        stuAttempts.length > 0
          ? Math.round((stuAttempts.reduce((acc, a) => acc + a.score, 0) / stuAttempts.length) * 10) / 10
          : 0;
      const totalViol = stuAttempts.reduce((acc, a) => acc + a.violationCount, 0);
      const integrity = Math.max(0, 100 - totalViol * 15);
      const subjects = stuAttempts.map((a) => ({
        subject: a.subject,
        score: a.score,
        violations: a.violationCount,
      }));

      const resp = await fetch('/api/ai/parent-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentName: stu.fullName,
          className: stu.className,
          averageScore: avg,
          examsCompleted: stuAttempts.length,
          integrityScore: integrity,
          subjects,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Gagal menyusun laporan orang tua.');

      const periodLabel = new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
      const repId = sanitizeId(`rep_${stu.id}`);
      await setDoc(doc(db, 'parentReports', repId), {
        ownerId: profile.uid,
        studentId: stu.id,
        studentUid: stu.studentUid || profile.uid,
        ...(stu.parentUid ? { parentUid: stu.parentUid } : {}),
        studentName: stu.fullName.slice(0, 100),
        nisn: stu.nisn.slice(0, 24),
        className: stu.className.slice(0, 32),
        periodLabel,
        averageScore: avg,
        examsCompleted: stuAttempts.length,
        integrityScore: integrity,
        attendanceNote: `${stuAttempts.length} ujian terselesaikan · Pelanggaran layar ${totalViol}x`,
        aiSummary: String(data.aiSummary || '').slice(0, 1150),
        recommendation: String(data.recommendation || '').slice(0, 760),
        publishedToParent: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await addDoc(collection(db, 'notifications'), {
        ownerId: profile.uid,
        targetRole: 'orang_tua',
        targetUid: 'all',
        title: `Laporan Belajar ${stu.fullName} Terbit`,
        message: `Rata-rata ${avg} dengan integritas ${integrity}% untuk periode ${periodLabel}.`,
        category: 'nilai',
        isRead: false,
        createdAt: serverTimestamp(),
      });

      onToast(`Laporan perkembangan ${stu.fullName} berhasil dibuat dan dikirim ke portal orang tua.`, 'success');
    } catch (err) {
      if (err instanceof Error && err.message.includes('Firestore Error')) {
        handleFirestoreError(err, OperationType.WRITE, 'parentReports');
      } else {
        onToast(err instanceof Error ? err.message : 'Gagal membuat laporan.', 'error');
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleTogglePublish = async (rep: ParentReportRecord) => {
    try {
      await updateDoc(doc(db, 'parentReports', rep.id), {
        publishedToParent: !rep.publishedToParent,
        updatedAt: serverTimestamp(),
      });
      onToast(
        !rep.publishedToParent ? 'Laporan dipublikasikan ke orang tua.' : 'Publikasi laporan disembunyikan.',
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `parentReports/${rep.id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-display font-semibold text-[#07110b] dark:text-white">
            Laporan Perkembangan Orang Tua
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Ringkasan capaian nilai, integritas ujian, dan saran pendampingan belajar otomatis untuk wali murid.
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-neutral-300 dark:border-white/20 rounded-lg hover:border-emerald-500 whitespace-nowrap cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>Cetak Laporan</span>
        </button>
      </div>

      {canManage && students.length > 0 && (
        <div className="no-print bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
            <label htmlFor="parent-stu-select" className="text-xs font-medium text-neutral-600 dark:text-neutral-300 whitespace-nowrap">
              Susun Laporan Otomatis AI:
            </label>
            <select
              id="parent-stu-select"
              value={selectedStudentId || students[0]?.id}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="px-3 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg flex-1 max-w-sm"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} — {s.className} ({s.nisn})
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={generating}
            onClick={() => void handleGenerateReport()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded-lg whitespace-nowrap cursor-pointer"
          >
            {generating ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>{generating ? 'Menyusun Laporan...' : 'Buat & Kirim ke Orang Tua'}</span>
          </button>
        </div>
      )}

      {reports.length === 0 ? (
        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl p-12 text-center text-sm text-neutral-500">
          Belum ada laporan perkembangan orang tua yang diterbitkan.
        </div>
      ) : (
        <div className="grid lg:grid-cols-2 gap-6">
          {reports.map((rep) => (
            <article
              key={rep.id}
              className="print-break-avoid bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 space-y-5"
            >
              <div className="flex items-start justify-between gap-4 border-b border-neutral-100 dark:border-white/10 pb-4">
                <div>
                  <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
                    {rep.periodLabel} · {rep.className}
                  </p>
                  <h3 className="mt-1 text-lg font-display font-semibold text-[#07110b] dark:text-white">
                    {rep.studentName}
                  </h3>
                  <p className="text-xs text-neutral-500">
                    NISN {rep.nisn || '-'} · {rep.attendanceNote || 'Aktif'}
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-xs text-neutral-500">Rata-rata</p>
                  <p className="text-3xl font-mono font-semibold text-[#07110b] dark:text-white tabular-nums">
                    {rep.averageScore}
                  </p>
                  <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                    Integritas {rep.integrityScore}%
                  </p>
                </div>
              </div>

              <div className="space-y-3 text-sm leading-relaxed">
                <div>
                  <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-1">
                    Ringkasan Perkembangan
                  </p>
                  <p className="text-neutral-700 dark:text-neutral-200">{rep.aiSummary}</p>
                </div>
                {rep.recommendation && (
                  <div>
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-1">
                      Saran Pendampingan di Rumah
                    </p>
                    <p className="text-neutral-700 dark:text-neutral-300">{rep.recommendation}</p>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-neutral-100 dark:border-white/10 flex items-center justify-between text-xs text-neutral-500">
                <span>Diperbarui {formatTimestamp(rep.updatedAt)}</span>
                {canManage ? (
                  <button
                    type="button"
                    onClick={() => void handleTogglePublish(rep)}
                    className={`no-print font-medium cursor-pointer ${
                      rep.publishedToParent ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-600'
                    }`}
                  >
                    {rep.publishedToParent ? 'Terbit untuk Orang Tua' : 'Tersembunyi (Klik Terbitkan)'}
                  </button>
                ) : (
                  <span className="text-emerald-700 dark:text-emerald-400 font-medium">Resmi dari Wali Kelas</span>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
