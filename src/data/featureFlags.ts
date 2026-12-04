/**
 * Saklar fitur. Fitur yang masih dalam pengembangan ditutup dari pemain lewat saklar ini
 * (kode & datanya tetap ada, hanya pintu masuknya yang dikunci).
 */

/** Menara Nihongo: Menara 1 (Tutorial, 001–016) dan Menara 2 (Rangkai, 017–100) sudah dibuka. */
export const TOWER_ENABLED = true;

/** Choukai (聴解) di Library: disembunyikan sampai masalah audio selesai. Data soal tetap utuh. */
export const CHOUKAI_ENABLED = false;

/** Naga Pemandu (maskot + pemandu fitur, lokal tanpa AI). */
export const DRAGON_ENABLED = true;

/**
 * Ruang Kelas (Mode Guru). Migrasi supabase/migrations/20261201_classroom.sql sudah diterapkan ke live
 * (2026-12-02). Ubah ke false untuk menyembunyikan pintu masuknya lagi (data di server tetap utuh).
 */
export const CLASSROOM_ENABLED = true;
