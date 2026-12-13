// Logika papan seret-lepas (tanpa React): menaruh, menukar, mengembalikan kata, dan menilai.

import type { ClozeExercise, ClozeGrade, ClozePlacements } from './types';

export const emptyPlacements = (ex: Pick<ClozeExercise, 'answers'>): ClozePlacements => ex.answers.map(() => null);

export const usedWordIds = (p: ClozePlacements): Set<string> => new Set(p.filter((x): x is string => !!x));

/** Kata di bank yang belum ditaruh di rumpang mana pun (urutan bank dipertahankan). */
export function remainingWords(ex: Pick<ClozeExercise, 'bank'>, p: ClozePlacements) {
  const used = usedWordIds(p);
  return ex.bank.filter(w => !used.has(w.id));
}

export function blankOfWord(p: ClozePlacements, wordId: string): number {
  return p.indexOf(wordId);
}

/**
 * Taruh kata `wordId` ke rumpang `blank`.
 * - Kata yang sedang di rumpang lain dipindah (bukan digandakan).
 * - Rumpang tujuan yang sudah terisi: penghuninya ditukar ke rumpang asal bila kata datang dari rumpang,
 *   atau kembali ke bank bila kata datang dari bank.
 */
export function placeWord(p: ClozePlacements, wordId: string, blank: number): ClozePlacements {
  if (blank < 0 || blank >= p.length) return p;
  const next = p.slice();
  const from = next.indexOf(wordId);
  if (from === blank) return p;
  const occupant = next[blank];
  if (from >= 0) next[from] = occupant ?? null; // tukar (atau kosongkan bila tujuan kosong)
  next[blank] = wordId;
  return next;
}

/** Kembalikan kata di rumpang `blank` ke bank. */
export function clearBlank(p: ClozePlacements, blank: number): ClozePlacements {
  if (blank < 0 || blank >= p.length || p[blank] === null) return p;
  const next = p.slice();
  next[blank] = null;
  return next;
}

/** Ketuk kata di bank: taruh di rumpang kosong pertama (tidak berbuat apa-apa bila penuh). */
export function autoPlace(p: ClozePlacements, wordId: string): ClozePlacements {
  if (p.includes(wordId)) return p;
  const empty = p.indexOf(null);
  return empty < 0 ? p : placeWord(p, wordId, empty);
}

export function isComplete(p: ClozePlacements): boolean {
  return p.length > 0 && p.every(x => x !== null);
}

/** Penilaian per teks (kata kembar di bank saling menggantikan). */
export function gradePlacements(ex: ClozeExercise, p: ClozePlacements): ClozeGrade {
  const text = new Map(ex.bank.map(w => [w.id, w.text]));
  const perBlank = ex.answers.map((ans, i): boolean | null => {
    const id = p[i];
    if (!id) return null;
    return text.get(id) === ans;
  });
  const correct = perBlank.filter(x => x === true).length;
  const complete = perBlank.every(x => x !== null);
  return { perBlank, correct, total: ex.answers.length, complete, perfect: complete && correct === ex.answers.length };
}
