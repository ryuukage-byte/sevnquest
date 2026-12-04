/**
 * Ruang fokus Ijin Kompe: menyaring materi latihan (soal Bank Soal) hanya ke kata-kata satu pack.
 * Murni (tanpa I/O) supaya bisa diuji.
 */
import type { OfficialBook } from '../types/books';

export interface WordLike {
  word: string;
  reading?: string;
}

/** Bentuk kata yang dicocokkan dengan soal: tulisan kata (semua varian). Bacaan tidak dipakai agar homonim tidak ikut. */
export function packWordSet(book: Pick<OfficialBook, 'chapters'>, lookup: (id: string) => WordLike | undefined): Set<string> {
  const words = new Set<string>();
  for (const ch of book.chapters) {
    for (const it of ch.items) {
      if (it.category !== 'kotoba') continue;
      const k = lookup(it.id);
      if (!k?.word) continue;
      for (const v of k.word.split(/[、・/／,;]/)) {
        const w = cleanWord(v);
        if (w) words.add(w);
      }
    }
  }
  return words;
}

/** Buang tag, keterangan dalam kurung, spasi dan tanda baca dari teks pilihan/kata soal. */
export function cleanWord(s: string): string {
  return s.replace(/<[^>]+>/g, '').replace(/[（(][^）)]*[）)]/g, '').replace(/[\s　。、．.]/g, '').trim();
}

export interface QuestionLike {
  targetWord?: string;
  options: string[];
  correctIndex: number;
}

/**
 * Soal berkaitan dengan pack bila kata yang diuji (targetWord) atau jawaban benarnya adalah kata pack.
 * `targetOf` dipakai bila soal belum menyimpan targetWord (mis. getQuestionTargetWord dari data/questionLibrary).
 */
export function questionMatchesWords(
  q: QuestionLike,
  words: ReadonlySet<string>,
  targetOf?: (q: QuestionLike) => string | undefined,
): boolean {
  if (words.size === 0) return false;
  const target = q.targetWord ?? targetOf?.(q);
  if (target && words.has(cleanWord(target))) return true;
  const answer = q.options[q.correctIndex];
  return typeof answer === 'string' && words.has(cleanWord(answer));
}

/** Jumlah kanji unik dari kata-kata pack (untuk menampilkan isi mode Kanji Rush). */
export function packKanjiCount(words: Iterable<string>): number {
  const set = new Set<string>();
  for (const w of words) for (const ch of w) if (/[一-龯々]/.test(ch) && ch !== '々') set.add(ch);
  return set.size;
}
