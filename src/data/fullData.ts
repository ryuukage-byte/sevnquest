/**
 * Data "lengkap" yang tidak dibutuhkan tampilan pertama: detail kotoba (contoh kalimat, kolokasi, definisi) dan
 * bank soal kanji & bunpou. Chunk awal hanya memuat materi inti; sisanya dimuat di latar belakang setelah aplikasi
 * tampil dan digabung ke objek basis data yang sama (in place).
 *
 * Jaminan: `lazyWithRetry` menunggu `ensureFullData()` SEBELUM mengimpor modul layar, jadi layar lazy (termasuk
 * kode tingkat modulnya) selalu melihat data lengkap. Kode jalur boot (App, Beranda, Misi) hanya boleh membaca
 * field inti; dijaga oleh fullData.test.ts.
 */
import { useEffect } from 'react';

let pending: Promise<void> | null = null;

export function ensureFullData(): Promise<void> {
  if (!pending) {
    pending = Promise.all([import('./kotobaDetails'), import('./kanjiQuestions'), import('./bunpouQuestions')])
      .then(() => undefined)
      .catch((err) => {
        pending = null; // izinkan percobaan ulang (lazyWithRetry / pemanggilan berikutnya)
        throw err;
      });
  }
  return pending;
}

// Beri kesempatan tampilan pertama menjadi interaktif; layar lazy yang dibuka lebih dulu memicunya langsung.
const IDLE_TIMEOUT_MS = 1500;

/** Muat data lengkap di latar belakang setelah tampilan pertama. Mode hemat data: tunggu sampai dibutuhkan. */
export function useBackgroundFullData(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (connection?.saveData) return;
    const start = () => {
      ensureFullData().catch((err) => console.warn('[data] Data lengkap belum termuat, dicoba lagi saat dibutuhkan:', err));
    };
    if (typeof window.requestIdleCallback === 'function') {
      const handle = window.requestIdleCallback(start, { timeout: IDLE_TIMEOUT_MS });
      return () => window.cancelIdleCallback(handle);
    }
    const timer = window.setTimeout(start, IDLE_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [enabled]);
}
