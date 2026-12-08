import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BrainCircuit, RefreshCw } from 'lucide-react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatTimestamp } from '../lib/exportUtils';
import type { AiAnalyticRecord, AttemptRecord, ExamRecord, UserProfile } from '../types/exam';

interface AnalyticsViewProps {
  exams: ExamRecord[];
  attempts: AttemptRecord[];
  aiReports: AiAnalyticRecord[];
  profile: UserProfile;
  canManage: boolean;
  onToast: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
}

export function AnalyticsView({
  exams,
  attempts,
  aiReports,
  profile,
  canManage,
  onToast,
}: AnalyticsViewProps) {
  const [selectedClass, setSelectedClass] = useState<string>('all');
  const [runningAi, setRunningAi] = useState(false);

  const classes = useMemo(() => {
    const set = new Set<string>();
    attempts.forEach((a) => set.add(a.className));
    exams.forEach((e) => set.add(e.className));
    return ['all', ...Array.from(set).sort()];
  }, [attempts, exams]);

  const scopedAttempts = useMemo(
    () =>
      attempts.filter((a) => {
        if (selectedClass === 'all') return true;
        return a.className === selectedClass;
      }),
    [attempts, selectedClass]
  );

  const submitted = useMemo(() => scopedAttempts.filter((a) => a.status === 'submitted'), [scopedAttempts]);

  const subjectChart = useMemo(() => {
    const map = new Map<string, { total: number; count: number; violations: number }>();
    for (const a of submitted) {
      const cur = map.get(a.subject) || { total: 0, count: 0, violations: 0 };
      cur.total += a.score;
      cur.count += 1;
      cur.violations += a.violationCount;
      map.set(a.subject, cur);
    }
    return Array.from(map.entries()).map(([subject, val]) => ({
      subject,
      rataRata: Math.round(val.total / Math.max(1, val.count)),
      peserta: val.count,
      pelanggaran: val.violations,
    }));
  }, [submitted]);

  const distributionChart = useMemo(() => {
    const buckets = [
      { range: '0-59', count: 0, color: '#dc2626' },
      { range: '60-74', count: 0, color: '#d97706' },
      { range: '75-89', count: 0, color: '#059669' },
      { range: '90-100', count: 0, color: '#047857' },
    ];
    for (const a of submitted) {
      if (a.score < 60) buckets[0].count += 1;
      else if (a.score < 75) buckets[1].count += 1;
      else if (a.score < 90) buckets[2].count += 1;
      else buckets[3].count += 1;
    }
    return buckets;
  }, [submitted]);

  const avgScore =
    submitted.length > 0
      ? (submitted.reduce((s, a) => s + a.score, 0) / submitted.length).toFixed(1)
      : '0.0';
  const passRate =
    submitted.length > 0
      ? Math.round((submitted.filter((a) => a.score >= 75).length / submitted.length) * 100)
      : 0;
  const avgIntegrity =
    scopedAttempts.length > 0
      ? Math.round(
          scopedAttempts.reduce((s, a) => s + Math.max(0, 100 - a.violationCount * 15), 0) /
            scopedAttempts.length
        )
      : 100;

  const handleRunAiAnalysis = async () => {
    if (scopedAttempts.length === 0) {
      onToast('Belum ada data hasil ujian untuk dianalisis oleh AI.', 'warning');
      return;
    }
    setRunningAi(true);
    try {
      const scopeLabel = selectedClass === 'all' ? 'Seluruh Kelas' : `Kelas ${selectedClass}`;
      const metrics = {
        totalAttempts: scopedAttempts.length,
        submittedCount: submitted.length,
        averageScore: Number(avgScore),
        passRatePercent: passRate,
        averageIntegrityPercent: avgIntegrity,
        subjectBreakdown: subjectChart,
        scoreDistribution: distributionChart.map(({ range, count }) => ({ range, count })),
        flaggedStudents: scopedAttempts
          .filter((a) => a.violationCount > 0 || a.score < 75)
          .slice(0, 12)
          .map((a) => ({
            name: a.studentName,
            className: a.className,
            subject: a.subject,
            score: a.score,
            violations: a.violationCount,
            syncedFromOffline: a.syncedFromOffline,
          })),
      };

      const resp = await fetch('/api/ai/class-analytics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scopeLabel, metrics }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Gagal menjalankan analisis AI.');

      await addDoc(collection(db, 'aiAnalytics'), {
        ownerId: profile.uid,
        scopeLabel,
        summary: String(data.summary || '').slice(0, 1950),
        strengths: String(data.strengths || '').slice(0, 1150),
        risks: String(data.risks || '').slice(0, 1150),
        recommendations: String(data.recommendations || '').slice(0, 1450),
        createdAt: serverTimestamp(),
      });

      onToast('Analisis performa kelas berbasis AI selesai dan diarsipkan.', 'success');
    } catch (err) {
      if (err instanceof Error && err.message.includes('Firestore Error')) {
        handleFirestoreError(err, OperationType.CREATE, 'aiAnalytics');
      } else {
        onToast(err instanceof Error ? err.message : 'Gagal menjalankan analisis AI.', 'error');
      }
    } finally {
      setRunningAi(false);
    }
  };

  const latestAi = aiReports[0];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-display font-semibold text-[#07110b] dark:text-white">
            Analitik Performa &amp; Wawasan AI
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Visualisasi sebaran nilai, ketuntasan KKM, skor integritas, dan evaluasi otomatis berbasis Gemini AI.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter kelas"
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/15 rounded-lg cursor-pointer"
          >
            {classes.map((c) => (
              <option key={c} value={c}>
                {c === 'all' ? 'Semua Kelas' : c}
              </option>
            ))}
          </select>

          {canManage && (
            <button
              type="button"
              disabled={runningAi}
              onClick={() => void handleRunAiAnalysis()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded-lg whitespace-nowrap cursor-pointer"
            >
              {runningAi ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <BrainCircuit className="w-3.5 h-3.5" />}
              <span>{runningAi ? 'Menganalisis...' : 'Jalankan Analisis AI'}</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-xl p-5">
          <p className="text-xs text-neutral-500">Rata-rata Nilai</p>
          <p className="mt-2 text-3xl font-mono font-semibold text-[#07110b] dark:text-white tabular-nums">{avgScore}</p>
        </div>
        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-xl p-5">
          <p className="text-xs text-neutral-500">Ketuntasan KKM (≥75)</p>
          <p className="mt-2 text-3xl font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {passRate}%
          </p>
        </div>
        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-xl p-5">
          <p className="text-xs text-neutral-500">Skor Integritas</p>
          <p className="mt-2 text-3xl font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {avgIntegrity}%
          </p>
        </div>
        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-xl p-5">
          <p className="text-xs text-neutral-500">Ujian Dinilai</p>
          <p className="mt-2 text-3xl font-mono font-semibold text-[#07110b] dark:text-white tabular-nums">
            {submitted.length}
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl p-6">
          <h3 className="text-base font-display font-semibold mb-1">Rata-rata per Mata Pelajaran</h3>
          <p className="text-xs text-neutral-500 mb-5">Skala nilai 0–100 berdasarkan ujian yang sudah dinilai.</p>
          <div className="h-64 w-full">
            {subjectChart.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-neutral-400">
                Belum ada data nilai mata pelajaran.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={subjectChart} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,120,120,0.18)" />
                  <XAxis dataKey="subject" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#050a07',
                      border: '1px solid rgba(16,185,129,0.4)',
                      borderRadius: '10px',
                      color: '#fff',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="rataRata" name="Rata-rata" fill="#059669" radius={[6, 6, 0, 0]} maxBarSize={52} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl p-6">
          <h3 className="text-base font-display font-semibold mb-1">Distribusi Rentang Nilai</h3>
          <p className="text-xs text-neutral-500 mb-5">Jumlah peserta pada tiap rentang capaian kompetensi.</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={distributionChart} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,120,120,0.18)" />
                <XAxis dataKey="range" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#050a07',
                    border: '1px solid rgba(16,185,129,0.4)',
                    borderRadius: '10px',
                    color: '#fff',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Jumlah Siswa" radius={[6, 6, 0, 0]} maxBarSize={52}>
                  {distributionChart.map((entry) => (
                    <Cell key={entry.range} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Latest Gemini AI Executive Report */}
      <div className="bg-[#050a07] text-white border border-emerald-500/30 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <p className="text-xs font-mono text-emerald-400">Laporan Evaluasi AI · Administrator &amp; Guru</p>
            <h3 className="mt-1 text-xl font-display font-semibold">
              {latestAi ? latestAi.scopeLabel : 'Belum Ada Laporan AI Tersimpan'}
            </h3>
          </div>
          {latestAi && (
            <span className="text-xs font-mono text-neutral-400">{formatTimestamp(latestAi.createdAt)}</span>
          )}
        </div>

        {latestAi ? (
          <div className="grid md:grid-cols-2 gap-6 text-sm leading-relaxed">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-emerald-300">Ringkasan Eksekutif</p>
              <p className="text-neutral-200">{latestAi.summary}</p>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-emerald-300">Keunggulan Utama</p>
              <p className="text-neutral-200">{latestAi.strengths}</p>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-amber-300">Area Risiko &amp; Integritas</p>
              <p className="text-neutral-200">{latestAi.risks}</p>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-white">Rekomendasi Tindak Lanjut</p>
              <p className="text-neutral-200">{latestAi.recommendations}</p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-neutral-300">
            Klik tombol <strong>Jalankan Analisis AI</strong> di kanan atas untuk menghasilkan evaluasi otomatis
            ketuntasan KKM, deteksi anomali pelanggaran layar, serta rencana remedial kelas.
          </p>
        )}
      </div>
    </div>
  );
}
