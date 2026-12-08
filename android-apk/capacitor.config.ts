import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'id.sch.ubihos.ujian',
  appName: 'UBihos Ujian Siswa',
  webDir: 'dist',
  server: {
    // Ganti dengan URL produksi HTTPS aplikasi UBihos Anda setelah dipublikasikan
    url: 'https://ais-pre-jkbhszhxghfj7tdhi2uv2k-379587993078.asia-northeast1.run.app/?mode=student',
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
