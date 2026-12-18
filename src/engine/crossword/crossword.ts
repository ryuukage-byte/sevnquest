// TTS Kana (Teka-Teki Silang): generator kisi silang dari kosakata.
// Murni (tanpa React) agar bisa diuji. Setiap sel berisi satu kana (hiragana).

import { toHiragana } from '../scrabble/dictionary';

export type CrosswordDirection = 'across' | 'down';

/** Kata calon TTS: jawaban kana + petunjuk. */
export interface CrosswordCandidate {
  id: string;
  /** Jawaban dalam hiragana (lihat normalizeCrosswordAnswer). */
  answer: string;
  /** Petunjuk (arti bahasa Indonesia). */
  clue: string;
  /** Tulisan asli (kanji/kana) untuk ditampilkan setelah terjawab. */
  word: string;
}

export interface CrosswordEntry extends CrosswordCandidate {
  dir: CrosswordDirection;
  row: number;
  col: number;
  /** Nomor petunjuk (nomor sel awal). */
  number: number;
  /** Kana per sel, urut. */
  chars: string[];
}

export interface Crossword {
  rows: number;
  cols: number;
  entries: CrosswordEntry[];
  /** Huruf kunci per sel ("r,c" -> kana). */
  solution: Record<string, string>;
  /** Nomor petunjuk per sel awal ("r,c" -> nomor). */
  numbers: Record<string, number>;
}

export const cellKey = (r: number, c: number) => `${r},${c}`;

const KANA_ONLY = /^[\u3041-\u3096ー]+$/;
const BAD_START = new Set(['ー', 'っ', 'ゃ', 'ゅ', 'ょ', 'ぁ', 'ぃ', 'ぅ', 'ぇ', 'ぉ', 'ゎ', 'ん']);

/** Bacaan -> jawaban TTS (hiragana, 2..7 kana). null bila tidak cocok untuk TTS. */
export function normalizeCrosswordAnswer(reading: string): string | null {
  const w = toHiragana((reading || '').trim()).replace(/[\s・･~〜]/g, '');
  const chars = Array.from(w);
  if (chars.length < 2 || chars.length > 7) return null;
  if (!KANA_ONLY.test(w)) return null;
  if (BAD_START.has(chars[0])) return null;
  return w;
}

/** Ubah item kotoba mentah menjadi calon TTS unik (jawaban & petunjuk tidak berulang). */
export function buildCrosswordCandidates(items: Array<Record<string, any>>): CrosswordCandidate[] {
  const seenAnswer = new Set<string>();
  const seenClue = new Set<string>();
  const out: CrosswordCandidate[] = [];
  for (const it of items) {
    if (!it) continue;
    const answer = normalizeCrosswordAnswer(it.reading || it.word || '');
    const clue = String(it.meaningId || it.meaningEn || '').trim();
    if (!answer || !clue) continue;
    const clueKey = clue.toLowerCase();
    if (seenAnswer.has(answer) || seenClue.has(clueKey)) continue;
    seenAnswer.add(answer);
    seenClue.add(clueKey);
    out.push({ id: String(it.id || answer), answer, clue, word: String(it.word || answer) });
  }
  return out;
}

export interface GenerateOptions {
  /** Jumlah kata target (default 8). */
  maxWords?: number;
  /** Ukuran sisi kisi maksimum (default 11). */
  maxSize?: number;
  /** Jumlah percobaan acak; hasil terbaik diambil (default 40). */
  attempts?: number;
  random?: () => number;
}

interface Placed {
  cand: CrosswordCandidate;
  chars: string[];
  dir: CrosswordDirection;
  row: number;
  col: number;
}

interface Board {
  chars: Map<string, string>;
  /** Arah kata yang sudah memakai sel. */
  dirs: Map<string, Set<CrosswordDirection>>;
  minR: number; maxR: number; minC: number; maxC: number;
  placed: Placed[];
  crossings: number;
}

const delta = (dir: CrosswordDirection) => (dir === 'across' ? [0, 1] : [1, 0]);

