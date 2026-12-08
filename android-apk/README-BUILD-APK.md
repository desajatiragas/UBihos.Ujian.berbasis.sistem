# Panduan Build APK Android — UBihos Ujian Siswa

Tersedia dua cara cepat memasang aplikasi UBihos di HP Android siswa:

## Cara 1: Instal Langsung Tanpa Build (PWA — Tercepat)
1. Bagikan tautan `https://<DOMAIN-ANDA>/?mode=student` atau pindai QR di menu **Aplikasi HP (APK)**.
2. Buka di **Google Chrome** Android (atau **Safari** iPhone).
3. Ketuk **Pasang ke HP Sekarang** (atau menu ⋮ → **Instal aplikasi**).
4. Ikon UBihos langsung terpasang layar penuh di layar utama HP siswa dan mendukung mode offline.

## Cara 2: Compile File `.apk` Anti-Screenshot (Capacitor Exambro)
Prasyarat: Node.js 20+ dan Android Studio (Android SDK).

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
cp android-apk/capacitor.config.ts ./capacitor.config.ts
npm run build
npx cap add android
cp android-apk/MainActivity.kt android/app/src/main/java/id/sch/ubihos/ujian/MainActivity.kt
npx cap sync android
cd android && ./gradlew assembleRelease
```

Tambahkan izin kamera di `android/app/src/main/AndroidManifest.xml` jika belum ada:
```xml
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.INTERNET" />
```

File `.apk` hasil build berada di:
`android/app/build/outputs/apk/release/app-release.apk`

## Cara 3: Build `.apk` Online Tanpa Android Studio (PWABuilder)
1. Buka `https://www.pwabuilder.com`.
2. Masukkan URL HTTPS publik aplikasi UBihos.
3. Pilih **Package for Stores → Android (TWA)** lalu unduh file `.apk`.
