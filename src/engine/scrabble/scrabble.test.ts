import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fullBag, shuffle, seededRandom, TILE_COUNTS, TILE_POINTS, isTileChar } from './tiles';
import { premiumAt, emptyBoard, placeOn, BOARD_SIZE } from './board';
import { evaluateMove, type Placement } from './rules';
import { normalizeScrabbleWord, buildWordList, toHiragana } from './dictionary';

const inRow = (r: number, c0: number, chars: string): Placement[] =>
  [...chars].map((ch, i) => ({ r, c: c0 + i, ch }));
const inCol = (c: number, r0: number, chars: string): Placement[] =>
  [...chars].map((ch, i) => ({ r: r0 + i, c, ch }));

test('ubin: 107 ubin, tiap ubin punya nilai 1..4', () => {
  assert.equal(fullBag().length, 107);
  for (const ch of Object.keys(TILE_COUNTS)) {
    assert.ok(TILE_POINTS[ch] >= 1 && TILE_POINTS[ch] <= 4, `nilai ${ch}`);
    assert.ok(isTileChar(ch));
  }
  assert.equal(isTileChar('ア'), false);
  assert.equal(isTileChar('A'), false);
});

test('acak: deterministik untuk seed sama, isi tetap utuh', () => {
  const a = shuffle(fullBag(), seededRandom(1));
  const b = shuffle(fullBag(), seededRandom(1));
  assert.deepEqual(a, b);
  assert.deepEqual([...a].sort(), [...fullBag()].sort());
});

test('papan: jumlah kotak bonus standar', () => {
  const n: Record<string, number> = { TW: 0, DW: 0, TL: 0, DL: 0 };
  for (let r = 0; r < BOARD_SIZE; r++) for (let c = 0; c < BOARD_SIZE; c++) {
    const p = premiumAt(r, c);
    if (p) n[p]++;
  }
  assert.deepEqual(n, { TW: 8, DW: 17, TL: 12, DL: 24 });
  assert.equal(premiumAt(7, 7), 'DW');
});

test('langkah pertama: さくら di tengah = (2+1+1) x2 = 8', () => {
  const res = evaluateMove(emptyBoard(), inRow(7, 5, 'さくら'), true);
  assert.equal(res.ok, true);
  assert.equal(res.score, 8);
  assert.deepEqual(res.words.map((w) => w.text), ['さくら']);
});

test('langkah pertama harus melewati tengah dan minimal 2 kana', () => {
  assert.equal(evaluateMove(emptyBoard(), inRow(0, 1, 'あい'), true).error, 'first_move_center');
  assert.equal(evaluateMove(emptyBoard(), [{ r: 7, c: 7, ch: 'あ' }], true).error, 'no_word');
});

test('kesalahan penempatan', () => {
  assert.equal(evaluateMove(emptyBoard(), [], true).error, 'empty_move');
  assert.equal(evaluateMove(emptyBoard(), [{ r: 7, c: 7, ch: 'あ' }, { r: 8, c: 8, ch: 'い' }], true).error, 'not_in_line');
  assert.equal(evaluateMove(emptyBoard(), [{ r: 7, c: 5, ch: 'あ' }, { r: 7, c: 7, ch: 'い' }], true).error, 'has_gap');
  assert.equal(evaluateMove(emptyBoard(), [{ r: 7, c: 7, ch: 'x' }, { r: 7, c: 8, ch: 'い' }], true).error, 'bad_tile');
  assert.equal(evaluateMove(emptyBoard(), [{ r: 7, c: 14, ch: 'あ' }, { r: 7, c: 15, ch: 'い' }], true).error, 'out_of_bounds');
  assert.equal(evaluateMove(placeOn(emptyBoard(), 7, 7, 'あ'), inRow(7, 7, 'いう'), false).error, 'cell_taken');
});