function shuffled<T>(arr: T[], random: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Jumlah persilangan bila sah, atau -1 bila penempatan melanggar aturan TTS. */
function evaluatePlacement(b: Board, chars: string[], dir: CrosswordDirection, row: number, col: number, maxSize: number): number {
  const [dr, dc] = delta(dir);
  const len = chars.length;
  // Sel sebelum dan sesudah kata harus kosong.
  if (b.chars.has(cellKey(row - dr, col - dc))) return -1;
  if (b.chars.has(cellKey(row + dr * len, col + dc * len))) return -1;
  // Batas ukuran kisi.
  const endR = row + dr * (len - 1);
  const endC = col + dc * (len - 1);
  const minR = Math.min(b.minR, row), maxR = Math.max(b.maxR, endR);
  const minC = Math.min(b.minC, col), maxC = Math.max(b.maxC, endC);
  if (b.placed.length > 0 && (maxR - minR + 1 > maxSize || maxC - minC + 1 > maxSize)) return -1;

  let crossings = 0;
  for (let i = 0; i < len; i++) {
    const r = row + dr * i;
    const c = col + dc * i;
    const k = cellKey(r, c);
    const existing = b.chars.get(k);
    if (existing !== undefined) {
      if (existing !== chars[i]) return -1;
      if (b.dirs.get(k)?.has(dir)) return -1; // menumpuk kata searah
      crossings++;
    } else {
      // Sel baru tidak boleh bersebelahan (tegak lurus) dengan sel terisi.
      const n1 = cellKey(r + dc, c + dr);
      const n2 = cellKey(r - dc, c - dr);
      if (b.chars.has(n1) || b.chars.has(n2)) return -1;
    }
  }
  if (crossings === len) return -1; // seluruhnya sudah ada
  return crossings;
}

function place(b: Board, cand: CrosswordCandidate, chars: string[], dir: CrosswordDirection, row: number, col: number, crossings: number) {
  const [dr, dc] = delta(dir);
  for (let i = 0; i < chars.length; i++) {
    const r = row + dr * i;
    const c = col + dc * i;
    const k = cellKey(r, c);
    b.chars.set(k, chars[i]);
    if (!b.dirs.has(k)) b.dirs.set(k, new Set());
    b.dirs.get(k)!.add(dir);
    b.minR = Math.min(b.minR, r); b.maxR = Math.max(b.maxR, r);
    b.minC = Math.min(b.minC, c); b.maxC = Math.max(b.maxC, c);
  }
  b.placed.push({ cand, chars, dir, row, col });
  b.crossings += crossings;
}

function attempt(cands: CrosswordCandidate[], maxWords: number, maxSize: number, random: () => number): Board {
  const b: Board = { chars: new Map(), dirs: new Map(), minR: 0, maxR: 0, minC: 0, maxC: 0, placed: [], crossings: 0 };
  // Kata panjang lebih dulu (dengan sedikit acak) agar kisi punya "tulang punggung".
  const order = shuffled(cands, random).sort((a, b2) => Array.from(b2.answer).length - Array.from(a.answer).length + (random() - 0.5) * 3);
  const pending = order.slice();

  const first = pending.shift();
  if (!first) return b;
  const firstChars = Array.from(first.answer);
  place(b, first, firstChars, random() < 0.5 ? 'across' : 'down', 0, 0, 0);

  // Beberapa putaran: kata yang belum bisa disilangkan dicoba lagi setelah kisi tumbuh.
  for (let pass = 0; pass < 3 && b.placed.length < maxWords; pass++) {
    const rest: CrosswordCandidate[] = [];
    for (const cand of pending) {
      if (b.placed.length >= maxWords) break;
      const chars = Array.from(cand.answer);
      let best: { dir: CrosswordDirection; row: number; col: number; crossings: number; score: number } | null = null;
      for (const [k, ch] of b.chars) {
        const [r, c] = k.split(',').map(Number);
        for (let i = 0; i < chars.length; i++) {
          if (chars[i] !== ch) continue;
          for (const dir of ['across', 'down'] as CrosswordDirection[]) {
            const [dr, dc] = delta(dir);
            const row = r - dr * i;
            const col = c - dc * i;
            const crossings = evaluatePlacement(b, chars, dir, row, col, maxSize);
            if (crossings < 1) continue;
            // Utamakan banyak persilangan dan kisi yang tetap ringkas & seimbang.
            const endR = row + dr * (chars.length - 1);
            const endC = col + dc * (chars.length - 1);
            const h = Math.max(b.maxR, endR) - Math.min(b.minR, row) + 1;
            const w = Math.max(b.maxC, endC) - Math.min(b.minC, col) + 1;
            const score = crossings * 10 - h * w * 0.15 - Math.abs(h - w) * 0.5 + random();
            if (!best || score > best.score) best = { dir, row, col, crossings, score };
          }
        }
      }
      if (best) place(b, cand, chars, best.dir, best.row, best.col, best.crossings);
      else rest.push(cand);
    }
    pending.length = 0;
    pending.push(...rest);
  }
  return b;
}

/**
 * Buat TTS dari calon kata. Mengembalikan null bila kurang dari 3 kata bisa disilangkan.
 * Hasil terbaik = kata terbanyak, lalu persilangan terbanyak.
 */
export function generateCrossword(candidates: CrosswordCandidate[], opts: GenerateOptions = {}): Crossword | null {
  const maxWords = opts.maxWords ?? 8;
  const maxSize = opts.maxSize ?? 11;
  const attempts = opts.attempts ?? 40;
  const random = opts.random ?? Math.random;
  // Sampel calon secukupnya agar cepat pada pool besar.
  const sampleSize = Math.min(candidates.length, Math.max(maxWords * 8, 40));

  let best: Board | null = null;
  for (let a = 0; a < attempts; a++) {
    const sample = shuffled(candidates, random).slice(0, sampleSize);
    const b = attempt(sample, maxWords, maxSize, random);
    if (!best || b.placed.length > best.placed.length || (b.placed.length === best.placed.length && b.crossings > best.crossings)) {
      best = b;
    }
    if (best.placed.length >= maxWords && best.crossings >= maxWords) break;
  }
  if (!best || best.placed.length < 3) return null;
  return finalize(best);
}

function finalize(b: Board): Crossword {
  const rows = b.maxR - b.minR + 1;
  const cols = b.maxC - b.minC + 1;
  const solution: Record<string, string> = {};
  for (const [k, ch] of b.chars) {
    const [r, c] = k.split(',').map(Number);
    solution[cellKey(r - b.minR, c - b.minC)] = ch;
  }
  const placed = b.placed.map(p => ({ ...p, row: p.row - b.minR, col: p.col - b.minC }));

  // Penomoran: baca baris demi baris, sel awal kata mendapat nomor berikutnya.
  const numbers: Record<string, number> = {};
  let n = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (placed.some(p => p.row === r && p.col === c)) numbers[cellKey(r, c)] = ++n;
    }
  }
  const entries: CrosswordEntry[] = placed
    .map(p => ({ ...p.cand, dir: p.dir, row: p.row, col: p.col, chars: p.chars, number: numbers[cellKey(p.row, p.col)] }))
    .sort((x, y) => (x.dir === y.dir ? x.number - y.number : x.dir === 'across' ? -1 : 1));
  return { rows, cols, entries, solution, numbers };
}

