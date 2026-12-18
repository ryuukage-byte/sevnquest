import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeCrosswordAnswer,
  buildCrosswordCandidates,
  generateCrossword,
  entryCells,
  isEntrySolved,
  buildKanaBank,
  seededRandom,
  cellKey,
  type Crossword,
} from './crossword';
import { KOTOBA_DATABASE } from '../../data/kotoba';

const ALL = Object.values(KOTOBA_DATABASE as Record<string, any>);

test('normalizeCrosswordAnswer: katakana jadi hiragana, simbol & kanji ditolak', () => {
  assert.equal(normalizeCrosswordAnswer('コーヒー'), 'こーひー');
  assert.equal(normalizeCrosswordAnswer('まいあさ'), 'まいあさ');
  assert.equal(normalizeCrosswordAnswer('毎朝'), null);
  assert.equal(normalizeCrosswordAnswer('あ'), null);
  assert.equal(normalizeCrosswordAnswer('んです'), null);
  assert.equal(normalizeCrosswordAnswer('あいうえおかきく'), null);
});

test('buildCrosswordCandidates: jawaban dan petunjuk unik', () => {
  const c = buildCrosswordCandidates([
    { id: 'a', word: '雨', reading: 'あめ', meaningId: 'Hujan' },
    { id: 'b', word: '飴', reading: 'あめ', meaningId: 'Permen' },
    { id: 'c', word: '降雨', reading: 'こうう', meaningId: 'hujan' },
    { id: 'd', word: '猫', reading: 'ねこ', meaningId: 'Kucing' },
  ]);
  assert.deepEqual(c.map(x => x.id), ['a', 'd']);
});

/** Validasi struktur TTS: setiap sel konsisten, tidak ada kata "liar" yang terbentuk tanpa sengaja. */
function assertValid(p: Crossword) {
  const owner = new Map<string, number>();
  for (const e of p.entries) {
    entryCells(e).forEach((k, i) => {
      assert.equal(p.solution[k], e.chars[i], `sel ${k} tidak konsisten`);
      owner.set(k, (owner.get(k) ?? 0) + 1);
    });
    assert.equal(p.numbers[cellKey(e.row, e.col)], e.number);
    const [r, c] = [e.row, e.col];
    assert.ok(r >= 0 && c >= 0 && r < p.rows && c < p.cols);
  }
  assert.equal(owner.size, Object.keys(p.solution).length);
  // Setiap rangkaian sel horizontal/vertikal sepanjang ≥2 harus merupakan kata yang terdaftar.
  const has = (r: number, c: number) => Boolean(p.solution[cellKey(r, c)]);
  const starts = new Set(p.entries.map(e => `${e.dir}:${e.row},${e.col}:${e.chars.length}`));
  for (let r = 0; r < p.rows; r++) {
    for (let c = 0; c < p.cols; c++) {
      if (!has(r, c)) continue;
      if (!has(r, c - 1) && has(r, c + 1)) {
        let len = 0; while (has(r, c + len)) len++;
        assert.ok(starts.has(`across:${r},${c}:${len}`), `rangkaian mendatar liar di ${r},${c}`);
      }
      if (!has(r - 1, c) && has(r + 1, c)) {
        let len = 0; while (has(r + len, c)) len++;
        assert.ok(starts.has(`down:${r},${c}:${len}`), `rangkaian menurun liar di ${r},${c}`);
      }
    }
  }
}

test('generateCrossword dari kosakata N5 menghasilkan TTS sah dan terhubung', () => {
  const cands = buildCrosswordCandidates(ALL.filter(k => k.jlpt === 'N5'));
  assert.ok(cands.length > 50);
  for (let seed = 1; seed <= 15; seed++) {
    const p = generateCrossword(cands, { maxWords: 8, maxSize: 11, random: seededRandom(seed) });
    assert.ok(p, `seed ${seed} gagal`);
    assert.ok(p.entries.length >= 6, `seed ${seed}: hanya ${p.entries.length} kata`);
    assert.ok(p.rows <= 11 && p.cols <= 11);
    assert.ok(p.entries.some(e => e.dir === 'across') && p.entries.some(e => e.dir === 'down'));
    assertValid(p);
  }
});

test('generateCrossword: pool terlalu kecil -> null', () => {
  const cands = buildCrosswordCandidates([
    { id: 'a', reading: 'ねこ', meaningId: 'Kucing' },
    { id: 'b', reading: 'いぬ', meaningId: 'Anjing' },
  ]);
  assert.equal(generateCrossword(cands, { random: seededRandom(3) }), null);
});

test('isEntrySolved & buildKanaBank', () => {
  const cands = buildCrosswordCandidates(ALL.filter(k => k.jlpt === 'N5'));
  const p = generateCrossword(cands, { random: seededRandom(7) })!;
  const e = p.entries[0];
  const filled: Record<string, string> = {};
  assert.equal(isEntrySolved(e, filled), false);
  entryCells(e).forEach((k, i) => { filled[k] = e.chars[i]; });
  assert.equal(isEntrySolved(e, filled), true);
  const bank = buildKanaBank(e, p, seededRandom(1));
  for (const ch of e.chars) assert.ok(bank.includes(ch));
  assert.equal(new Set(bank).size, bank.length);
  assert.ok(bank.length >= 8);
});
