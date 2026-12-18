// Membuat supabase/tests/scrabble_golden_cases.json: kasus uji bersama untuk mesin TS dan fungsi SQL
// scrabble_eval_move. Acak deterministik (seed tetap). Jalankan: npx tsx scripts/scrabble/genGolden.ts
import fs from 'node:fs';
import path from 'node:path';
import { evaluateMove, type Placement } from '../../src/engine/scrabble/rules';
import { emptyBoard, placeOn, BOARD_SIZE, cellAt, EMPTY, premiumAt } from '../../src/engine/scrabble/board';
import { TILE_COUNTS, TILE_POINTS, seededRandom } from '../../src/engine/scrabble/tiles';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const words: string[] = JSON.parse(fs.readFileSync(path.join(root, 'src/data/db/scrabble_words.json'), 'utf8'));
const dictSet = new Set(words);
const rand = seededRandom(20261208);
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rand() * a.length)];

interface Case {
  board: string;
  first: boolean;
  pl: Placement[];
  expect: { ok: boolean; error?: string; score: number; words: { text: string; score: number }[]; bingo: boolean };
}
const cases: Case[] = [];
const used = new Set<string>();

function record(board: string, first: boolean, pl: Placement[]): ReturnType<typeof evaluateMove> {
  const res = evaluateMove(board, pl, first, (w) => dictSet.has(w));
  for (const w of res.words) if (dictSet.has(w.text)) used.add(w.text);
  cases.push({
    board, first, pl,
    expect: {
      ok: res.ok,
      ...(res.error ? { error: res.error } : {}),
      score: res.score,
      words: res.words.map((w) => ({ text: w.text, score: w.score })).sort((a, b) => a.text.localeCompare(b.text)),
      bingo: res.bingo,
    },
  });
  return res;
}

function applyMove(board: string, pl: Placement[]): string {
  let b = board;
  for (const p of pl) b = placeOn(b, p.r, p.c, p.ch);
  return b;
}

// Permainan simulasi: coba penempatan kata, simpan semua percobaan (sah maupun tidak).
const byChar = new Map<string, string[]>();
for (const w of words) if (w.length <= 7) for (const ch of new Set(w)) {
  if (!byChar.has(ch)) byChar.set(ch, []);
  byChar.get(ch)!.push(w);
}
const mutate = (w: string): string => {
  const chars = [...w];
  chars[Math.floor(rand() * chars.length)] = pick(Object.keys(TILE_COUNTS));
  return chars.join('');
};

for (let g = 0; g < 25; g++) {
  let board = emptyBoard();
  let first = true;
  for (let attempt = 0; attempt < 120; attempt++) {
    let w: string;
    let horizontal = rand() < 0.5;
    let r0: number;
    let c0: number;
    if (first) {
      w = pick(words.filter((x) => x.length <= 7));
      r0 = horizontal ? 7 : 7 - Math.floor(rand() * w.length);
      c0 = horizontal ? 7 - Math.floor(rand() * w.length) : 7;
    } else if (rand() < 0.15) {
      w = pick(words.filter((x) => x.length <= 7));
      r0 = Math.floor(rand() * BOARD_SIZE);
      c0 = Math.floor(rand() * BOARD_SIZE);
    } else {
      // Sejajarkan satu huruf kata dengan ubin yang sudah ada di papan.
      const occupied: number[] = [];
      for (let i = 0; i < board.length; i++) if (board[i] !== EMPTY) occupied.push(i);
      const at = pick(occupied);
      const ar = Math.floor(at / BOARD_SIZE);
      const ac = at % BOARD_SIZE;
      const cands = byChar.get(board[at]) ?? [];
      if (cands.length === 0) continue;
      w = pick(cands);
      const idxs = [...w].map((ch, i) => (ch === board[at] ? i : -1)).filter((i) => i >= 0);
      const k = pick(idxs);
      r0 = horizontal ? ar : ar - k;
      c0 = horizontal ? ac - k : ac;
      if (rand() < 0.12) w = mutate(w);
    }
    const pl: Placement[] = [];
    let conflict = false;
    for (let i = 0; i < w.length; i++) {
      const r = r0 + (horizontal ? 0 : i);
      const c = c0 + (horizontal ? i : 0);
      if (r < 0 || c < 0 || r >= BOARD_SIZE || c >= BOARD_SIZE) { conflict = true; break; }
      const cur = cellAt(board, r, c);
      if (cur === EMPTY) pl.push({ r, c, ch: w[i] });
      else if (cur !== w[i]) { conflict = true; break; }
    }
    if (conflict || pl.length === 0) continue;
    // Batasi kasus tidak sah supaya kasus sah tetap dominan.
    const res = record(board, first, pl);
    if (res.ok) {
      board = applyMove(board, pl);
      first = false;
    }
  }
}

// Kasus tangan: tepi dan kesalahan.
const hand: Array<[string, Placement[]]> = [
  ['empty', []],
  ['single-first', [{ r: 7, c: 7, ch: 'あ' }]],
  ['off-center', [{ r: 0, c: 0, ch: 'あ' }, { r: 0, c: 1, ch: 'い' }]],
  ['diagonal', [{ r: 7, c: 7, ch: 'あ' }, { r: 8, c: 8, ch: 'い' }]],
  ['gap', [{ r: 7, c: 5, ch: 'あ' }, { r: 7, c: 7, ch: 'い' }]],
  ['dupe', [{ r: 7, c: 7, ch: 'あ' }, { r: 7, c: 7, ch: 'い' }]],
  ['oob', [{ r: 7, c: 14, ch: 'あ' }, { r: 7, c: 15, ch: 'い' }]],
  ['bad-tile', [{ r: 7, c: 7, ch: 'A' }, { r: 7, c: 8, ch: 'い' }]],
  ['sakura', [{ r: 7, c: 5, ch: 'さ' }, { r: 7, c: 6, ch: 'く' }, { r: 7, c: 7, ch: 'ら' }]],
  ['vertical-sakura', [{ r: 5, c: 7, ch: 'さ' }, { r: 6, c: 7, ch: 'く' }, { r: 7, c: 7, ch: 'ら' }]],
  ['nonword', [{ r: 7, c: 7, ch: 'ぴ' }, { r: 7, c: 8, ch: 'ぴ' }]],
];
for (const [, pl] of hand) record(emptyBoard(), true, pl);

// Bingo: 7 ubin dalam satu langkah (kata 7 kana dari kamus).
for (const w of words.filter((x) => x.length === 7).slice(0, 6)) {
  const pl: Placement[] = [...w].map((ch, i) => ({ r: 7, c: 1 + i, ch }));
  record(emptyBoard(), true, pl);
}

const dict = Array.from(used).sort();
const premium: Record<string, number[]> = { TW: [], DW: [], TL: [], DL: [] };
for (let r = 0; r < BOARD_SIZE; r++) for (let c = 0; c < BOARD_SIZE; c++) {
  const p = premiumAt(r, c);
  if (p) premium[p].push(r * BOARD_SIZE + c);
}

const out = { tiles: { counts: TILE_COUNTS, points: TILE_POINTS }, premium, dict, cases };
fs.writeFileSync(path.join(root, 'supabase/tests/scrabble_golden_cases.json'), JSON.stringify(out));
const ok = cases.filter((c) => c.expect.ok).length;
console.log(`${cases.length} kasus (${ok} sah), ${dict.length} kata kamus`);
