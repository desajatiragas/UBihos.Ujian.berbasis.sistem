import { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Download, Plus, Printer, Trash2, X } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { downloadCsv, sanitizeId } from '../lib/exportUtils';
import { ASSETS } from '../types/exam';
import { ZamradMark } from './ZamradLogo3D';
import type { AttemptRecord, SchoolSettingRecord, StudentRecord, UserProfile } from '../types/exam';

interface CardsAndRecapProps {
  mode: 'cards' | 'recap';
  students: StudentRecord[];
  attempts: AttemptRecord[];
  schoolSettings: SchoolSettingRecord;
  profile: UserProfile;
  canManage: boolean;
  onToast: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
}

export function ExamCardsAndRecapView({
  mode,
  students,
  attempts,
  schoolSettings,
  profile,
  canManage,
  onToast,
}: CardsAndRecapProps) {
  const [classFilter, setClassFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);

  // Add Student Form
  const [fullName, setFullName] = useState('');
  const [nisn, setNisn] = useState('');
  const [className, setClassName] = useState('XII IPA 1');
  const [room, setRoom] = useState('Ruang 01');
  const [seatNumber, setSeatNumber] = useState('A-04');
  const [gender, setGender] = useState<'L' | 'P'>('L');
  const [parentName, setParentName] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [saving, setSaving] = useState(false);

  const classList = useMemo(() => {
    const s = new Set<string>();
    students.forEach((st) => s.add(st.className));
    return ['all', ...Array.from(s).sort()];
  }, [students]);

  const filteredStudents = useMemo(
    () =>
      students.filter((st) => {
        const okClass = classFilter === 'all' || st.className === classFilter;
        const q = search.trim().toLowerCase();
        const okSearch =
          !q ||
          st.fullName.toLowerCase().includes(q) ||
          st.nisn.toLowerCase().includes(q) ||
          st.examNumber.toLowerCase().includes(q);
        return okClass && okSearch;
      }),
    [classFilter, search, students]
  );

  // Unique subjects from attempts
  const subjects = useMemo(() => {
    const s = new Set<string>();
    attempts.forEach((a) => s.add(a.subject));
    return Array.from(s).sort();
  }, [attempts]);

  // Automatic Recap Matrix per student
  const recapRows = useMemo(() => {
    const rows = filteredStudents.map((st) => {
      const stuAttempts = attempts.filter(
        (a) =>
          (a.studentId === st.id || a.nisn === st.nisn || a.studentName.toLowerCase() === st.fullName.toLowerCase()) &&
          a.status === 'submitted'
      );
      const subjectScores: Record<string, number | null> = {};
      for (const subj of subjects) {
        const matched = stuAttempts.filter((a) => a.subject === subj);
        subjectScores[subj] =
          matched.length > 0 ? Math.round(matched.reduce((acc, m) => acc + m.score, 0) / matched.length) : null;
      }
      const scoredVals = Object.values(subjectScores).filter((v): v is number => v !== null);
      const avg = scoredVals.length > 0 ? Math.round((scoredVals.reduce((a, b) => a + b, 0) / scoredVals.length) * 10) / 10 : 0;
      const totalViol = attempts
        .filter((a) => a.studentId === st.id || a.nisn === st.nisn)
        .reduce((acc, a) => acc + a.violationCount, 0);
      const integrity = Math.max(0, 100 - totalViol * 15);
      return {
        student: st,
        subjectScores,
        examsCount: stuAttempts.length,
        avg,
        totalViol,
        integrity,
        predicate: scoredVals.length === 0 ? 'Belum Ada' : avg >= 90 ? 'Sangat Baik (A)' : avg >= 75 ? 'Tuntas (B)' : 'Remedial (C)',
      };
    });

    // Sort by average descending for homeroom ranking
    return rows.sort((a, b) => b.avg - a.avg);
  }, [attempts, filteredStudents, subjects]);

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cleanNisn = nisn.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
      const id = sanitizeId(`stu_${cleanNisn}_${Date.now().toString().slice(-4)}`);
      const seq = String(students.length + 1).padStart(4, '0');
      const token = `${fullName.trim().slice(0, 2).toUpperCase().replace(/[^A-Z]/g, 'Z')}${Math.floor(1000 + Math.random() * 9000)}`;

      await setDoc(doc(db, 'students', id), {
        ownerId: profile.uid,
        nisn: cleanNisn,
        examNumber: `UBH-${new Date().getFullYear()}-${seq}`,
        fullName: fullName.trim().slice(0, 100),
        className: className.trim().slice(0, 24),
        room: room.trim().slice(0, 24),
        seatNumber: seatNumber.trim().slice(0, 12),
        gender,
        parentName: parentName.trim().slice(0, 100),
        parentPhone: parentPhone.trim().slice(0, 24),
        status: 'active',
        tokenCode: token,
        avatarKey: gender === 'P' ? 'female' : 'male',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      onToast(`Siswa ${fullName} ditambahkan dan kartu ujian siap dicetak.`, 'success');
      setShowAddModal(false);
      setFullName('');
      setNisn('');
      setParentName('');
      setParentPhone('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'students');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStudent = async (st: StudentRecord) => {
    try {
      await deleteDoc(doc(db, 'students', st.id));
      onToast(`Data ${st.fullName} dihapus.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `students/${st.id}`);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Peringkat',
      'NISN',
      'No Peserta',
      'Nama Lengkap',
      'Kelas',
      ...subjects,
      'Rata-rata',
      'Pelanggaran',
      'Integritas (%)',
      'Status KKM',
    ];
    const rows = recapRows.map((r, idx) => [
      idx + 1,
      r.student.nisn,
      r.student.examNumber,
      r.student.fullName,
      r.student.className,
      ...subjects.map((s) => (r.subjectScores[s] !== null ? r.subjectScores[s]! : '-')),
      r.avg,
      r.totalViol,
      r.integrity,
      r.predicate,
    ]);
    downloadCsv(`rekap-nilai-${classFilter === 'all' ? 'semua-kelas' : classFilter}.csv`, headers, rows);
    onToast('Rekap nilai CSV (siap Excel) berhasil diunduh.', 'success');
  };

  const getAvatarSrc = (st: StudentRecord) => {
    if (st.avatarKey === 'male') return ASSETS.avatarMale;
    if (st.avatarKey === 'female') return ASSETS.avatarFemale;
    return null;
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar (hidden when printing) */}
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-display font-semibold text-[#07110b] dark:text-white">
            {mode === 'cards' ? 'Cetak Kartu Ujian Peserta' : 'Rekap Nilai Otomatis Wali Kelas'}
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            {mode === 'cards'
              ? 'Kartu ujian resmi berkode QR verifikasi untuk dicetak A4 oleh wali kelas atau operator.'
              : 'Leger nilai otomatis lintas mata pelajaran lengkap dengan peringkat, integritas, dan ekspor CSV.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {mode === 'cards' && canManage && (
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-neutral-300 dark:border-white/20 rounded-lg hover:border-emerald-500 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Siswa</span>
            </button>
          )}
          {mode === 'recap' && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-neutral-300 dark:border-white/20 rounded-lg hover:border-emerald-500 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh CSV / Excel</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{mode === 'cards' ? 'Cetak Semua Kartu (A4)' : 'Cetak Leger Nilai'}</span>
          </button>
        </div>
      </div>

      {/* Filters (hidden on print) */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <select
            aria-label="Filter kelas"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/15 rounded-lg cursor-pointer"
          >
            {classList.map((c) => (
              <option key={c} value={c}>
                {c === 'all' ? 'Semua Kelas' : c}
              </option>
            ))}
          </select>
          <span className="text-xs text-neutral-500 font-mono tabular-nums">
            {filteredStudents.length} peserta
          </span>
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama, NISN, atau no. peserta..."
          className="px-3.5 py-2 text-sm bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-lg w-full sm:w-72"
        />
      </div>

      {/* MODE 1: PRINTABLE EXAM CARDS */}
      {mode === 'cards' && (
        <>
          {filteredStudents.length === 0 ? (
            <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl p-12 text-center text-sm text-neutral-500">
              Belum ada data peserta ujian. Tambahkan siswa terlebih dahulu untuk mencetak kartu.
            </div>
          ) : (
            <div className="print-cards-grid grid md:grid-cols-2 gap-6">
              {filteredStudents.map((st) => {
                const avatar = getAvatarSrc(st);
                const qrPayload = JSON.stringify({
                  no: st.examNumber,
                  nisn: st.nisn,
                  kls: st.className,
                  tok: st.tokenCode,
                });
                return (
                  <div
                    key={st.id}
                    className="print-break-avoid bg-white text-[#07110b] border border-neutral-300 rounded-xl overflow-hidden"
                  >
                    {/* Card Header — Obsidian & Emerald */}
                    <div className="bg-[#050a07] text-white px-5 py-3.5 flex items-center justify-between gap-3 border-b-2 border-emerald-500">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ZamradMark
                          size={30}
                          logoUrl={schoolSettings.logoUrl}
                          schoolName={schoolSettings.schoolName}
                          className="shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-[10px] font-mono text-emerald-300 truncate">
                            UBihos · KARTU PESERTA UJIAN
                          </p>
                          <p className="text-xs font-display font-semibold truncate">
                            {schoolSettings.schoolName}
                          </p>
                          {schoolSettings.address && (
                            <p className="text-[9px] text-neutral-400 truncate">
                              {schoolSettings.address}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-[10px] font-mono text-neutral-300">
                          TA {schoolSettings.academicYear}
                        </p>
                        <p className="text-[10px] text-emerald-400">Semester {schoolSettings.semester}</p>
                      </div>
                    </div>

                    {/* Card Body */}
                    <div className="p-5 flex items-start gap-4">
                      <div className="w-20 h-24 rounded-lg overflow-hidden border border-neutral-200 bg-neutral-100 shrink-0 flex items-center justify-center">
                        {avatar ? (
                          <img
                            src={avatar}
                            alt={`Foto ${st.fullName}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="font-display font-semibold text-xl text-emerald-800">
                            {st.fullName
                              .split(' ')
                              .slice(0, 2)
                              .map((w) => w[0])
                              .join('')}
                          </span>
                        )}
                      </div>

                      <div className="flex-1 min-w-0 text-xs space-y-1">
                        <p className="text-sm font-display font-semibold text-[#050a07] truncate">
                          {st.fullName}
                        </p>
                        <div className="grid grid-cols-12 gap-y-0.5 text-[11px]">
                          <span className="col-span-5 text-neutral-500">No. Peserta</span>
                          <span className="col-span-7 font-mono font-semibold text-[#050a07] tabular-nums">
                            {st.examNumber}
                          </span>
                          <span className="col-span-5 text-neutral-500">NISN</span>
                          <span className="col-span-7 font-mono tabular-nums">{st.nisn}</span>
                          <span className="col-span-5 text-neutral-500">Kelas / Ruang</span>
                          <span className="col-span-7">
                            {st.className} · {st.room} ({st.seatNumber})
                          </span>
                          <span className="col-span-5 text-neutral-500">PIN Akses</span>
                          <span className="col-span-7 font-mono font-semibold text-emerald-700">
                            {st.tokenCode}
                          </span>
                        </div>
                      </div>

                      <div className="shrink-0 p-1.5 border border-neutral-200 rounded-md bg-white">
                        <QRCodeSVG value={qrPayload} size={68} level="M" fgColor="#050a07" />
                      </div>
                    </div>

                    {/* Card Footer Signature */}
                    <div className="px-5 py-2.5 bg-neutral-50 border-t border-neutral-200 flex items-center justify-between text-[10px] text-neutral-600">
                      <span>
                        {schoolSettings.city || 'Indonesia'} · Wali Kelas: {schoolSettings.homeroomName || '-'}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-emerald-700">Verifikasi Wajah Aktif</span>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteStudent(st)}
                            className="no-print text-neutral-400 hover:text-red-600 cursor-pointer"
                            title="Hapus siswa"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* MODE 2: AUTOMATIC GRADE RECAP LEDGER */}
      {mode === 'recap' && (
        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl overflow-hidden">
          {/* Official School Letterhead (Visible on print & top of ledger) */}
          <div className="px-6 py-5 border-b border-neutral-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <ZamradMark
                size={44}
                logoUrl={schoolSettings.logoUrl}
                schoolName={schoolSettings.schoolName}
                className="shrink-0"
              />
              <div className="min-w-0">
                <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
                  LEGER REKAP NILAI OTOMATIS · NPSN {schoolSettings.npsn || '-'}
                  {schoolSettings.accreditation ? ` · Akreditasi ${schoolSettings.accreditation}` : ''}
                </p>
                <h3 className="text-lg font-display font-semibold text-[#07110b] dark:text-white truncate">
                  {schoolSettings.schoolName}
                </h3>
                {(schoolSettings.address || schoolSettings.phone || schoolSettings.email) && (
                  <p className="text-[11px] text-neutral-500 truncate">
                    {[schoolSettings.address, schoolSettings.city, schoolSettings.phone, schoolSettings.email]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
                <p className="text-xs text-neutral-500 mt-0.5">
                  Tahun Ajaran {schoolSettings.academicYear} · Semester {schoolSettings.semester} · Kelas:{' '}
                  {classFilter === 'all' ? 'Semua Kelas' : classFilter}
                </p>
              </div>
            </div>
            <div className="text-right text-xs text-neutral-500">
              <p>Wali Kelas: {schoolSettings.homeroomName || profile.displayName}</p>
              <p className="font-mono">Dicetak: {new Date().toLocaleDateString('id-ID')}</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-white/10 text-xs text-neutral-500 dark:text-neutral-400 bg-neutral-50 dark:bg-white/[0.02]">
                  <th className="py-3 px-4 font-medium text-center w-12">Rank</th>
                  <th className="py-3 px-4 font-medium">NISN</th>
                  <th className="py-3 px-4 font-medium">Nama Peserta</th>
                  <th className="py-3 px-3 font-medium">Kelas</th>
                  {subjects.map((subj) => (
                    <th key={subj} className="py-3 px-3 font-medium text-right">
                      {subj}
                    </th>
                  ))}
                  <th className="py-3 px-4 font-medium text-right">Rata-rata</th>
                  <th className="py-3 px-4 font-medium text-right">Integritas</th>
                  <th className="py-3 px-4 font-medium">Predikat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-white/10">
                {recapRows.length === 0 ? (
                  <tr>
                    <td colSpan={7 + subjects.length} className="py-10 text-center text-sm text-neutral-500">
                      Belum ada data rekap nilai.
                    </td>
                  </tr>
                ) : (
                  recapRows.map((row, idx) => (
                    <tr key={row.student.id} className="hover:bg-neutral-50/70 dark:hover:bg-white/[0.02]">
                      <td className="py-3 px-4 text-center font-mono font-semibold tabular-nums">{idx + 1}</td>
                      <td className="py-3 px-4 font-mono text-xs text-neutral-500 tabular-nums">
                        {row.student.nisn}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#07110b] dark:text-white">
                        {row.student.fullName}
                      </td>
                      <td className="py-3 px-3 text-xs text-neutral-600 dark:text-neutral-400">
                        {row.student.className}
                      </td>
                      {subjects.map((subj) => {
                        const val = row.subjectScores[subj];
                        return (
                          <td
                            key={subj}
                            className={`py-3 px-3 text-right font-mono tabular-nums text-xs ${
                              val === null
                                ? 'text-neutral-400'
                                : val >= 75
                                ? 'text-[#07110b] dark:text-neutral-100'
                                : 'text-red-600 dark:text-red-400 font-semibold'
                            }`}
                          >
                            {val === null ? '—' : val}
                          </td>
                        );
                      })}
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                        {row.examsCount > 0 ? row.avg.toFixed(1) : '—'}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums text-xs ${
                          row.integrity >= 85
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {row.integrity}%
                      </td>
                      <td
                        className={`py-3 px-4 text-xs font-medium ${
                          row.predicate.includes('Remedial')
                            ? 'text-red-600 dark:text-red-400'
                            : row.predicate.includes('Belum')
                            ? 'text-neutral-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {row.predicate}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Print Signature Footer */}
          <div className="px-8 py-8 border-t border-neutral-200 dark:border-white/10 grid grid-cols-2 gap-8 text-xs text-neutral-600 dark:text-neutral-400">
            <div>
              <p>Mengetahui,</p>
              <p>Kepala Sekolah</p>
              <div className="h-14" />
              <p className="font-semibold text-[#07110b] dark:text-white underline underline-offset-4">
                {schoolSettings.headmasterName || 'Kepala Sekolah'}
              </p>
              <p className="font-mono text-[11px]">NIP. {schoolSettings.headmasterNip || '-'}</p>
            </div>
            <div className="text-right">
              <p>
                {schoolSettings.city || 'Indonesia'}, {new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
              </p>
              <p>Wali Kelas</p>
              <div className="h-14" />
              <p className="font-semibold text-[#07110b] dark:text-white underline underline-offset-4">
                {schoolSettings.homeroomName || profile.displayName}
              </p>
              <p className="font-mono text-[11px]">Terverifikasi Sistem UBihos</p>
            </div>
          </div>
        </div>
      )}

      {/* Add Student Modal */}
      {showAddModal && (
        <div className="no-print fixed inset-0 z-40 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleAddStudent}
            className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/15 rounded-2xl max-w-lg w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-white/10 pb-3">
              <h3 className="text-lg font-display font-semibold">Tambah Peserta Ujian</h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="cursor-pointer text-neutral-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block mb-1 font-medium">Nama Lengkap Siswa</label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">NISN</label>
                <input
                  type="text"
                  required
                  minLength={4}
                  maxLength={20}
                  value={nisn}
                  onChange={(e) => setNisn(e.target.value)}
                  placeholder="0084512999"
                  className="w-full px-3 py-2 font-mono bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">Jenis Kelamin</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as 'L' | 'P')}
                  className="w-full px-3 py-2 bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg text-sm"
                >
                  <option value="L">Laki-laki</option>
                  <option value="P">Perempuan</option>
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium">Kelas</label>
                <input
                  type="text"
                  required
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  className="w-full px-3 py-2 bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">Ruang / Kursi</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={room}
                    onChange={(e) => setRoom(e.target.value)}
                    className="w-1/2 px-2.5 py-2 bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    required
                    value={seatNumber}
                    onChange={(e) => setSeatNumber(e.target.value)}
                    className="w-1/2 px-2.5 py-2 bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block mb-1 font-medium">Nama Orang Tua / Wali</label>
                <input
                  type="text"
                  value={parentName}
                  onChange={(e) => setParentName(e.target.value)}
                  className="w-full px-3 py-2 bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">Telepon Orang Tua</label>
                <input
                  type="text"
                  value={parentPhone}
                  onChange={(e) => setParentPhone(e.target.value)}
                  placeholder="0812-xxxx-xxxx"
                  className="w-full px-3 py-2 bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg text-sm"
                />
              </div>
            </div>
            <div className="pt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 text-xs border border-neutral-200 dark:border-white/15 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer"
              >
                {saving ? 'Menyimpan...' : 'Simpan Siswa'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
