// ==============================================================================
// Aturan Scrabble Kana: validasi dan penilaian langkah. Fungsi murni.
// Server memakai logika yang sama di SQL (scrabble_eval_move); kesamaan keduanya dijaga oleh
// supabase/tests/scrabble_golden_cases.json (lihat scrabble.test.ts dan scrabble.test.sql).
// ==============================================================================

import { BINGO_BONUS, RACK_SIZE, isTileChar, tilePoints } from './tiles';
import { BOARD_SIZE, CENTER, EMPTY, cellAt, inBounds, placeOn, premiumAt } from './board';

export interface Placement {
  r: number;
  c: number;
  ch: string;
}

export interface FormedWord {
  text: string;
  score: number;
  r: number;
  c: number;
  dir: 'h' | 'v';
}

export type MoveError =
  | 'empty_move'
  | 'too_many_tiles'
  | 'bad_tile'
  | 'out_of_bounds'
  | 'cell_taken'
  | 'duplicate_cell'
  | 'not_in_line'
  | 'has_gap'
  | 'first_move_center'
  | 'not_connected'
  | 'no_word'
  | 'unknown_word';

export interface MoveResult {
  ok: boolean;
  error?: MoveError;
  /** Kata tak dikenal (bila error = unknown_word). */
  badWords?: string[];
  score: number;
  words: FormedWord[];
  bingo: boolean;
}

const fail = (error: MoveError, extra: Partial<MoveResult> = {}): MoveResult => ({
  ok: false, error, score: 0, words: [], bingo: false, ...extra,
});

/** Apakah `word` ada di kamus. Bila `isWord` tidak diberikan, kata tidak diperiksa. */
export type WordCheck = (word: string) => boolean;

/**
 * Menilai satu langkah. `isFirstMove` = papan masih kosong.
 * Kata dibaca kiri ke kanan (mendatar) dan atas ke bawah (menurun), minimal 2 kana.
 */
export function evaluateMove(
  board: string,
  placements: readonly Placement[],
  isFirstMove: boolean,
  isWord?: WordCheck
): MoveResult {
  if (placements.length === 0) return fail('empty_move');
  if (placements.length > RACK_SIZE) return fail('too_many_tiles');

  const seen = new Set<number>();
  for (const p of placements) {
    if (!isTileChar(p.ch)) return fail('bad_tile');
    if (!inBounds(p.r, p.c)) return fail('out_of_bounds');
    const idx = p.r * BOARD_SIZE + p.c;
    if (seen.has(idx)) return fail('duplicate_cell');
    seen.add(idx);
    if (cellAt(board, p.r, p.c) !== EMPTY) return fail('cell_taken');
  }

  const sameRow = placements.every((p) => p.r === placements[0].r);
  const sameCol = placements.every((p) => p.c === placements[0].c);
  if (!sameRow && !sameCol) return fail('not_in_line');

  let next = board;
  for (const p of placements) next = placeOn(next, p.r, p.c, p.ch);

  // Tidak boleh ada celah di sepanjang garis penempatan.
  if (placements.length > 1) {
    if (sameRow) {
      const r = placements[0].r;
      const cs = placements.map((p) => p.c);
      for (let c = Math.min(...cs); c <= Math.max(...cs); c++) if (cellAt(next, r, c) === EMPTY) return fail('has_gap');
    } else {
      const c = placements[0].c;
      const rs = placements.map((p) => p.r);
      for (let r = Math.min(...rs); r <= Math.max(...rs); r++) if (cellAt(next, r, c) === EMPTY) return fail('has_gap');
    }
  }

  if (isFirstMove && !seen.has(CENTER * BOARD_SIZE + CENTER)) return fail('first_move_center');

  const newCells = seen;
  const words: FormedWord[] = [];
  const keys = new Set<string>();
  let touchesExisting = false;

  const collect = (p: Placement, dir: 'h' | 'v') => {
    const dr = dir === 'v' ? 1 : 0;
    const dc = dir === 'h' ? 1 : 0;
    let r = p.r;
    let c = p.c;
    while (inBounds(r - dr, c - dc) && cellAt(next, r - dr, c - dc) !== EMPTY) { r -= dr; c -= dc; }
    const sr = r;
    const sc = c;
    let text = '';
    let sum = 0;
    let mult = 1;
    let usesOld = false;
    while (inBounds(r, c) && cellAt(next, r, c) !== EMPTY) {
      const ch = cellAt(next, r, c);
      let pts = tilePoints(ch);
      if (newCells.has(r * BOARD_SIZE + c)) {
        const prem = premiumAt(r, c);
        if (prem === 'DL') pts *= 2;
        else if (prem === 'TL') pts *= 3;
        else if (prem === 'DW') mult *= 2;
        else if (prem === 'TW') mult *= 3;
      } else {
        usesOld = true;
      }
      sum += pts;
      text += ch;
      r += dr;
      c += dc;
    }
    if (text.length < 2) return;
    const key = `${dir}:${sr}:${sc}`;
    if (keys.has(key)) return;
    keys.add(key);
    if (usesOld) touchesExisting = true;
    words.push({ text, score: sum * mult, r: sr, c: sc, dir });
  };

  for (const p of placements) {
    collect(p, 'h');
    collect(p, 'v');
  }

  if (words.length === 0) return fail('no_word');
  if (!isFirstMove && !touchesExisting) return fail('not_connected');

  if (isWord) {
    const bad = words.filter((w) => !isWord(w.text)).map((w) => w.text);
    if (bad.length > 0) return fail('unknown_word', { badWords: bad, words });
  }

  const bingo = placements.length === RACK_SIZE;
  const score = words.reduce((s, w) => s + w.score, 0) + (bingo ? BINGO_BONUS : 0);
  return { ok: true, score, words, bingo };
}
