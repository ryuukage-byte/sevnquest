// ==============================================================================
// Scrabble Kana (かなスクラブル): set ubin. Satu ubin = satu kana hiragana utuh
// (dakuten/handakuten sudah menyatu: が, ぱ). Kana kecil (ゃゅょっ) dan ー juga ubin.
// Cermin sisi server: supabase/migrations/20261208_scrabble.sql (scrabble_tile_points).
// ==============================================================================

/** Jumlah ubin per kana di kantong (total 107). */
export const TILE_COUNTS: Readonly<Record<string, number>> = {
  あ: 3, い: 4, う: 3, え: 2, お: 2,
  か: 3, き: 2, く: 2, け: 1, こ: 2,
  さ: 1, し: 3, す: 2, せ: 1, そ: 1,
  た: 2, ち: 1, つ: 2, て: 2, と: 2,
  な: 2, に: 2, ぬ: 1, ね: 1, の: 2,
  は: 2, ひ: 1, ふ: 1, へ: 1, ほ: 1,
  ま: 2, み: 1, む: 1, め: 1, も: 1,
  や: 1, ゆ: 1, よ: 1,
  ら: 2, り: 2, る: 2, れ: 2, ろ: 1,
  わ: 1, を: 1, ん: 2,
  が: 1, ぎ: 1, ぐ: 1, げ: 1, ご: 1,
  ざ: 1, じ: 1, ず: 1, ぜ: 1, ぞ: 1,
  だ: 1, づ: 1, で: 1, ど: 1,
  ば: 1, び: 1, ぶ: 1, べ: 1, ぼ: 1,
  ぱ: 1, ぴ: 1, ぷ: 1, ぺ: 1, ぽ: 1,
  ゃ: 1, ゅ: 1, ょ: 1, っ: 2,
  ー: 1,
};

const POINT_GROUPS: ReadonlyArray<readonly [number, string]> = [
  [1, 'あいうえおかきくこしすたてとなにのはらりるれんっー'],
  [2, 'けさせそちつぬねひふへほまみむめもやゆよわをろがだでど'],
  [3, 'ぎぐげござじずぜぞばびぶべぼ'],
  [4, 'づぱぴぷぺぽゃゅょ'],
];

/** Nilai poin tiap kana. */
export const TILE_POINTS: Readonly<Record<string, number>> = (() => {
  const out: Record<string, number> = {};
  for (const [pts, chars] of POINT_GROUPS) for (const ch of chars) out[ch] = pts;
  return out;
})();

/** Semua kana yang boleh menjadi ubin. */
export const TILE_CHARS: readonly string[] = Object.keys(TILE_COUNTS);

export const RACK_SIZE = 7;
export const BINGO_BONUS = 50;

export function isTileChar(ch: string): boolean {
  return Object.prototype.hasOwnProperty.call(TILE_COUNTS, ch);
}

export function tilePoints(ch: string): number {
  return TILE_POINTS[ch] ?? 0;
}

/** Kantong lengkap (belum diacak). */
export function fullBag(): string[] {
  const bag: string[] = [];
  for (const [ch, n] of Object.entries(TILE_COUNTS)) for (let i = 0; i < n; i++) bag.push(ch);
  return bag;
}

/** Fisher-Yates dengan sumber acak yang bisa disuntik (untuk tes deterministik). */
export function shuffle<T>(arr: readonly T[], rand: () => number = Math.random): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** PRNG kecil (mulberry32) supaya tes dan data golden bisa diulang. */
export function seededRandom(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
