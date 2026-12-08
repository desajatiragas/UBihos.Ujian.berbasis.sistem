import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Check,
  ImagePlus,
  Link2,
  RotateCcw,
  RotateCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, formatFriendlyFirestoreError, handleFirestoreError, OperationType } from '../lib/firebase';
import { isSafeSchoolLogoUrl, ZamradCube3D, ZamradMark } from './ZamradLogo3D';
import type { SchoolSettingRecord, UserProfile } from '../types/exam';

interface SchoolProfileViewProps {
  schoolSettings: SchoolSettingRecord;
  profile: UserProfile;
  isAdmin: boolean;
  onSaved: (next: SchoolSettingRecord) => void;
  onReplayIntro: () => void;
  onToast: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
}

const MAX_LOGO_DATA_LENGTH = 80000;

async function compressLogoFileToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('File gambar tidak dapat dibaca. Gunakan PNG, JPG, WEBP, atau SVG.'));
      el.src = objectUrl;
    });

    const attempts: Array<{ size: number; mime: string; quality?: number }> = [
      { size: 224, mime: 'image/webp', quality: 0.9 },
      { size: 224, mime: 'image/png' },
      { size: 180, mime: 'image/webp', quality: 0.82 },
      { size: 160, mime: 'image/png' },
      { size: 160, mime: 'image/jpeg', quality: 0.85 },
      { size: 128, mime: 'image/jpeg', quality: 0.78 },
    ];

    for (const cfg of attempts) {
      const canvas = document.createElement('canvas');
      canvas.width = cfg.size;
      canvas.height = cfg.size;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Browser tidak mendukung pemrosesan gambar kanvas.');

      if (cfg.mime === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, cfg.size, cfg.size);
      } else {
        ctx.clearRect(0, 0, cfg.size, cfg.size);
      }

      const pad = Math.round(cfg.size * 0.04);
      const maxDim = cfg.size - pad * 2;
      const ratio = Math.min(maxDim / Math.max(1, img.width), maxDim / Math.max(1, img.height));
      const drawW = Math.round(img.width * ratio);
      const drawH = Math.round(img.height * ratio);
      const dx = Math.round((cfg.size - drawW) / 2);
      const dy = Math.round((cfg.size - drawH) / 2);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, dx, dy, drawW, drawH);

      const dataUrl =
        cfg.quality !== undefined ? canvas.toDataURL(cfg.mime, cfg.quality) : canvas.toDataURL(cfg.mime);

      if (
        (dataUrl.startsWith('data:image/png;base64,') ||
          dataUrl.startsWith('data:image/jpeg;base64,') ||
          dataUrl.startsWith('data:image/webp;base64,')) &&
        dataUrl.length <= MAX_LOGO_DATA_LENGTH
      ) {
        return dataUrl;
      }
    }

    throw new Error('Ukuran logo terlalu besar setelah dikompres. Pilih file gambar yang lebih sederhana.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function SchoolProfileView({
  schoolSettings,
  profile,
  isAdmin,
  onSaved,
  onReplayIntro,
  onToast,
}: SchoolProfileViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [schoolName, setSchoolName] = useState(schoolSettings.schoolName || '');
  const [npsn, setNpsn] = useState(schoolSettings.npsn || '');
  const [schoolLevel, setSchoolLevel] = useState(schoolSettings.schoolLevel || 'SMA / MA');
  const [accreditation, setAccreditation] = useState(schoolSettings.accreditation || 'A (Unggul)');
  const [tagline, setTagline] = useState(schoolSettings.tagline || '');
  const [logoUrl, setLogoUrl] = useState(schoolSettings.logoUrl || '');
  const [urlInput, setUrlInput] = useState(
    schoolSettings.logoUrl && schoolSettings.logoUrl.startsWith('https://') ? schoolSettings.logoUrl : ''
  );
  const [logoMode, setLogoMode] = useState<'upload' | 'url'>('upload');
  const [dragging, setDragging] = useState(false);
  const [processingLogo, setProcessingLogo] = useState(false);

  const [academicYear, setAcademicYear] = useState(schoolSettings.academicYear || '2026/2027');
  const [semester, setSemester] = useState(schoolSettings.semester || 'Ganjil');
  const [headmasterName, setHeadmasterName] = useState(schoolSettings.headmasterName || '');
  const [headmasterNip, setHeadmasterNip] = useState(schoolSettings.headmasterNip || '');
  const [homeroomName, setHomeroomName] = useState(schoolSettings.homeroomName || '');

  const [city, setCity] = useState(schoolSettings.city || '');
  const [address, setAddress] = useState(schoolSettings.address || '');
  const [phone, setPhone] = useState(schoolSettings.phone || '');
  const [email, setEmail] = useState(schoolSettings.email || '');
  const [website, setWebsite] = useState(schoolSettings.website || '');

  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    setSchoolName(schoolSettings.schoolName || '');
    setNpsn(schoolSettings.npsn || '');
    setSchoolLevel(schoolSettings.schoolLevel || 'SMA / MA');
    setAccreditation(schoolSettings.accreditation || 'A (Unggul)');
    setTagline(schoolSettings.tagline || '');
    setLogoUrl(schoolSettings.logoUrl || '');
    setUrlInput(
      schoolSettings.logoUrl && schoolSettings.logoUrl.startsWith('https://') ? schoolSettings.logoUrl : ''
    );
    setAcademicYear(schoolSettings.academicYear || '2026/2027');
    setSemester(schoolSettings.semester || 'Ganjil');
    setHeadmasterName(schoolSettings.headmasterName || '');
    setHeadmasterNip(schoolSettings.headmasterNip || '');
    setHomeroomName(schoolSettings.homeroomName || '');
    setCity(schoolSettings.city || '');
    setAddress(schoolSettings.address || '');
    setPhone(schoolSettings.phone || '');
    setEmail(schoolSettings.email || '');
    setWebsite(schoolSettings.website || '');
  }, [schoolSettings]);

  const isDirty = useMemo(() => {
    return (
      schoolName.trim() !== (schoolSettings.schoolName || '').trim() ||
      npsn.trim() !== (schoolSettings.npsn || '').trim() ||
      schoolLevel.trim() !== (schoolSettings.schoolLevel || 'SMA / MA').trim() ||
      accreditation.trim() !== (schoolSettings.accreditation || 'A (Unggul)').trim() ||
      tagline.trim() !== (schoolSettings.tagline || '').trim() ||
      logoUrl.trim() !== (schoolSettings.logoUrl || '').trim() ||
      academicYear.trim() !== (schoolSettings.academicYear || '2026/2027').trim() ||
      semester.trim() !== (schoolSettings.semester || 'Ganjil').trim() ||
      headmasterName.trim() !== (schoolSettings.headmasterName || '').trim() ||
      headmasterNip.trim() !== (schoolSettings.headmasterNip || '').trim() ||
      homeroomName.trim() !== (schoolSettings.homeroomName || '').trim() ||
      city.trim() !== (schoolSettings.city || '').trim() ||
      address.trim() !== (schoolSettings.address || '').trim() ||
      phone.trim() !== (schoolSettings.phone || '').trim() ||
      email.trim() !== (schoolSettings.email || '').trim() ||
      website.trim() !== (schoolSettings.website || '').trim()
    );
  }, [
    academicYear,
    accreditation,
    address,
    city,
    email,
    headmasterName,
    headmasterNip,
    homeroomName,
    logoUrl,
    npsn,
    phone,
    schoolLevel,
    schoolName,
    schoolSettings,
    semester,
    tagline,
    website,
  ]);

  const logoSizeKb = useMemo(() => {
    if (!logoUrl.startsWith('data:image/')) return null;
    const base64Part = logoUrl.split(',')[1] || '';
    const bytes = Math.round((base64Part.length * 3) / 4);
    return Math.max(1, Math.round(bytes / 1024));
  }, [logoUrl]);

  const handleFileChosen = async (file: File | null | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast('Format file harus berupa gambar (PNG, JPG, WEBP, atau SVG).', 'warning');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      onToast('Ukuran file maksimal 10 MB sebelum dikompres.', 'warning');
      return;
    }
    setProcessingLogo(true);
    try {
      const compressed = await compressLogoFileToDataUrl(file);
      setLogoUrl(compressed);
      setUrlInput('');
      onToast('Logo sekolah berhasil dimuat. Klik "Simpan Perubahan" untuk menerapkan ke seluruh aplikasi.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal memproses file logo.', 'error');
    } finally {
      setProcessingLogo(false);
    }
  };

  const handleApplyLogoUrl = () => {
    const cleaned = urlInput.trim();
    if (!cleaned) {
      setLogoUrl('');
      return;
    }
    if (!cleaned.startsWith('https://') || cleaned.length > 2048) {
      onToast('Tautan logo harus diawali https:// dan maksimal 2048 karakter.', 'warning');
      return;
    }
    setLogoUrl(cleaned);
    onToast('Pratinjau tautan logo dimuat. Klik "Simpan Perubahan" untuk menyimpan.', 'success');
  };

  const handleResetChanges = () => {
    setSchoolName(schoolSettings.schoolName || '');
    setNpsn(schoolSettings.npsn || '');
    setSchoolLevel(schoolSettings.schoolLevel || 'SMA / MA');
    setAccreditation(schoolSettings.accreditation || 'A (Unggul)');
    setTagline(schoolSettings.tagline || '');
    setLogoUrl(schoolSettings.logoUrl || '');
    setUrlInput(
      schoolSettings.logoUrl && schoolSettings.logoUrl.startsWith('https://') ? schoolSettings.logoUrl : ''
    );
    setAcademicYear(schoolSettings.academicYear || '2026/2027');
    setSemester(schoolSettings.semester || 'Ganjil');
    setHeadmasterName(schoolSettings.headmasterName || '');
    setHeadmasterNip(schoolSettings.headmasterNip || '');
    setHomeroomName(schoolSettings.homeroomName || '');
    setCity(schoolSettings.city || '');
    setAddress(schoolSettings.address || '');
    setPhone(schoolSettings.phone || '');
    setEmail(schoolSettings.email || '');
    setWebsite(schoolSettings.website || '');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;

    const cleanName = schoolName.trim().slice(0, 120);
    if (cleanName.length < 2) {
      onToast('Nama sekolah wajib diisi minimal 2 karakter.', 'warning');
      return;
    }

    const cleanLogo = logoUrl.trim();
    if (cleanLogo && !isSafeSchoolLogoUrl(cleanLogo)) {
      onToast('Logo sekolah harus berupa gambar unggahan (PNG/JPG/WEBP) atau tautan https:// yang valid.', 'warning');
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        ownerId: schoolSettings.ownerId || profile.uid,
        schoolName: cleanName,
        npsn: npsn.trim().slice(0, 20),
        schoolLevel: schoolLevel.trim().slice(0, 32),
        accreditation: accreditation.trim().slice(0, 24),
        tagline: tagline.trim().slice(0, 140),
        logoUrl: cleanLogo,
        address: address.trim().slice(0, 240),
        city: city.trim().slice(0, 64),
        phone: phone.trim().slice(0, 32),
        email: email.trim().slice(0, 120),
        website: website.trim().slice(0, 160),
        academicYear: (academicYear.trim() || '2026/2027').slice(0, 24),
        semester: (semester.trim() || 'Ganjil').slice(0, 24),
        headmasterName: headmasterName.trim().slice(0, 100),
        headmasterNip: headmasterNip.trim().slice(0, 32),
        homeroomName: homeroomName.trim().slice(0, 100),
        introPhaseActive: Boolean(schoolSettings.introPhaseActive ?? true),
        ...(schoolSettings.introPhaseEndDate ? { introPhaseEndDate: schoolSettings.introPhaseEndDate } : {}),
        simulatedExtraStudents: Math.max(0, Math.min(5000, Math.round(Number(schoolSettings.simulatedExtraStudents || 0)))),
        updatedAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'schoolSettings', 'default'), payload, { merge: false });

      // Keep admin's own user profile schoolName synchronized
      if (profile.schoolName !== cleanName) {
        try {
          await updateDoc(doc(db, 'users', profile.uid), {
            schoolName: cleanName,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Non-blocking secondary sync
        }
      }

      const nextRecord: SchoolSettingRecord = {
        ownerId: String(payload.ownerId),
        schoolName: cleanName,
        npsn: String(payload.npsn),
        schoolLevel: String(payload.schoolLevel),
        accreditation: String(payload.accreditation),
        tagline: String(payload.tagline),
        logoUrl: cleanLogo,
        address: String(payload.address),
        city: String(payload.city),
        phone: String(payload.phone),
        email: String(payload.email),
        website: String(payload.website),
        academicYear: String(payload.academicYear),
        semester: String(payload.semester),
        headmasterName: String(payload.headmasterName),
        headmasterNip: String(payload.headmasterNip),
        homeroomName: String(payload.homeroomName),
        introPhaseActive: Boolean(payload.introPhaseActive),
        ...(schoolSettings.introPhaseEndDate ? { introPhaseEndDate: schoolSettings.introPhaseEndDate } : {}),
        simulatedExtraStudents: Number(payload.simulatedExtraStudents),
      };

      onSaved(nextRecord);
      setJustSaved(true);
      window.setTimeout(() => setJustSaved(false), 2600);
      onToast('Logo & profil sekolah berhasil disimpan dan langsung diterapkan di seluruh UBihos.', 'success');
    } catch (err) {
      onToast(formatFriendlyFirestoreError(err), 'error');
      handleFirestoreError(err, OperationType.WRITE, 'schoolSettings/default');
    } finally {
      setSaving(false);
    }
  };

  const previewName = schoolName.trim() || 'Nama Sekolah Anda';
  const previewLogo = isSafeSchoolLogoUrl(logoUrl) ? logoUrl : undefined;

  if (!isAdmin) {
    return (
      <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl p-8 text-center text-sm text-neutral-500">
        Menu Edit Profil &amp; Logo Sekolah hanya dapat diakses oleh akun Administrator.
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5" />
            <span>PENGATURAN IDENTITAS &amp; BRANDING ADMIN</span>
          </p>
          <h2 className="mt-1 text-2xl font-display font-semibold text-[#07110b] dark:text-white">
            Edit Profil &amp; Logo Sekolah
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Ubah logo resmi, nama, alamat, dan kop surat sekolah. Perubahan otomatis tersinkron ke sidebar, animasi
            logo 3D, halaman login HP, kartu ujian QR, dan leger rekap nilai A4.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isDirty && (
            <button
              type="button"
              onClick={handleResetChanges}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium border border-neutral-300 dark:border-white/20 text-neutral-700 dark:text-neutral-200 hover:border-neutral-500 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Batalkan</span>
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded-lg whitespace-nowrap cursor-pointer"
          >
            {justSaved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            <span>{saving ? 'Menyimpan...' : justSaved ? 'Tersimpan' : 'Simpan Perubahan'}</span>
          </button>
        </div>
      </div>

      {/* Main Grid: Logo Upload + Live Brand Previews */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left: Upload / Link Logo Studio */}
        <div className="lg:col-span-7 bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 dark:border-white/10 pb-4">
            <div>
              <h3 className="text-base font-display font-semibold text-[#07110b] dark:text-white">
                Logo Resmi Sekolah
              </h3>
              <p className="text-xs text-neutral-500 mt-0.5">
                Format PNG transparan, JPG, WEBP, atau SVG — otomatis dioptimalkan ke 224×224 px.
              </p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 dark:bg-[#050a07] rounded-lg">
              <button
                type="button"
                onClick={() => setLogoMode('upload')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  logoMode === 'upload'
                    ? 'bg-white dark:bg-[#17281e] text-[#07110b] dark:text-white shadow-xs'
                    : 'text-neutral-500'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Unggah File</span>
              </button>
              <button
                type="button"
                onClick={() => setLogoMode('url')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  logoMode === 'url'
                    ? 'bg-white dark:bg-[#17281e] text-[#07110b] dark:text-white shadow-xs'
                    : 'text-neutral-500'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Tautan URL</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-5">
            {/* Current Logo Tile */}
            <div className="w-28 h-28 rounded-2xl border border-neutral-200 dark:border-white/15 bg-[#050a07] flex items-center justify-center shrink-0 p-3">
              <ZamradMark size={76} logoUrl={previewLogo} schoolName={previewName} />
            </div>

            {/* Upload or URL input area */}
            <div className="flex-1 w-full space-y-3">
              {logoMode === 'upload' ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    const file = e.dataTransfer.files?.[0];
                    void handleFileChosen(file);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-5 text-center transition-colors cursor-pointer ${
                    dragging
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30'
                      : 'border-neutral-300 dark:border-white/15 hover:border-emerald-500 bg-neutral-50 dark:bg-[#050a07]'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      void handleFileChosen(f);
                      e.target.value = '';
                    }}
                  />
                  <ImagePlus className="w-6 h-6 text-emerald-600 dark:text-emerald-400 mx-auto" />
                  <p className="mt-2 text-xs font-semibold text-[#07110b] dark:text-white">
                    {processingLogo ? 'Mengoptimalkan gambar...' : 'Klik atau tarik file logo sekolah ke sini'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-neutral-500">
                    Disarankan rasio 1:1 (persegi) dengan latar transparan (.png / .svg)
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <label htmlFor="school-logo-url" className="block text-xs font-medium text-neutral-600 dark:text-neutral-300">
                    Tautan Gambar Logo (HTTPS)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="school-logo-url"
                      type="url"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder="https://sekolah.sch.id/logo.png"
                      className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={handleApplyLogoUrl}
                      className="px-3.5 py-2 text-xs font-semibold bg-[#050a07] dark:bg-emerald-600 text-white rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      Terapkan
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500">
                <span>
                  {previewLogo
                    ? logoSizeKb
                      ? `Logo aktif tersimpan (${logoSizeKb} KB — terkompresi)`
                      : 'Logo aktif dari tautan HTTPS'
                    : 'Saat ini menggunakan monogram default UBihos.'}
                </span>
                {logoUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setLogoUrl('');
                      setUrlInput('');
                      onToast('Logo dikembalikan ke default UBihos. Klik Simpan Perubahan.', 'warning');
                    }}
                    className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 hover:underline font-medium cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Hapus Logo</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Mini Official Letterhead / Exam Card Preview */}
          <div className="pt-4 border-t border-neutral-100 dark:border-white/10 space-y-2.5">
            <p className="text-[11px] font-mono text-neutral-500">PRATINJAU KOP KARTU UJIAN &amp; REKAP NILAI</p>
            <div className="rounded-xl overflow-hidden border border-neutral-200 dark:border-white/15">
              <div className="bg-[#050a07] text-white px-4 py-3 flex items-center justify-between gap-3 border-b-2 border-emerald-500">
                <div className="flex items-center gap-3 min-w-0">
                  <ZamradMark size={34} logoUrl={previewLogo} schoolName={previewName} />
                  <div className="min-w-0">
                    <p className="text-[10px] font-mono text-emerald-300 truncate">
                      UBihos · KARTU PESERTA UJIAN {npsn ? `· NPSN ${npsn}` : ''}
                    </p>
                    <p className="text-sm font-display font-semibold truncate">{previewName}</p>
                    {address.trim() && (
                      <p className="text-[10px] text-neutral-400 truncate">
                        {address.trim()}
                        {city.trim() ? `, ${city.trim()}` : ''}
                      </p>
                    )}
                  </div>
                </div>
                <div className="text-right shrink-0 text-[10px] font-mono">
                  <p className="text-neutral-300">TA {academicYear || '2026/2027'}</p>
                  <p className="text-emerald-400">Sem. {semester || 'Ganjil'}</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Live 3D Logo Cube Preview */}
        <div className="lg:col-span-5 bg-[#050a07] text-white border border-emerald-500/30 rounded-2xl p-6 flex flex-col items-center text-center space-y-4">
          <div className="w-full flex items-center justify-between text-xs">
            <span className="font-mono text-emerald-400 text-[11px]">PRATINJAU LOGO 3D</span>
            <button
              type="button"
              onClick={onReplayIntro}
              className="inline-flex items-center gap-1.5 text-[11px] text-neutral-300 hover:text-emerald-300 cursor-pointer"
            >
              <RotateCw className="w-3 h-3" />
              <span>Putar Intro</span>
            </button>
          </div>

          <div className="py-1">
            <ZamradCube3D sizePx={76} mode="orbit" logoUrl={previewLogo} schoolName={previewName} />
          </div>

          <div className="space-y-1 max-w-xs">
            <p className="text-lg font-display font-semibold tracking-[0.14em]">UBihos</p>
            <p className="text-xs text-emerald-300 font-medium truncate">{previewName}</p>
            {tagline.trim() && <p className="text-[11px] text-neutral-400 line-clamp-2">{tagline.trim()}</p>}
          </div>

          <div className="w-full pt-3 border-t border-white/10 flex items-center justify-between text-[11px] text-neutral-400 font-mono">
            <span>{schoolLevel || 'Sekolah'}</span>
            <span>Akreditasi {accreditation || '—'}</span>
          </div>
        </div>
      </div>

      {/* Form Sections */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/* Identitas Sekolah */}
        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-display font-semibold text-[#07110b] dark:text-white border-b border-neutral-100 dark:border-white/10 pb-3">
            1. Identitas Sekolah
          </h3>

          <div className="space-y-3.5 text-xs">
            <div>
              <label htmlFor="sp-name" className="block mb-1 font-medium text-neutral-700 dark:text-neutral-300">
                Nama Resmi Sekolah <span className="text-red-500">*</span>
              </label>
              <input
                id="sp-name"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                placeholder="Contoh: SMA Negeri 1 Harapan Bangsa"
                className="w-full px-3.5 py-2.5 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
              />
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="sp-npsn" className="block mb-1 font-medium text-neutral-700 dark:text-neutral-300">
                  NPSN
                </label>
                <input
                  id="sp-npsn"
                  type="text"
                  maxLength={20}
                  value={npsn}
                  onChange={(e) => setNpsn(e.target.value)}
                  placeholder="20219842"
                  className="w-full px-3 py-2 text-sm font-mono bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="sp-level" className="block mb-1 font-medium text-neutral-700 dark:text-neutral-300">
                  Jenjang
                </label>
                <select
                  id="sp-level"
                  value={schoolLevel}
                  onChange={(e) => setSchoolLevel(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg cursor-pointer"
                >
                  <option value="SD / MI">SD / MI</option>
                  <option value="SMP / MTs">SMP / MTs</option>
                  <option value="SMA / MA">SMA / MA</option>
                  <option value="SMK">SMK</option>
                  <option value="Pesantren">Pesantren</option>
                  <option value="Lembaga / Kampus">Lembaga / Kampus</option>
                </select>
              </div>
              <div>
                <label htmlFor="sp-acc" className="block mb-1 font-medium text-neutral-700 dark:text-neutral-300">
                  Akreditasi
                </label>
                <select
                  id="sp-acc"
                  value={accreditation}
                  onChange={(e) => setAccreditation(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg cursor-pointer"
                >
                  <option value="A (Unggul)">A (Unggul)</option>
                  <option value="B (Baik Sekali)">B (Baik Sekali)</option>
                  <option value="C (Baik)">C (Baik)</option>
                  <option value="Proses Akreditasi">Proses</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="sp-tagline" className="block mb-1 font-medium text-neutral-700 dark:text-neutral-300">
                Moto / Tagline Sekolah
              </label>
              <input
                id="sp-tagline"
                type="text"
                maxLength={140}
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="Contoh: Berprestasi, Berintegritas, dan Berakhlak Mulia"
                className="w-full px-3.5 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label htmlFor="sp-year" className="block mb-1 font-medium text-neutral-700 dark:text-neutral-300">
                  Tahun Ajaran Aktif <span className="text-red-500">*</span>
                </label>
                <input
                  id="sp-year"
                  type="text"
                  required
                  maxLength={24}
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  placeholder="2026/2027"
                  className="w-full px-3 py-2 text-sm font-mono bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="sp-sem" className="block mb-1 font-medium text-neutral-700 dark:text-neutral-300">
                  Semester <span className="text-red-500">*</span>
                </label>
                <select
                  id="sp-sem"
                  value={semester}
                  onChange={(e) => setSemester(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg cursor-pointer"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Pimpinan & Kontak Resmi */}
        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-display font-semibold text-[#07110b] dark:text-white border-b border-neutral-100 dark:border-white/10 pb-3">
            2. Pimpinan, Alamat &amp; Kontak Kop Surat
          </h3>

          <div className="space-y-3.5 text-xs">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="sp-hm" className="block mb-1 font-medium text-neutral-700 dark:text-neutral-300">
                  Nama Kepala Sekolah
                </label>
                <input
                  id="sp-hm"
                  type="text"
                  maxLength={100}
                  value={headmasterName}
                  onChange={(e) => setHeadmasterName(e.target.value)}
                  placeholder="Dr. H. Rahmat Hidayat, M.Pd."
                  className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="sp-nip" className="block mb-1 font-medium text-neutral-700 dark:text-neutral-300">
                  NIP Kepala Sekolah
                </label>
                <input
                  id="sp-nip"
                  type="text"
                  maxLength={32}
                  value={headmasterNip}
                  onChange={(e) => setHeadmasterNip(e.target.value)}
                  placeholder="19720418 199802 1 003"
                  className="w-full px-3 py-2 text-sm font-mono bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="sp-hr" className="block mb-1 font-medium text-neutral-700 dark:text-neutral-300">
                  Wali Kelas / Panitia Default
                </label>
                <input
                  id="sp-hr"
                  type="text"
                  maxLength={100}
                  value={homeroomName}
                  onChange={(e) => setHomeroomName(e.target.value)}
                  placeholder="Siti Aminah, S.Pd."
                  className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="sp-city" className="block mb-1 font-medium text-neutral-700 dark:text-neutral-300">
                  Kota / Kabupaten
                </label>
                <input
                  id="sp-city"
                  type="text"
                  maxLength={64}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Bandung"
                  className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label htmlFor="sp-addr" className="block mb-1 font-medium text-neutral-700 dark:text-neutral-300">
                Alamat Lengkap Sekolah
              </label>
              <textarea
                id="sp-addr"
                rows={2}
                maxLength={240}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Jl. Pendidikan No. 12, Kecamatan..."
                className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg resize-none"
              />
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="sp-phone" className="block mb-1 font-medium text-neutral-700 dark:text-neutral-300">
                  Telepon
                </label>
                <input
                  id="sp-phone"
                  type="text"
                  maxLength={32}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(022) 420-xxxx"
                  className="w-full px-3 py-2 text-sm font-mono bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="sp-email" className="block mb-1 font-medium text-neutral-700 dark:text-neutral-300">
                  Email Resmi
                </label>
                <input
                  id="sp-email"
                  type="email"
                  maxLength={120}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="info@sekolah.sch.id"
                  className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="sp-web" className="block mb-1 font-medium text-neutral-700 dark:text-neutral-300">
                  Website
                </label>
                <input
                  id="sp-web"
                  type="text"
                  maxLength={160}
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="sekolah.sch.id"
                  className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Save Action Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl px-6 py-4">
        <p className="text-xs text-neutral-500">
          {isDirty
            ? 'Ada perubahan yang belum disimpan. Klik Simpan Perubahan agar langsung tampil di semua perangkat.'
            : 'Semua data profil dan logo sekolah sudah tersinkron dengan Firestore.'}
        </p>
        <div className="flex items-center gap-2.5 shrink-0">
          {isDirty && (
            <button
              type="button"
              onClick={handleResetChanges}
              disabled={saving}
              className="px-4 py-2 text-xs font-medium border border-neutral-300 dark:border-white/20 rounded-lg cursor-pointer"
            >
              Reset
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded-lg cursor-pointer"
          >
            {justSaved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            <span>{saving ? 'Menyimpan...' : 'Simpan Profil & Logo'}</span>
          </button>
        </div>
      </div>
    </form>
  );
}
