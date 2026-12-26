// ==============================================================================
// PENJAGA OPSI PILIHAN GANDA
// Pengecoh tidak boleh kembar satu sama lain dan tidak boleh sama dengan jawaban,
// supaya soal tidak punya dua jawaban "benar" (mis. opsi "u" muncul dua kali).
// ==============================================================================

const norm = (s: string) => s.trim().toLowerCase();

/** Ambil `count` pengecoh unik (dibandingkan tanpa beda huruf besar/spasi) yang berbeda dari jawaban. */
export function pickUniqueDistractors(correct: string, candidates: Array<string | undefined | null>, count: number): string[] {
  const seen = new Set<string>([norm(correct)]);
  const out: string[] = [];
  for (const c of candidates) {
    if (!c || !c.trim()) continue;
    const key = norm(c);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(c);
    if (out.length === count) break;
  }
  return out;
}

/**
 * Calon pengecoh acak dari kolam, tanpa item di `excludeIndex`. Kolam besar (belasan ribu kosakata) hanya
 * diambil sampelnya, supaya membuat satu soal tidak mengacak seluruh kolam di HP lambat.
 */
export function sampleCandidates<T>(pool: readonly T[], excludeIndex: number, sampleSize = 60): T[] {
  const picked = new Set<number>();
  if (pool.length <= sampleSize * 2) {
    for (let i = 0; i < pool.length; i++) if (i !== excludeIndex) picked.add(i);
  } else {
    while (picked.size < sampleSize) {
      const i = Math.floor(Math.random() * pool.length);
      if (i !== excludeIndex) picked.add(i);
    }
  }
  const out = [...picked].map(i => pool[i]);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Benar jika opsi unik dan indeks jawaban menunjuk ke opsi yang ada. */
export function isValidChoiceSet(options: string[], correctIndex: number): boolean {
  if (correctIndex < 0 || correctIndex >= options.length) return false;
  return new Set(options.map(norm)).size === options.length;
}
