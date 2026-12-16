# Aplikasi Android & Widget Layar Utama

Widget layar utama (kosakata hari ini, tugas, streak) membutuhkan aplikasi native. SevnQuest dibungkus dengan
**Capacitor** sebagai cangkang tipis; hanya widget yang ditulis native (Java).

## Cara kerja

- `capacitor.config.ts`: aplikasi memuat situs yang sudah di-host (`server.url`, default `https://sevnquest.pages.dev`,
  ganti dengan env `CAPACITOR_SERVER_URL`). Dipilih karena aplikasi memakai jalur relatif `/api/*` dan `/supabase-proxy`,
  dan agar pembaruan fitur langsung diterima tanpa merilis ulang APK. `native/www/` hanya halaman cadangan saat offline.
- Web menghitung snapshot (`src/engine/widget/widgetSnapshot.ts`, logika sama dengan widget Beranda) lalu
  `useWidgetSync` mengirimnya lewat plugin `SevnWidget` (`src/lib/widgetBridge.ts`). Di web biasa semuanya no-op.
- Native: `SevnWidgetPlugin` menyimpan JSON ke SharedPreferences dan menyegarkan `SevnWidgetProvider`.
  `WidgetComposer` (murni, diuji JUnit) membagi baris sesuai tinggi widget. Widget tidak memakai jaringan/login.
- Pengaturan widget (nyalakan/matikan bagian, jumlah kata, level, tampilkan arti) memakai pengaturan "Widget Hari Ini"
  di Beranda; perubahan langsung dikirim ke widget layar utama.
- Data kemarin tidak ditampilkan sebagai hari ini: bila tanggal snapshot berbeda dengan tanggal perangkat, widget
  mengajak membuka aplikasi.

## Membangun APK

CI: workflow **Android** (`.github/workflows/android.yml`) menjalankan tes unit dan `assembleDebug`, lalu mengunggah
`sevnquest-debug-apk` sebagai artifact (tab Actions -> run -> Artifacts).

Lokal (butuh JDK 21 + Android SDK): `npm ci && npm run android:build`; APK ada di
`android/app/build/outputs/apk/debug/app-debug.apk`. Pasang di HP, tekan lama layar utama -> Widget -> SevnQuest.
Buka aplikasi sekali agar widget terisi.

## Pengembangan

- Ubah snapshot: `widgetSnapshot.ts` + `WidgetSnapshot.java` (kunci JSON pendek, jaga keduanya sinkron).
- Aturan UI proyek berlaku juga di widget: tanpa gradient, tanpa sparkle; gaya kertas washi + jahitan sashiko.
- iPhone (WidgetKit) belum ada.
