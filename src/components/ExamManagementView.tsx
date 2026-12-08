import { useState } from 'react';
import { Lock, Play, Plus, Trash2, Wand2, X } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { encryptExamQuestions } from '../lib/crypto';
import { formatDateId } from '../lib/exportUtils';
import type { AttemptRecord, ExamQuestion, ExamRecord, UserProfile, UserRole } from '../types/exam';

interface ExamManagementViewProps {
  exams: ExamRecord[];
  attempts: AttemptRecord[];
  profile: UserProfile;
  activeRole: UserRole;
  canManage: boolean;
  onStartExam: (exam: ExamRecord) => void;
  onToast: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
}

const EMPTY_QUESTION = (): ExamQuestion => ({
  id: `q_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
  prompt: '',
  options: ['', '', '', ''],
  correctIndex: 0,
  explanation: '',
  competency: '',
});

export function ExamManagementView({
  exams,
  attempts,
  profile,
  canManage,
  onStartExam,
  onToast,
}: ExamManagementViewProps) {
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'published' | 'draft' | 'closed'>('all');
  const [onlyMine, setOnlyMine] = useState(false);
  const [search, setSearch] = useState('');
  const [showCreator, setShowCreator] = useState(false);

  // Form state (auto-prefill from teacher profile when available)
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState(() => profile.subject || 'Matematika');
  const [className, setClassName] = useState(() =>
    profile.className && profile.className !== 'Semua Kelas' ? profile.className : 'XII IPA 1'
  );
  const [topic, setTopic] = useState('Turunan & Integral');
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [scheduledDate, setScheduledDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [scheduledTime, setScheduledTime] = useState('08:00 WIB');
  const [tokenCode, setTokenCode] = useState(() => `ZMD${Math.floor(100 + Math.random() * 900)}`);
  const [passingScore, setPassingScore] = useState(75);
  const [maxViolations, setMaxViolations] = useState(3);
  const [requireFaceVerify, setRequireFaceVerify] = useState(true);
  const [strictAntiCheat, setStrictAntiCheat] = useState(true);
  const [questions, setQuestions] = useState<ExamQuestion[]>([EMPTY_QUESTION()]);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [saving, setSaving] = useState(false);

  const filteredExams = exams.filter((e) => {
    const matchStatus = filterStatus === 'all' || e.status === filterStatus;
    const matchOwner = !onlyMine || e.ownerId === profile.uid;
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      e.title.toLowerCase().includes(q) ||
      e.subject.toLowerCase().includes(q) ||
      e.className.toLowerCase().includes(q) ||
      (e.authorName || '').toLowerCase().includes(q);
    return matchStatus && matchOwner && matchSearch;
  });

  const handleGenerateWithAi = async () => {
    setAiGenerating(true);
    try {
      const resp = await fetch('/api/ai/generate-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, topic, className, count: 5 }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Gagal membuat soal AI.');
      if (Array.isArray(data.questions) && data.questions.length > 0) {
        setQuestions(data.questions);
        if (!title.trim()) {
          setTitle(`Asesmen ${subject} — ${topic}`);
        }
        onToast(`${data.questions.length} soal HOTS berhasil dibuat dan siap dienkripsi.`, 'success');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal membuat soal dengan AI.', 'error');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    const validQuestions = questions.filter((q) => q.prompt.trim().length > 2 && q.options.every((o) => o.trim()));
    if (validQuestions.length === 0) {
      onToast('Tambahkan minimal 1 soal lengkap beserta 4 pilihan jawaban.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const cleanToken = tokenCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || 'ZMD2026';
      const encryptedBundle = await encryptExamQuestions(validQuestions, cleanToken);
      const id = `exam_${Date.now()}`;
      await setDoc(doc(db, 'exams', id), {
        ownerId: profile.uid,
        authorName: profile.displayName.slice(0, 100),
        title: title.trim().slice(0, 140),
        subject: subject.trim().slice(0, 64),
        className: className.trim().slice(0, 32),
        durationMinutes: Math.max(5, Math.min(240, Number(durationMinutes))),
        scheduledDate: scheduledDate.slice(0, 20),
        scheduledTime: scheduledTime.slice(0, 16),
        tokenCode: cleanToken,
        status: 'active',
        requireFaceVerify,
        strictAntiCheat,
        maxViolations: Math.max(1, Math.min(20, Number(maxViolations))),
        passingScore: Math.max(1, Math.min(100, Number(passingScore))),
        questionCount: validQuestions.length,
        ...encryptedBundle,
        keyHint: `Token ruang ujian: ${cleanToken}`,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      onToast('Paket ujian berhasil dienkripsi AES-GCM-256 dan disimpan ke Firestore.', 'success');
      setShowCreator(false);
      setTitle('');
      setQuestions([EMPTY_QUESTION()]);
      setTokenCode(`ZMD${Math.floor(100 + Math.random() * 900)}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'exams');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (exam: ExamRecord, nextStatus: ExamRecord['status']) => {
    try {
      await updateDoc(doc(db, 'exams', exam.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      onToast(`Status ujian diubah menjadi ${nextStatus}.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `exams/${exam.id}`);
    }
  };

  const handleDeleteExam = async (exam: ExamRecord) => {
    try {
      await deleteDoc(doc(db, 'exams', exam.id));
      onToast('Paket ujian dihapus.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `exams/${exam.id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-display font-semibold text-[#07110b] dark:text-white">
            Paket Ujian Terenkripsi
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Seluruh bank soal dilindungi enkripsi end-to-end AES-GCM-256 sebelum disimpan ke Firestore.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowCreator(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Buat Ujian Baru</span>
          </button>
        )}
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 dark:bg-[#0d1912] rounded-lg overflow-x-auto">
          {[
            { id: 'all', label: 'Semua' },
            { id: 'active', label: 'Aktif' },
            { id: 'published', label: 'Terjadwal' },
            { id: 'closed', label: 'Selesai' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterStatus(tab.id as typeof filterStatus)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filterStatus === tab.id
                  ? 'bg-white dark:bg-[#17281e] text-[#07110b] dark:text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-[#07110b] dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <button
              type="button"
              onClick={() => setOnlyMine((v) => !v)}
              className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                onlyMine
                  ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  : 'border-neutral-200 dark:border-white/10 bg-white dark:bg-[#0b140f] text-neutral-600 dark:text-neutral-300'
              }`}
            >
              {onlyMine ? 'Buatan Saya (Aktif)' : 'Buatan Saya'}
            </button>
          )}
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari judul, mapel, kelas, guru..."
            className="px-3.5 py-2 text-sm bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-lg focus:outline-none focus:border-emerald-500 w-full md:w-64 text-[#07110b] dark:text-white"
          />
        </div>
      </div>

      {/* Exam List */}
      {filteredExams.length === 0 ? (
        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl p-12 text-center">
          <p className="text-base font-display font-medium text-[#07110b] dark:text-white">
            Belum ada paket ujian yang sesuai.
          </p>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            {canManage
              ? 'Buat paket ujian baru atau gunakan generator soal AI untuk memulai.'
              : 'Menunggu jadwal ujian diterbitkan oleh guru atau operator sekolah.'}
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl divide-y divide-neutral-200 dark:divide-white/10">
          {filteredExams.map((exam) => {
            const examAttempts = attempts.filter((a) => a.examId === exam.id);
            const avg =
              examAttempts.filter((a) => a.status === 'submitted').length > 0
                ? Math.round(
                    examAttempts
                      .filter((a) => a.status === 'submitted')
                      .reduce((s, a) => s + a.score, 0) /
                      examAttempts.filter((a) => a.status === 'submitted').length
                  )
                : null;
            const statusText =
              exam.status === 'active'
                ? 'Aktif'
                : exam.status === 'published'
                ? 'Terjadwal'
                : exam.status === 'closed'
                ? 'Ditutup'
                : 'Draf';
            const statusColor =
              exam.status === 'active'
                ? 'text-emerald-700 dark:text-emerald-400'
                : exam.status === 'closed'
                ? 'text-neutral-500'
                : 'text-amber-700 dark:text-amber-400';

            return (
              <div
                key={exam.id}
                className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 hover:bg-neutral-50/70 dark:hover:bg-white/[0.02] transition-colors"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
                    <span className={`font-semibold ${statusColor}`}>{statusText}</span>
                    <span aria-hidden="true">·</span>
                    <span>{exam.subject}</span>
                    <span aria-hidden="true">·</span>
                    <span>{exam.className}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{exam.encryptionAlgo}</span>
                    {exam.authorName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Pembuat: {exam.authorName}</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-lg font-display font-semibold text-[#07110b] dark:text-white">
                    {exam.title}
                  </h3>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-600 dark:text-neutral-400 tabular-nums">
                    <span>
                      {formatDateId(exam.scheduledDate)} · {exam.scheduledTime}
                    </span>
                    <span aria-hidden="true">/</span>
                    <span>{exam.durationMinutes} menit</span>
                    <span aria-hidden="true">/</span>
                    <span>{exam.questionCount} soal</span>
                    <span aria-hidden="true">/</span>
                    <span>{exam.requireFaceVerify ? 'Verifikasi Wajah' : 'Tanpa Kamera'}</span>
                    <span aria-hidden="true">/</span>
                    <span className="font-mono text-[#07110b] dark:text-emerald-300">Token: {exam.tokenCode}</span>
                    {avg !== null && (
                      <>
                        <span aria-hidden="true">/</span>
                        <span className="font-mono">Rata-rata: {avg}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {exam.status !== 'closed' && (
                    <button
                      type="button"
                      onClick={() => onStartExam(exam)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{canManage ? 'Uji Sesi Ujian' : 'Mulai Ujian'}</span>
                    </button>
                  )}

                  {canManage && (
                    <>
                      <select
                        aria-label={`Ubah status ${exam.title}`}
                        value={exam.status}
                        onChange={(e) => void handleToggleStatus(exam, e.target.value as ExamRecord['status'])}
                        className="px-2.5 py-2 text-xs bg-white dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg text-neutral-700 dark:text-neutral-200 cursor-pointer"
                      >
                        <option value="active">Aktif</option>
                        <option value="published">Terjadwal</option>
                        <option value="draft">Draf</option>
                        <option value="closed">Tutup</option>
                      </select>
                      {(profile.role === 'admin' || exam.ownerId === profile.uid) && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteExam(exam)}
                          aria-label="Hapus ujian"
                          className="p-2 text-neutral-400 hover:text-red-600 border border-neutral-200 dark:border-white/10 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Encrypted Exam Modal */}
      {showCreator && (
        <div className="fixed inset-0 z-40 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveExam}
            className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/15 rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-6 my-8"
          >
            <div className="flex items-start justify-between gap-4 border-b border-neutral-100 dark:border-white/10 pb-4">
              <div>
                <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Enkripsi Otomatis AES-GCM-256</span>
                </p>
                <h3 className="mt-1 text-xl font-display font-semibold text-[#07110b] dark:text-white">
                  Buat Paket Ujian Baru
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreator(false)}
                className="p-1.5 text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                  Judul Ujian
                </label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Penilaian Tengah Semester — Matematika"
                  className="w-full px-3.5 py-2.5 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                  Mata Pelajaran
                </label>
                <input
                  type="text"
                  required
                  maxLength={64}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">Kelas</label>
                <input
                  type="text"
                  required
                  maxLength={32}
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                  Tanggal Ujian
                </label>
                <input
                  type="date"
                  required
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                  Jam Mulai
                </label>
                <input
                  type="text"
                  required
                  value={scheduledTime}
                  onChange={(e) => setScheduledTime(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                  Durasi (menit)
                </label>
                <input
                  type="number"
                  min={5}
                  max={240}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-full px-3.5 py-2 text-sm font-mono bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                  Token Kunci Enkripsi
                </label>
                <input
                  type="text"
                  required
                  minLength={4}
                  maxLength={12}
                  value={tokenCode}
                  onChange={(e) => setTokenCode(e.target.value.toUpperCase())}
                  className="w-full px-3.5 py-2 text-sm font-mono uppercase bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">KKM</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={passingScore}
                  onChange={(e) => setPassingScore(Number(e.target.value))}
                  className="w-full px-3.5 py-2 text-sm font-mono bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                  Batas Pelanggaran Layar
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={maxViolations}
                  onChange={(e) => setMaxViolations(Number(e.target.value))}
                  className="w-full px-3.5 py-2 text-sm font-mono bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-6 text-xs text-neutral-700 dark:text-neutral-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireFaceVerify}
                  onChange={(e) => setRequireFaceVerify(e.target.checked)}
                  className="accent-emerald-600"
                />
                <span>Wajib verifikasi wajah kamera</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={strictAntiCheat}
                  onChange={(e) => setStrictAntiCheat(e.target.checked)}
                  className="accent-emerald-600"
                />
                <span>Aktifkan kunci layar penuh &amp; pelacakan tab</span>
              </label>
            </div>

            {/* AI Question Generator Strip */}
            <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="flex-1">
                <label className="block text-xs font-medium text-emerald-900 dark:text-emerald-200 mb-1">
                  Bantu Susun 5 Soal Otomatis dengan AI (Topik)
                </label>
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Contoh: Hukum Newton, Termodinamika, Teks Eksposisi"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#050a07] border border-emerald-300 dark:border-emerald-700 rounded-lg"
                />
              </div>
              <button
                type="button"
                disabled={aiGenerating}
                onClick={() => void handleGenerateWithAi()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold bg-[#050a07] dark:bg-emerald-600 hover:bg-emerald-800 text-white rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>{aiGenerating ? 'Menyusun Soal...' : 'Generate 5 Soal AI'}</span>
              </button>
            </div>

            {/* Questions Editor */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">Daftar Soal ({questions.length})</p>
                <button
                  type="button"
                  onClick={() => setQuestions((prev) => [...prev, EMPTY_QUESTION()])}
                  className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  + Tambah Soal Manual
                </button>
              </div>
              {questions.map((q, qIdx) => (
                <div
                  key={q.id}
                  className="pt-4 border-t border-neutral-200 dark:border-white/10 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-semibold text-neutral-500">Soal #{qIdx + 1}</span>
                    {questions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== qIdx))}
                        className="text-xs text-red-600 hover:underline cursor-pointer"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={2}
                    required
                    value={q.prompt}
                    onChange={(e) => {
                      const next = [...questions];
                      next[qIdx] = { ...q, prompt: e.target.value };
                      setQuestions(next);
                    }}
                    placeholder="Tulis pertanyaan soal..."
                    className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                  />
                  <div className="grid sm:grid-cols-2 gap-2">
                    {q.options.map((opt, oIdx) => (
                      <div key={oIdx} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name={`correct_${q.id}`}
                          checked={q.correctIndex === oIdx}
                          onChange={() => {
                            const next = [...questions];
                            next[qIdx] = { ...q, correctIndex: oIdx };
                            setQuestions(next);
                          }}
                          className="accent-emerald-600"
                          title="Tandai sebagai kunci jawaban"
                        />
                        <input
                          type="text"
                          required
                          value={opt}
                          onChange={(e) => {
                            const nextOpts = [...q.options];
                            nextOpts[oIdx] = e.target.value;
                            const next = [...questions];
                            next[qIdx] = { ...q, options: nextOpts };
                            setQuestions(next);
                          }}
                          placeholder={`Pilihan ${String.fromCharCode(65 + oIdx)}`}
                          className="flex-1 px-2.5 py-1.5 text-xs bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-md"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-neutral-200 dark:border-white/10 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowCreator(false)}
                className="px-4 py-2 text-sm border border-neutral-200 dark:border-white/15 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer"
              >
                {saving ? 'Mengenkripsi & Menyimpan...' : 'Enkripsi & Terbitkan Ujian'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
