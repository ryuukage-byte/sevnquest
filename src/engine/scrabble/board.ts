// Papan 15x15 dengan kotak bonus Scrabble standar. Papan disimpan sebagai string 225 karakter
// (baris demi baris), '.' = kosong. Format yang sama dipakai di database.

export const BOARD_SIZE = 15;
export const BOARD_CELLS = BOARD_SIZE * BOARD_SIZE;
export const CENTER = 7;
export const EMPTY = '.';

export type Premium = 'TW' | 'DW' | 'TL' | 'DL' | null;

const pairs = (list: ReadonlyArray<readonly [number, number]>): ReadonlySet<number> =>
  new Set(list.map(([r, c]) => r * BOARD_SIZE + c));

const TW = pairs([[0, 0], [0, 7], [0, 14], [7, 0], [7, 14], [14, 0], [14, 7], [14, 14]]);
const DW = pairs([
  [1, 1], [2, 2], [3, 3], [4, 4], [1, 13], [2, 12], [3, 11], [4, 10],
  [13, 1], [12, 2], [11, 3], [10, 4], [13, 13], [12, 12], [11, 11], [10, 10], [7, 7],
]);
const TL = pairs([
  [1, 5], [1, 9], [5, 1], [5, 5], [5, 9], [5, 13], [9, 1], [9, 5], [9, 9], [9, 13], [13, 5], [13, 9],
]);
const DL = pairs([
  [0, 3], [0, 11], [2, 6], [2, 8], [3, 0], [3, 7], [3, 14], [6, 2], [6, 6], [6, 8], [6, 12],
  [7, 3], [7, 11], [8, 2], [8, 6], [8, 8], [8, 12], [11, 0], [11, 7], [11, 14], [12, 6], [12, 8],
  [14, 3], [14, 11],
]);

export function premiumAt(r: number, c: number): Premium {
  const i = r * BOARD_SIZE + c;
  if (TW.has(i)) return 'TW';
  if (DW.has(i)) return 'DW';
  if (TL.has(i)) return 'TL';
  if (DL.has(i)) return 'DL';
  return null;
}

export function emptyBoard(): string {
  return EMPTY.repeat(BOARD_CELLS);
}

export function cellAt(board: string, r: number, c: number): string {
  return board[r * BOARD_SIZE + c];
}

export function inBounds(r: number, c: number): boolean {
  return Number.isInteger(r) && Number.isInteger(c) && r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
}

export function placeOn(board: string, r: number, c: number, ch: string): string {
  const i = r * BOARD_SIZE + c;
  return board.slice(0, i) + ch + board.slice(i + 1);
}
