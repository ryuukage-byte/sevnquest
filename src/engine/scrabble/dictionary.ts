// Kamus kata untuk Scrabble Kana: bacaan kana dari data kotoba, dinormalkan ke hiragana.

import { isTileChar } from './tiles';

/** Katakana -> hiragana (ー dan karakter lain tidak berubah). */
export function toHiragana(s: string): string {
  let out = '';
  for (const ch of s) {
    const code = ch.codePointAt(0)!;
    out += code >= 0x30a1 && code <= 0x30f6 ? String.fromCodePoint(code - 0x60) : ch;
  }
  return out;
}

/** Kata sah Scrabble: 2..15 kana, semuanya ada di set ubin. Mengembalikan null bila tidak sah. */
export function normalizeScrabbleWord(raw: string): string | null {
  const w = toHiragana((raw || '').trim());
  if (w.length < 2 || w.length > 15) return null;
  for (const ch of w) if (!isTileChar(ch)) return null;
  // ー, っ, dan kana kecil tidak boleh membuka kata.
  if (w[0] === 'ー' || w[0] === 'っ' || 'ゃゅょ'.includes(w[0])) return null;
  return w;
}

/** Bangun daftar kata unik (terurut) dari bacaan-bacaan mentah. */
export function buildWordList(readings: Iterable<string>): string[] {
  const set = new Set<string>();
  for (const r of readings) {
    const w = normalizeScrabbleWord(r);
    if (w) set.add(w);
  }
  return Array.from(set).sort();
}

export function makeWordChecker(words: Iterable<string>): (word: string) => boolean {
  const set = new Set(words);
  return (w) => set.has(w);
}
