/**
 * Detail kotoba (contoh kalimat, kolokasi, definisi, arti Inggris) yang tidak ikut chunk awal. Saat dievaluasi,
 * modul ini menggabungkan detail ke objek di KOTOBA_DATABASE (in place). Dimuat lewat `ensureFullData()`.
 *
 * Plugin `kotobaSplit` (vite.config.ts) mengalihkan impor JSON di bawah ke bagian DETAIL saja; di tes (tsx) ia
 * memuat JSON utuh yang sama dengan kotoba.ts, sehingga penggabungan tidak berpengaruh.
 */
import kotobaDetailJson from './db/kotoba.json';
import { KOTOBA_DATABASE } from './kotoba';
import { mergeKotobaDetails, type KotobaDetail } from './kotobaSplit';

mergeKotobaDetails(KOTOBA_DATABASE, kotobaDetailJson as Record<string, KotobaDetail>);
