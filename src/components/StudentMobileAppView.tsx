import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  Lock,
  ShieldCheck,
  Smartphone,
  WifiOff,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface StudentMobileAppViewProps {
  schoolName: string;
  onToast: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
  onPreviewStudentMode: () => void;
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function StudentMobileAppView({
  schoolName,
  onToast,
  onPreviewStudentMode,
}: StudentMobileAppViewProps) {
  const { isInstalled } = usePWAInstall();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [qrTarget, setQrTarget] = useState<'student' | 'proctor'>('student');
  const [activeBuildTab, setActiveBuildTab] = useState<'capacitor' | 'pwabuilder' | 'kotlin'>('capacitor');

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://ubihos-ujian.web.app';
  const studentUrl = `${origin}/?mode=student`;
  const proctorUrl = `${origin}/?mode=proctor`;
  const activeQrUrl = qrTarget === 'student' ? studentUrl : proctorUrl;

  const capacitorConfigCode = `import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'id.sch.ubihos.ujian',
  appName: 'UBihos Ujian Siswa',
  webDir: 'dist',
  server: {
    url: '${studentUrl}',
    cleartext: false,
    androidScheme: 'https',
    allowNavigation: ['accounts.google.com', '*.firebaseapp.com', '*.googleapis.com'],
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
`;

  const kotlinMainActivityCode = `package id.sch.ubihos.ujian

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import androidx.activity.OnBackPressedCallback
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
  private val cameraPermissionCode = 1001

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    // Blokir tangkapan layar (screenshot) & rekam layar selama ujian
    window.setFlags(
      WindowManager.LayoutParams.FLAG_SECURE,
      WindowManager.LayoutParams.FLAG_SECURE
    )

    // Pertahankan layar tetap menyala saat siswa mengerjakan soal
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

    // Mode layar penuh imersif (sembunyikan navigation & status bar)
    hideSystemBars()

    // Minta izin kamera untuk verifikasi wajah otomatis
    if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
      != PackageManager.PERMISSION_GRANTED
    ) {
      ActivityCompat.requestPermissions(
        this,
        arrayOf(Manifest.permission.CAMERA),
        cameraPermissionCode
      )
    }

    // Izinkan akses WebRTC kamera di dalam WebView ujian
    bridge?.webView?.webChromeClient = object : WebChromeClient() {
      override fun onPermissionRequest(request: PermissionRequest) {
        runOnUiThread {
          request.grant(request.resources)
        }
      }
    }

    // Cegah siswa keluar tidak sengaja dengan tombol Kembali HP
    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        // Tetap di dalam aplikasi ujian selama sesi berlangsung
      }
    })
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) hideSystemBars()
  }

  private fun hideSystemBars() {
    @Suppress("DEPRECATION")
    window.decorView.systemUiVisibility = (
      View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        or View.SYSTEM_UI_FLAG_FULLSCREEN
        or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
        or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
        or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
        or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
    )
  }
}
`;

  const capacitorCliCommands = `npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init "UBihos Ujian Siswa" id.sch.ubihos.ujian --web-dir=dist
npm run build
npx cap add android
npx cap sync android
# Salin MainActivity.kt ke android/app/src/main/java/id/sch/ubihos/ujian/MainActivity.kt
cd android && ./gradlew assembleRelease
# Hasil APK siap edar: android/app/build/outputs/apk/release/app-release.apk`;

  const handleCopy = async (id: string, text: string, successLabel: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      onToast(successLabel, 'success');
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      onToast('Gagal menyalin otomatis. Silakan salin teks secara manual.', 'warning');
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-display font-semibold text-[#07110b] dark:text-white">
            Aplikasi HP Siswa (PWA &amp; Kit APK Android)
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Siswa dapat memasang UBihos langsung ke layar utama Android/iOS tanpa Play Store, atau admin dapat
            mengompilasi file <span className="font-mono">.apk</span> anti-screenshot menggunakan kit siap pakai.
          </p>
        </div>
        <button
          type="button"
          onClick={onPreviewStudentMode}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border border-neutral-200 dark:border-white/15 bg-white dark:bg-[#0b140f] text-[#07110b] dark:text-white hover:border-emerald-500 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>Pratinjau Mode HP Siswa</span>
        </button>
      </div>

      {/* Primary Hero Card: Instant Installable Student App (PWA + QR) */}
      <div className="bg-[#050a07] text-white border border-emerald-500/30 rounded-2xl p-6 sm:p-8 grid lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-emerald-400">
            <span>SIAP PASANG LANGSUNG</span>
            <span aria-hidden="true">·</span>
            <span>ANDROID &amp; iOS</span>
            <span aria-hidden="true">·</span>
            <span>{isInstalled ? 'TERPASANG DI PERANGKAT INI' : 'TANPA PLAY STORE'}</span>
          </div>

          <h3 className="text-2xl sm:text-3xl font-display font-semibold leading-tight">
            Pindai QR untuk pasang aplikasi ujian di HP siswa.
          </h3>

          <p className="text-sm text-neutral-300 leading-relaxed max-w-xl">
            Karena berjalan di lingkungan web, aplikasi UBihos telah dikonfigurasi sebagai{' '}
            <strong className="text-white">Progressive Web App (PWA)</strong> penuh. Saat dipasang di HP siswa, ikon
            UBihos muncul seperti aplikasi APK biasa, terbuka layar penuh tanpa bilah browser, mendukung kamera
            verifikasi wajah, dan tetap stabil saat sinyal sekolah putus.
          </p>

          <div className="grid sm:grid-cols-2 gap-3 pt-1 text-xs text-neutral-300">
            <div className="flex items-center gap-2.5">
              <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Layar penuh mandiri (Standalone Kiosk)</span>
            </div>
            <div className="flex items-center gap-2.5">
              <WifiOff className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Service Worker + cache offline Firestore</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Camera className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Verifikasi wajah kamera depan HP</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Dekripsi soal AES-GCM-256 via token</span>
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <PWAInstallButton variant="primary" label="Pasang ke HP Sekarang" alwaysShowGuide />
            <button
              type="button"
              onClick={() =>
                void handleCopy(
                  'student-url',
                  activeQrUrl,
                  qrTarget === 'student'
                    ? 'Tautan aplikasi HP siswa berhasil disalin.'
                    : 'Tautan aplikasi HP pengawas berhasil disalin.'
                )
              }
              className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium text-neutral-200 hover:text-white border border-white/15 hover:border-emerald-400/60 rounded-lg whitespace-nowrap cursor-pointer"
            >
              {copiedId === 'student-url' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              <span>
                {copiedId === 'student-url'
                  ? 'Tautan Tersalin'
                  : qrTarget === 'student'
                  ? 'Salin Link HP Siswa'
                  : 'Salin Link HP Pengawas'}
              </span>
            </button>
          </div>

          <p className="text-[11px] font-mono text-neutral-400 break-all">{activeQrUrl}</p>
        </div>

        <div className="lg:col-span-5 flex flex-col items-center justify-center">
          <div className="mb-3 inline-flex items-center gap-1 p-1 bg-white/10 rounded-lg">
            <button
              type="button"
              onClick={() => setQrTarget('student')}
              className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                qrTarget === 'student' ? 'bg-emerald-600 text-white' : 'text-neutral-300'
              }`}
            >
              HP Siswa
            </button>
            <button
              type="button"
              onClick={() => setQrTarget('proctor')}
              className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                qrTarget === 'proctor' ? 'bg-emerald-600 text-white' : 'text-neutral-300'
              }`}
            >
              HP Pengawas
            </button>
          </div>
          <div className="bg-white p-5 rounded-2xl shadow-xl text-center">
            <QRCodeSVG value={activeQrUrl} size={200} level="M" fgColor="#050a07" bgColor="#ffffff" />
            <p className="mt-3 text-xs font-display font-semibold text-[#050a07] tracking-wide">
              {qrTarget === 'student' ? 'UBihos UJIAN SISWA' : 'UBihos PENGAWAS HP'}
            </p>
            <p className="text-[10px] font-mono text-neutral-500 mt-0.5 truncate max-w-[200px]">{schoolName}</p>
          </div>
          <p className="mt-3 text-xs text-neutral-400 text-center max-w-xs">
            {qrTarget === 'student'
              ? 'Tampilkan QR ini di proyektor kelas agar seluruh siswa langsung membuka & memasang aplikasi di HP.'
              : 'Pindai di HP guru/pengawas untuk langsung melihat token ujian aktif & status peserta secara live.'}
          </p>
        </div>
      </div>

      {/* Android Native APK Builder Kit */}
      <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-neutral-200 dark:border-white/10 pb-5">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>File .APK Native · Anti-Screenshot FLAG_SECURE</span>
            </p>
            <h3 className="text-xl font-display font-semibold text-[#07110b] dark:text-white">
              Kit Build File Android (.APK) Kiosk Exambro
            </h3>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
              Server web tidak menyertakan Android SDK/Gradle untuk mengompilasi biner <span className="font-mono">.apk</span>{' '}
              secara langsung. Unduh konfigurasi resmi di bawah untuk membangun file <span className="font-mono">.apk</span>{' '}
              seperti Exambro yang memblokir screenshot, rekam layar, dan tombol kembali HP siswa.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                downloadTextFile('capacitor.config.ts', capacitorConfigCode);
                onToast('capacitor.config.ts berhasil diunduh.', 'success');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#050a07] dark:bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>capacitor.config.ts</span>
            </button>
            <button
              type="button"
              onClick={() => {
                downloadTextFile('MainActivity.kt', kotlinMainActivityCode);
                onToast('MainActivity.kt (Exambro FLAG_SECURE) berhasil diunduh.', 'success');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-neutral-300 dark:border-white/20 text-[#07110b] dark:text-white hover:border-emerald-500 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>MainActivity.kt</span>
            </button>
          </div>
        </div>

        {/* Build Method Tabs */}
        <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 dark:bg-[#0d1912] rounded-lg overflow-x-auto">
          {[
            { id: 'capacitor', label: '1. Capacitor APK (Anti-Screenshot)' },
            { id: 'pwabuilder', label: '2. PWABuilder (Tanpa Coding)' },
            { id: 'kotlin', label: '3. Kode MainActivity.kt' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveBuildTab(tab.id as typeof activeBuildTab)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeBuildTab === tab.id
                  ? 'bg-white dark:bg-[#17281e] text-[#07110b] dark:text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-[#07110b] dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeBuildTab === 'capacitor' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-neutral-600 dark:text-neutral-300">
                Jalankan perintah berikut di laptop/PC (butuh Node.js &amp; Android Studio):
              </p>
              <button
                type="button"
                onClick={() => void handleCopy('cap-cli', capacitorCliCommands, 'Perintah Capacitor disalin.')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap cursor-pointer"
              >
                {copiedId === 'cap-cli' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId === 'cap-cli' ? 'Tersalin' : 'Salin Perintah'}</span>
              </button>
            </div>
            <pre className="p-4 rounded-xl bg-[#050a07] text-emerald-200 text-xs font-mono overflow-x-auto leading-relaxed">
              {capacitorCliCommands}
            </pre>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              File konfigurasi lengkap juga sudah tersimpan di folder proyek <span className="font-mono">/android-apk/</span>{' '}
              (siap dibagikan ke tim IT sekolah).
            </p>
          </div>
        )}

        {activeBuildTab === 'pwabuilder' && (
          <div className="space-y-4 text-sm text-neutral-600 dark:text-neutral-300">
            <p className="leading-relaxed">
              Jika ingin menghasilkan file <span className="font-mono">.apk</span> tanpa menginstal Android Studio di
              laptop, gunakan layanan gratis <strong>PWABuilder</strong> (by Microsoft) karena manifest PWA &amp; Service
              Worker UBihos sudah aktif:
            </p>
            <ol className="space-y-2.5 text-sm">
              <li className="flex items-start gap-3">
                <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 mt-1">01.</span>
                <span>
                  Deploy/bagikan aplikasi UBihos terlebih dahulu agar memiliki URL HTTPS publik (bukan localhost).
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 mt-1">02.</span>
                <span>
                  Buka <span className="font-mono text-[#07110b] dark:text-emerald-300">pwabuilder.com</span>, tempel
                  tautan publik UBihos Anda, lalu klik <strong>Start</strong>.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 mt-1">03.</span>
                <span>
                  Pilih <strong>Package for Stores → Android (TWA)</strong>, lalu klik <strong>Download Package</strong>{' '}
                  untuk mendapatkan file <span className="font-mono">.apk</span> siap kirim ke grup WhatsApp siswa.
                </span>
              </li>
            </ol>
          </div>
        )}

        {activeBuildTab === 'kotlin' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-neutral-600 dark:text-neutral-300">
                Aktivasi <span className="font-mono">FLAG_SECURE</span> (blokir screenshot/rekam layar), izin kamera
                WebRTC otomatis, layar penuh imersif, dan kunci tombol Kembali:
              </p>
              <button
                type="button"
                onClick={() => void handleCopy('kotlin-src', kotlinMainActivityCode, 'Kode MainActivity.kt disalin.')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap cursor-pointer"
              >
                {copiedId === 'kotlin-src' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId === 'kotlin-src' ? 'Tersalin' : 'Salin Kode'}</span>
              </button>
            </div>
            <pre className="p-4 rounded-xl bg-[#050a07] text-emerald-200 text-xs font-mono overflow-x-auto max-h-80 leading-relaxed">
              {kotlinMainActivityCode}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
