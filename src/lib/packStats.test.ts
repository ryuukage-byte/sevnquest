import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_PRACTICE, packProgress, parsePractice, recordPractice, soalAccuracy, wordState } from './packStats';
import type { ItemMasteryRecord } from '../types/content';

const rec = (over: Partial<ItemMasteryRecord>): ItemMasteryRecord => ({
  itemId: 'x', category: 'kotoba', status: 'LEARNING' as ItemMasteryRecord['status'], masteryPercentage: 0,
  masteryLevel: 1 as unknown as ItemMasteryRecord['masteryLevel'], bestScore: { score: 0, total: 0 }, bestScoreAchievedAt: '',
  attemptsCount: 0, consecutivePerfects: 0, mistakeCount: 0, lastReviewedAt: '', nextReviewDue: '', reviewIntervalDays: 0, decayFactor: 1,
  ...over,
});

test('wordState: dikuasai, sedang dipelajari, belum disentuh', () => {
  assert.equal(wordState(undefined), 'new');
  assert.equal(wordState(rec({ masteryPercentage: 85 })), 'mastered');
  assert.equal(wordState(rec({ status: 'MASTERED' as ItemMasteryRecord['status'] })), 'mastered');
  assert.equal(wordState(rec({ flashcardCount: 2, masteryPercentage: 30 })), 'learning');
  assert.equal(wordState(rec({})), 'new');
});

test('packProgress menghitung per pack dan per bab', () => {
  const items = (ids: string[]) => ids.map(id => ({ id, category: 'kotoba' as const, addedAt: 'x' }));
  const book = { chapters: [
    { id: 'c1', bookId: 'b', chapterNumber: 1, titleJp: '', titleId: 'Wajib', items: items(['a', 'b']) },
    { id: 'c2', bookId: 'b', chapterNumber: 2, titleJp: '', titleId: 'Penting', items: items(['c', 'd']) },
  ] };
  const p = packProgress(book, { a: rec({ masteryPercentage: 90 }), c: rec({ quizCount: 1 }) });
  assert.equal(p.total, 4);
  assert.equal(p.mastered, 1);
  assert.equal(p.learning, 1);
  assert.equal(p.fresh, 2);
  assert.equal(p.pct, 25);
  assert.deepEqual(p.chapters.map(c => [c.title, c.mastered, c.learning, c.pct]), [['Wajib', 1, 0, 50], ['Penting', 0, 1, 0]]);
});

test('recordPractice: rekor arcade dan akurasi soal', () => {
  let s = EMPTY_PRACTICE;
  s = recordPractice(s, { type: 'kotoba', score: 12 }, 't1');
  s = recordPractice(s, { type: 'kotoba', score: 8 }, 't2');
  s = recordPractice(s, { type: 'kanji', score: 5 }, 't3');
  s = recordPractice(s, { type: 'soal', correct: 7, total: 10 }, 't4');
  s = recordPractice(s, { type: 'soal', correct: 9, total: 10 }, 't5');
  s = recordPractice(s, { type: 'soal', correct: 3, total: 0 }, 't6');
  assert.equal(s.kotobaBest, 12);
  assert.equal(s.kotobaRuns, 2);
  assert.equal(s.kanjiBest, 5);
  assert.equal(s.soalSessions, 2);
  assert.equal(soalAccuracy(s), 80);
  assert.equal(s.lastPlayedAt, 't5');
  assert.equal(soalAccuracy(EMPTY_PRACTICE), null);
  assert.deepEqual(parsePractice(JSON.parse(JSON.stringify(s))), s);
  assert.deepEqual(parsePractice('rusak'), EMPTY_PRACTICE);
});
