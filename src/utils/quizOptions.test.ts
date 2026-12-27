import test from 'node:test';
import assert from 'node:assert/strict';
import '../data/kanjiQuestions'; // pasang bank soal (di aplikasi: ensureFullData)
import '../data/bunpouQuestions';
import { isValidChoiceSet, pickUniqueDistractors, sampleCandidates } from './quizOptions';

test('pengecoh unik, tidak kosong, dan berbeda dari jawaban', () => {
  const wrong = pickUniqueDistractors('Air', ['air ', 'Api', 'api', '', null, undefined, 'Tanah', 'Angin'], 3);
  assert.deepEqual(wrong, ['Api', 'Tanah', 'Angin']);
  assert.ok(isValidChoiceSet(['Air', ...wrong], 0));
  assert.equal(isValidChoiceSet(['u', 'U', 'a', 'i'], 0), false);
});

test('sampleCandidates: kolam kecil utuh, kolam besar disampel, target tidak pernah ikut', () => {
  assert.deepEqual(sampleCandidates([0, 1, 2, 3], 2).sort(), [0, 1, 3]);
  const big = Array.from({ length: 5000 }, (_, i) => i);
  const picked = sampleCandidates(big, 7);
  assert.equal(picked.length, 60);
  assert.equal(new Set(picked).size, 60);
  assert.ok(!picked.includes(7));
});