test('langkah berikutnya harus tersambung', () => {
  const b = inRow(7, 5, 'さくら').reduce((acc, p) => placeOn(acc, p.r, p.c, p.ch), emptyBoard());
  assert.equal(evaluateMove(b, inRow(0, 0, 'あい'), false).error, 'not_connected');
  // menumpang huruf く (7,6) ke bawah: く + す = "くす"
  const res = evaluateMove(b, [{ r: 8, c: 6, ch: 'す' }], false);
  assert.equal(res.ok, true);
  assert.deepEqual(res.words.map((w) => w.text), ['くす']);
});

test('kata silang ikut dinilai; kotak bonus hanya untuk ubin baru', () => {
  // さくら di baris 7 (7,5)(7,6)(7,7); tambah "らく" turun dari (7,7): ら sudah ada, く baru di (8,7)
  const b = inRow(7, 5, 'さくら').reduce((acc, p) => placeOn(acc, p.r, p.c, p.ch), emptyBoard());
  const res = evaluateMove(b, [{ r: 8, c: 7, ch: 'く' }], false);
  assert.equal(res.ok, true);
  // (8,7) tanpa bonus; らく = 1 + 1 = 2 (DW di (7,7) tidak dihitung ulang)
  assert.equal(res.score, 2);
});

test('bingo: 7 ubin sekaligus +50', () => {
  const res = evaluateMove(emptyBoard(), inRow(7, 1, 'あいうえおかき'), true);
  assert.equal(res.ok, true);
  assert.equal(res.bingo, true);
  assert.ok(res.score >= 50);
});

test('kata harus ada di kamus bila pemeriksa diberikan', () => {
  const only = new Set(['さくら']);
  const check = (w: string) => only.has(w);
  assert.equal(evaluateMove(emptyBoard(), inRow(7, 5, 'さくら'), true, check).ok, true);
  const bad = evaluateMove(emptyBoard(), inRow(7, 6, 'ぴぴ'), true, check);
  assert.equal(bad.error, 'unknown_word');
  assert.deepEqual(bad.badWords, ['ぴぴ']);
});

test('menurun dibaca dari atas ke bawah', () => {
  const res = evaluateMove(emptyBoard(), inCol(7, 5, 'さくら'), true);
  assert.equal(res.ok, true);
  assert.equal(res.words[0].dir, 'v');
});

test('kamus: normalisasi katakana, panjang, dan huruf terlarang', () => {
  assert.equal(toHiragana('コーヒー'), 'こーひー');
  assert.equal(normalizeScrabbleWord('コーヒー'), 'こーひー');
  assert.equal(normalizeScrabbleWord('あ'), null);
  assert.equal(normalizeScrabbleWord('ーあ'), null);
  assert.equal(normalizeScrabbleWord('っあ'), null);
  assert.equal(normalizeScrabbleWord('ゃあ'), null);
  assert.equal(normalizeScrabbleWord('abc'), null);
  assert.equal(normalizeScrabbleWord('ゔぁ'), null);
  assert.deepEqual(buildWordList(['さくら', 'サクラ', 'あ']), ['さくら']);
});

test('golden: mesin TS = berkas kasus bersama dengan SQL', () => {
  const g = JSON.parse(fs.readFileSync('supabase/tests/scrabble_golden_cases.json', 'utf8')) as {
    dict: string[];
    cases: Array<{ board: string; first: boolean; pl: Placement[]; expect: { ok: boolean; error?: string; score: number; bingo: boolean; words: { text: string; score: number }[] } }>;
  };
  const real = new Set<string>(JSON.parse(fs.readFileSync('src/data/db/scrabble_words.json', 'utf8')));
  assert.ok(g.cases.length > 500);
  for (const w of g.dict) assert.ok(real.has(w), `kata golden ${w}`);
  for (const c of g.cases) {
    const res = evaluateMove(c.board, c.pl, c.first, (w) => real.has(w));
    assert.equal(res.ok, c.expect.ok);
    assert.equal(res.error, c.expect.error);
    assert.equal(res.score, c.expect.score);
    assert.equal(res.bingo, c.expect.bingo);
    const words = res.words.map((w) => ({ text: w.text, score: w.score })).sort((a, b) => a.text.localeCompare(b.text));
    assert.deepEqual(words, c.expect.words);
  }
});
