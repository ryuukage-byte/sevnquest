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
 * Ruang Kelas (Mode Guru). Mati sampai migrasi supabase/migrations/20261201_classroom.sql diterapkan
 * ke proyek live. Untuk menguji di preview tanpa mengubah saklar ini, buka aplikasi dengan
 * `?fitur=kelas` sekali (tersimpan di perangkat itu) atau `?fitur=-kelas` untuk mematikannya lagi.
 */
export const CLASSROOM_ENABLED = false;
