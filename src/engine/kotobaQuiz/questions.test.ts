import test from 'node:test';
import assert from 'node:assert/strict';
import { KOTOBA_DATABASE } from '../../data/kotoba';
import { buildQuizQuestions, kanaHint, normalizeAnswer, QUIZ_LEVELS } from './questions';
import type { KotobaItem } from '../../types/content';

test('normalizeAnswer: romaji, kana, katakana, dan bunyi panjang disamakan', () => {
  for (const s of ['ko-hi-', 'koohii', 'コーヒー', ' こおひい ', 'KO-HI-']) assert.equal(normalizeAnswer(s), 'こおひい', s);
  assert.equal(normalizeAnswer('shinbun'), 'しんぶん');
  assert.equal(normalizeAnswer('gakkou'), 'がっこう');
  assert.equal(normalizeAnswer('nihon'), 'にほん');
  assert.equal(normalizeAnswer("kin'en"), 'きんえん');
  assert.equal(normalizeAnswer('食べru'), '食べる');
  assert.equal(normalizeAnswer('学校'), '学校');
});

test('soal: sinonim diterima, arti utama tidak berulang', () => {
  const k = (id: string, word: string, reading: string, meaningId: string, jlpt = 'N5') => ({ id, word, reading, meaningId, jlpt }) as KotobaItem;
  const db = { a: k('a', '家', 'いえ', 'Rumah'), b: k('b', 'お宅', 'おたく', 'Rumah (sopan), kediaman', 'N4'), c: k('c', '犬', 'いぬ', 'Anjing'), d: k('d', 'うち', '', 'rumah') };
  const qs = buildQuizQuestions(db, 'N5', 10);
  assert.equal(qs.length, 2);
  const house = qs.find((q) => q.id !== 'c')!;
  for (const a of ['いえ', '家', 'おたく', 'うち']) assert.ok(house.answers.includes(a), a);
  assert.ok(!house.answers.includes('いぬ'));
});

test('basis data asli: tiap level cukup untuk 20 soal dan sesuai batas server', () => {
  for (const level of QUIZ_LEVELS) {
    const qs = buildQuizQuestions(KOTOBA_DATABASE, level, 20);
    assert.equal(qs.length, 20, level);
    for (const q of qs) {
      const item = KOTOBA_DATABASE[q.id];
      assert.match(q.id, /^[A-Za-z0-9_-]{1,60}$/);
      assert.ok(q.answers.length >= 1 && q.answers.length <= 40);
      assert.ok(q.answers.includes(normalizeAnswer(item.reading || item.word)));
      if (level !== 'ALL') assert.equal(item.jlpt, level);
    }
  }
});

test('petunjuk: jumlah kana, lalu huruf pertama', () => {
  assert.deepEqual(kanaHint('いぬ', false), ['', '']);
  assert.deepEqual(kanaHint('いぬ', true), ['い', '']);
});
