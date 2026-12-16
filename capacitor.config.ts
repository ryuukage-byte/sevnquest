import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Aplikasi Android SevnQuest = cangkang native yang memuat situs SevnQuest yang sudah di-host (mode `server.url`).
 * Alasannya: aplikasi memakai jalur relatif `/api/*` dan `/supabase-proxy` (Cloudflare Pages Functions), jadi harus
 * berjalan di origin yang sama dengan situsnya; pembaruan fitur juga langsung terterima tanpa merilis ulang APK.
 * Yang native hanya widget layar utama (android/app/src/main/java/com/sevnquest/app/).
 *
 * Ganti domain produksi lewat env CAPACITOR_SERVER_URL saat `npx cap sync android` bila berbeda.
 */
const SERVER_URL = process.env.CAPACITOR_SERVER_URL || 'https://sevnquest.pages.dev';

const config: CapacitorConfig = {
  appId: 'com.sevnquest.app',
  appName: 'SevnQuest',
  // Halaman cadangan kecil bila situs tidak terjangkau; isi aplikasi sebenarnya datang dari server.url.
  webDir: 'native/www',
  server: {
    url: SERVER_URL,
    cleartext: false,
  },
  android: {
    // Tema gelap SevnQuest sebagai latar WebView agar tidak berkedip putih saat memuat.
    backgroundColor: '#12151d',
  },
};

export default config;