/** Kunci sel-sel sebuah kata, urut. */
export function entryCells(e: Pick<CrosswordEntry, 'row' | 'col' | 'dir' | 'chars'>): string[] {
  const [dr, dc] = delta(e.dir);
  return e.chars.map((_, i) => cellKey(e.row + dr * i, e.col + dc * i));
}

/** true bila semua sel kata terisi sesuai kunci. */
export function isEntrySolved(e: CrosswordEntry, filled: Record<string, string>): boolean {
  return entryCells(e).every((k, i) => filled[k] === e.chars[i]);
}

/** true bila semua sel kata sudah terisi (benar atau salah). */
export function isEntryFilled(e: CrosswordEntry, filled: Record<string, string>): boolean {
  return entryCells(e).every(k => Boolean(filled[k]));
}

/**
 * Papan kana untuk kata aktif: huruf yang masih dibutuhkan + pengecoh dari kata lain,
 * unik dan diacak. Jumlah total minimal `minSize`.
 */
export function buildKanaBank(
  entry: CrosswordEntry,
  puzzle: Crossword,
  random: () => number = Math.random,
  minSize = 8
): string[] {
  const need = new Set(entry.chars);
  const pool = new Set<string>();
  for (const e of puzzle.entries) for (const ch of e.chars) if (!need.has(ch)) pool.add(ch);
  const FILLER = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわん';
  for (const ch of FILLER) if (!need.has(ch)) pool.add(ch);
  const extras = shuffled(Array.from(pool), random).slice(0, Math.max(3, minSize - need.size));
  return shuffled([...need, ...extras], random);
}

/** Generator acak deterministik (untuk tes & teka-teki harian). */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 0x100000000;
  };
}
