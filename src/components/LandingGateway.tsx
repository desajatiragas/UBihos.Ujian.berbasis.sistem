import { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Camera, Check, Lock, RotateCw, ShieldCheck, Smartphone, WifiOff } from 'lucide-react';
import { ASSETS } from '../types/exam';
import { ZamradCube3D, ZamradMark } from './ZamradLogo3D';
import { PWAInstallButton } from './PWAInstallButton';

interface LandingGatewayProps {
  onSignInGoogle: () => Promise<void>;
  authLoading: boolean;
  authError: string | null;
  onReplayIntro: () => void;
  schoolLogoUrl?: string;
  schoolName?: string;
  studentKioskMode?: boolean;
  proctorKioskMode?: boolean;
  onToggleStudentKiosk?: (enabled: boolean) => void;
  onExitProctorKiosk?: () => void;
}

export function LandingGateway({
  onSignInGoogle,
  authLoading,
  authError,
  onReplayIntro,
  schoolLogoUrl,
  schoolName,
  studentKioskMode = false,
  proctorKioskMode = false,
  onToggleStudentKiosk,
  onExitProctorKiosk,
}: LandingGatewayProps) {
  const [heroLoaded, setHeroLoaded] = useState(true);
  const [prismLoaded, setPrismLoaded] = useState(true);

  if (studentKioskMode || proctorKioskMode) {
    const isProctorEntry = proctorKioskMode;
    return (
      <div className="min-h-screen bg-[#050a07] text-white flex flex-col justify-between px-5 py-8">
        <div className="max-w-md w-full mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-base font-display font-semibold tracking-[0.12em]">
            <ZamradMark size={24} logoUrl={schoolLogoUrl} schoolName={schoolName} />
            <span>UBihos</span>
          </div>
          <button
            type="button"
            onClick={() => {
              if (isProctorEntry) onExitProctorKiosk?.();
              else onToggleStudentKiosk?.(false);
            }}
            className="text-xs text-neutral-400 hover:text-white underline cursor-pointer"
          >
            Portal Lengkap
          </button>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-md w-full mx-auto my-8 bg-[#0b150f] border border-emerald-500/30 rounded-2xl p-6 sm:p-8 space-y-6 shadow-2xl"
        >
          <div className="flex flex-col items-center text-center space-y-4">
            <ZamradCube3D sizePx={68} mode="orbit" logoUrl={schoolLogoUrl} schoolName={schoolName} />
            <div>
              <p className="text-xs font-mono text-emerald-400">
                {isProctorEntry ? 'MODE PENGAWAS HP · LIVE' : 'APLIKASI UJIAN HP SISWA'}
              </p>
              <h1 className="mt-1.5 text-2xl font-display font-semibold text-white">
                {isProctorEntry ? 'Masuk Panel Pengawas' : 'Selamat datang di UBihos'}
              </h1>
              {schoolName && <p className="mt-1 text-xs font-medium text-emerald-300/90">{schoolName}</p>}
              <p className="mt-2 text-sm text-neutral-300 leading-relaxed">
                {isProctorEntry
                  ? 'Masuk dengan akun Google guru atau pengawas yang telah didaftarkan admin untuk memantau token aktif dan peserta secara real-time di HP.'
                  : 'Gunakan akun Google Anda untuk membuka paket soal terenkripsi dan memasukkan token dari pengawas.'}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => void onSignInGoogle()}
              disabled={authLoading}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2.5 px-5 py-3.5 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded-xl transition-colors cursor-pointer"
            >
              <span>{authLoading ? 'Menghubungkan Google...' : 'Masuk dengan Akun Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="flex justify-center">
              <PWAInstallButton variant="sidebar" label="Pasang Ikon ke Layar Utama HP" alwaysShowGuide />
            </div>
          </div>

          {authError && (
            <p className="text-xs text-red-300 border border-red-500/40 bg-red-950/40 px-3.5 py-2.5 rounded-lg text-center">
              {authError}
            </p>
          )}

          <div className="pt-4 border-t border-white/10 space-y-2.5 text-xs text-neutral-300">
            <p className="font-mono text-[11px] text-neutral-400">
              {isProctorEntry ? 'Akses Pengawas Ruang di HP:' : 'Kesiapan Perangkat Sebelum Ujian:'}
            </p>
            {isProctorEntry ? (
              <>
                <div className="flex items-center gap-2.5">
                  <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Lihat, salin, dan perbesar token ujian aktif</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Pantau peserta hadir, progres soal, &amp; kunci/buka sesi</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Terima peringatan pindah tab &amp; kirim instruksi massal</span>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2.5">
                  <Camera className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Izinkan kamera depan untuk verifikasi wajah</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Jangan keluar aplikasi atau berpindah tab selama ujian</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <WifiOff className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Jawaban tersimpan lokal otomatis jika sinyal melemah</span>
                </div>
              </>
            )}
          </div>
        </motion.div>

        <p className="text-center text-[11px] font-mono text-neutral-500">
          UBihos CBT Mobile · Enkripsi AES-GCM-256
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050a07] text-white flex flex-col">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#050a07]/90 backdrop-blur-md">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#beranda"
            className="flex items-center gap-2.5 text-lg font-display font-semibold tracking-[0.1em] text-white whitespace-nowrap shrink-0"
          >
            <ZamradMark size={28} logoUrl={schoolLogoUrl} schoolName={schoolName} />
            <span>UBihos</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-neutral-300">
            <a href="#keamanan" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Keamanan
            </a>
            <a href="#fitur" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Fitur
            </a>
            <a href="#analitik" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Analitik
            </a>
            <a href="#tarif" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Tarif
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => void onSignInGoogle()}
              disabled={authLoading}
              className="px-4 py-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {authLoading ? 'Memproses...' : 'Masuk Google'}
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section — Obsidian + Emerald Architectural Luxury */}
      <section id="beranda" className="relative overflow-hidden border-b border-white/10">
        <div className="max-w-[1280px] mx-auto px-6 py-16 lg:py-24 grid lg:grid-cols-12 gap-12 items-stretch">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-6 flex flex-col justify-between"
          >
            <div>
              <p className="text-xs font-medium text-emerald-400 tracking-wide mb-4">
                Selamat datang di UBihos{schoolName ? ` · ${schoolName}` : ''} · Enkripsi AES-GCM-256
              </p>
              <h1
                className="font-display font-semibold text-white tracking-tight leading-[1.08] max-w-xl"
                style={{ fontSize: 'clamp(2.35rem, 4.2vw, 3.8rem)', textWrap: 'balance' }}
              >
                Integritas ujian sekolah dalam standar keamanan tertinggi.
              </h1>
              <p className="mt-6 text-base text-neutral-300 leading-relaxed max-w-lg">
                UBihos menyatukan pengawasan anti-kecurangan layar penuh, verifikasi wajah kamera, mode offline dengan
                sinkronisasi otomatis, analitik performa berbasis AI, hingga cetak kartu ujian dan laporan orang tua
                dalam satu platform mewah.
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => void onSignInGoogle()}
                  disabled={authLoading}
                  className="inline-flex items-center gap-2.5 px-6 py-3.5 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>{authLoading ? 'Menghubungkan akun...' : 'Mulai dengan Akun Google'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <PWAInstallButton variant="hero" label="Pasang Aplikasi HP" alwaysShowGuide />
                {onToggleStudentKiosk && (
                  <button
                    type="button"
                    onClick={() => onToggleStudentKiosk(true)}
                    className="inline-flex items-center gap-2 px-4 py-3.5 text-sm font-medium text-neutral-300 hover:text-white border border-white/15 hover:border-emerald-400/50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>Mode HP Siswa</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onReplayIntro}
                  className="inline-flex items-center gap-2 px-4 py-3.5 text-sm font-medium text-neutral-300 hover:text-white border border-white/15 hover:border-emerald-400/50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RotateCw className="w-4 h-4" />
                  <span>Logo 3D</span>
                </button>
              </div>

              {authError && (
                <p className="mt-4 text-sm text-red-300 border border-red-500/40 bg-red-950/40 px-4 py-2.5 rounded-lg max-w-lg">
                  {authError}
                </p>
              )}
            </div>

            <div className="mt-12 pt-6 border-t border-white/10 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-neutral-400">
              <span>Gratis 50 siswa pertama</span>
              <span aria-hidden="true">·</span>
              <span>Rp 200 / siswa setelah kuota gratis</span>
              <span aria-hidden="true">·</span>
              <span>Kompatibel desktop &amp; mobile</span>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.75, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-emerald-500/25 bg-[#0a140f] min-h-[360px]"
          >
            {heroLoaded ? (
              <img
                src={ASSETS.heroHall}
                alt="Ruang ujian digital modern berarsitektur kaca hijau emerald dan baja hitam"
                referrerPolicy="no-referrer"
                onError={() => setHeroLoaded(false)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-emerald-950 via-[#07120c] to-black flex items-center justify-center">
                <ZamradCube3D sizePx={96} mode="orbit" logoUrl={schoolLogoUrl} schoolName={schoolName} />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#050a07]/90 via-[#050a07]/25 to-transparent" />
            <div className="absolute bottom-6 left-6 right-6 flex items-end justify-between gap-4">
              <div>
                <p className="text-xs font-mono text-emerald-300">Arsitektur Pengawasan Terpadu</p>
                <p className="mt-1 text-lg font-display font-medium text-white">
                  Ujian serentak, penilaian otomatis, laporan instan ke guru &amp; orang tua.
                </p>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Full-width 4-column quantitative proof strip below hero split */}
        <div className="border-t border-white/10 bg-[#08110c]">
          <div className="max-w-[1280px] mx-auto px-6 py-8 grid grid-cols-2 lg:grid-cols-4 gap-8">
            <div>
              <p className="text-2xl lg:text-3xl font-mono font-semibold text-white tabular-nums">50 Siswa</p>
              <p className="mt-1 text-xs text-neutral-400">Kuota gratis penuh pada fase perkenalan</p>
            </div>
            <div>
              <p className="text-2xl lg:text-3xl font-mono font-semibold text-emerald-400 tabular-nums">Rp 200</p>
              <p className="mt-1 text-xs text-neutral-400">Per siswa / bulan untuk peserta ke-51 dst</p>
            </div>
            <div>
              <p className="text-2xl lg:text-3xl font-mono font-semibold text-white tabular-nums">AES-256</p>
              <p className="mt-1 text-xs text-neutral-400">Enkripsi soal end-to-end berbasis PBKDF2</p>
            </div>
            <div>
              <p className="text-2xl lg:text-3xl font-mono font-semibold text-white tabular-nums">Offline Ready</p>
              <p className="mt-1 text-xs text-neutral-400">Cache lokal &amp; sinkronisasi otomatis Firestore</p>
            </div>
          </div>
        </div>
      </section>

      {/* Crisp Ivory White Feature Editorial Section */}
      <section id="fitur" className="bg-white text-[#07110b] py-20 lg:py-24">
        <div className="max-w-[1280px] mx-auto px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-emerald-700 tracking-wide mb-2">
              Dirancang untuk Ekosistem Sekolah Indonesia
            </p>
            <h2
              className="text-3xl lg:text-4xl font-display font-semibold tracking-tight text-[#07110b]"
              style={{ textWrap: 'balance' }}
            >
              Satu ruang kendali untuk admin, wali kelas, siswa, dan orang tua.
            </h2>
          </div>

          <div className="mt-14 grid md:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-12 border-t border-neutral-200 pt-12">
            {[
              {
                num: '01.',
                title: 'Anti-Kecurangan & Pelacakan Layar',
                desc: 'Kunci layar penuh, deteksi pindah tab, kehilangan fokus jendela, blokir salin-tempel dan pintasan DevTools, dengan peringatan real-time ke layar guru.',
              },
              {
                num: '02.',
                title: 'Verifikasi Wajah Kamera',
                desc: 'Validasi kehadiran wajah siswa melalui kamera perangkat sebelum dan selama pengerjaan soal untuk memastikan peserta asli.',
              },
              {
                num: '03.',
                title: 'Mode Offline & Sinkronisasi Otomatis',
                desc: 'Jawaban tetap tersimpan aman di penyimpanan lokal saat koneksi sekolah melemah, lalu langsung tersinkron ke Firestore saat daring.',
              },
              {
                num: '04.',
                title: 'Kartu Ujian & Rekap Nilai Otomatis',
                desc: 'Wali kelas dapat mencetak kartu peserta lengkap dengan kode QR verifikasi serta mengekspor leger rekap nilai ke CSV dan cetak A4.',
              },
              {
                num: '05.',
                title: 'Laporan Otomatis Orang Tua',
                desc: 'Ringkasan nilai, skor integritas, dan saran pendampingan belajar disusun otomatis bagi wali murid pada akhir sesi ujian.',
              },
              {
                num: '06.',
                title: 'Kalender & Pengingat Real-Time',
                desc: 'Sinkronisasi jadwal ujian, tugas harian, dan update materi lengkap dengan ekspor file .ics dan notifikasi push browser.',
              },
            ].map((item) => (
              <div key={item.num} className="space-y-2.5">
                <p className="text-sm font-mono font-semibold text-emerald-700">{item.num}</p>
                <h3 className="text-lg font-display font-semibold text-[#07110b]">{item.title}</h3>
                <p className="text-sm text-neutral-600 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security & AI Analytics Showcase — Dark Emerald Monolith */}
      <section id="keamanan" className="bg-[#060d09] text-white py-20 lg:py-24 border-y border-white/10">
        <div className="max-w-[1280px] mx-auto px-6 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-5 relative rounded-2xl overflow-hidden border border-emerald-500/20 bg-black aspect-[4/3]">
            {prismLoaded ? (
              <img
                src={ASSETS.securityPrism}
                alt="Kristal prisma emerald di atas batu obsidian sebagai simbol enkripsi ujung ke ujung"
                referrerPolicy="no-referrer"
                onError={() => setPrismLoaded(false)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-[#06110b]">
                <ZamradCube3D sizePx={88} mode="orbit" logoUrl={schoolLogoUrl} schoolName={schoolName} />
              </div>
            )}
          </div>

          <div id="analitik" className="lg:col-span-7 space-y-6">
            <p className="text-xs font-medium text-emerald-400 tracking-wide">
              Enkripsi End-to-End · Firebase Firestore &amp; Cloud Functions
            </p>
            <h2
              className="text-3xl lg:text-4xl font-display font-semibold tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              Bank soal terkunci secara kriptografis, analitik kelas diperkuat AI.
            </h2>
            <p className="text-sm sm:text-base text-neutral-300 leading-relaxed max-w-2xl">
              Setiap paket soal dienkripsi langsung di browser guru menggunakan Web Crypto{' '}
              <span className="font-mono text-emerald-300">PBKDF2 + AES-GCM-256</span> sebelum dikirim ke Firestore.
              Hanya sesi siswa dengan token ruang valid yang dapat mendekripsi soal. Setelah selesai, dashboard
              administrator menyajikan analisis kompetensi dan rekomendasi remedial otomatis berbasis AI.
            </p>
            <div className="grid sm:grid-cols-2 gap-6 pt-4 border-t border-white/10">
              <div className="flex items-start gap-3">
                <Lock className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-semibold text-white">Aturan Keamanan Berlapis</h3>
                  <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                    Pemisahan hak akses peran admin, guru, wali kelas, siswa, dan orang tua dengan isolasi data pribadi.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-semibold text-white">Siap Skala Cloud Functions</h3>
                  <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                    Dilengkapi kode referensi Cloud Functions v2 untuk pemicu notifikasi FCM, rekap nilai, dan tagihan
                    bulanan otomatis.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Transparent Pricing Section — Free 50 Students + Rp 200/student/month */}
      <section id="tarif" className="bg-[#f6f8f7] text-[#07110b] py-20 lg:py-24">
        <div className="max-w-[1280px] mx-auto px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-emerald-700 tracking-wide mb-2">Skema Tarif Transparan</p>
            <h2
              className="text-3xl lg:text-4xl font-display font-semibold tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              Gratis 50 siswa pertama untuk perkenalan sekolah Anda.
            </h2>
            <p className="mt-3 text-sm text-neutral-600 leading-relaxed">
              Mulai tanpa biaya untuk membangun komunitas pengguna aktif dan mengumpulkan masukan awal. Setelah periode
              perkenalan, hanya siswa aktif di atas 50 yang dikenakan tarif mikro Rp 200 per bulan.
            </p>
          </div>

          <div className="mt-12 grid lg:grid-cols-2 gap-8 items-stretch">
            <div className="bg-white border border-neutral-200 rounded-2xl p-8 flex flex-col justify-between">
              <div>
                <p className="text-xs font-mono text-emerald-700">Untuk Sekolah Perintis &amp; Uji Coba</p>
                <h3 className="mt-2 text-2xl font-display font-semibold">Fase Perkenalan</h3>
                <div className="mt-5 flex items-baseline gap-2">
                  <span className="text-4xl font-mono font-semibold tabular-nums">Rp 0</span>
                  <span className="text-sm text-neutral-500">/ bulan · hingga 50 siswa aktif</span>
                </div>
                <ul className="mt-6 space-y-3 text-sm text-neutral-700 border-t border-neutral-100 pt-6">
                  {[
                    'Akses penuh keamanan anti-kecurangan & layar penuh',
                    'Verifikasi wajah kamera & enkripsi soal AES-GCM-256',
                    'Mode offline dengan sinkronisasi otomatis Firestore',
                    'Cetak kartu ujian QR & rekap nilai wali kelas',
                    'Analitik performa AI & laporan perkembangan orang tua',
                  ].map((line) => (
                    <li key={line} className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                onClick={() => void onSignInGoogle()}
                className="mt-8 w-full py-3 px-4 text-sm font-semibold border border-[#07110b] text-[#07110b] hover:bg-[#07110b] hover:text-white rounded-lg transition-colors cursor-pointer"
              >
                Aktifkan Kuota Gratis
              </button>
            </div>

            <div className="bg-[#06110b] text-white border border-emerald-600/50 rounded-2xl p-8 flex flex-col justify-between">
              <div>
                <p className="text-xs font-mono text-emerald-400">Untuk Sekolah Berkembang (&gt; 50 Siswa)</p>
                <h3 className="mt-2 text-2xl font-display font-semibold">Skala Penuh</h3>
                <div className="mt-5 flex items-baseline gap-2">
                  <span className="text-4xl font-mono font-semibold text-emerald-400 tabular-nums">Rp 200</span>
                  <span className="text-sm text-neutral-300">/ siswa aktif ke-51 dst / bulan</span>
                </div>
                <p className="mt-2 text-xs text-neutral-400 font-mono tabular-nums">
                  Contoh: 150 siswa → 50 gratis + 100 × Rp 200 = Rp 20.000 / bulan
                </p>
                <ul className="mt-6 space-y-3 text-sm text-neutral-200 border-t border-white/10 pt-6">
                  {[
                    '50 siswa pertama tetap bebas biaya setiap bulan',
                    'Perhitungan faktur otomatis langsung di dashboard admin',
                    'Pembayaran transfer bank (BCA, Mandiri, BNI, BRI)',
                    'Pembayaran e-wallet instan (QRIS, GoPay, OVO, DANA)',
                    'Riwayat tagihan terverifikasi & kode Cloud Functions v2',
                  ].map((line) => (
                    <li key={line} className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                onClick={() => void onSignInGoogle()}
                className="mt-8 w-full py-3 px-4 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition-colors cursor-pointer"
              >
                Masuk Dashboard Admin
              </button>
            </div>
          </div>
        </div>
      </section>

      <footer className="bg-[#050a07] text-neutral-400 border-t border-white/10">
        <div className="max-w-[1280px] mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2 text-white font-display tracking-[0.1em] font-semibold">
            <ZamradMark size={20} logoUrl={schoolLogoUrl} schoolName={schoolName} />
            <span>UBihos</span>
          </div>
          <p>© {new Date().getFullYear()} UBihos CBT. Platform Ujian Sekolah Digital Terenkripsi.</p>
        </div>
      </footer>
    </div>
  );
}
