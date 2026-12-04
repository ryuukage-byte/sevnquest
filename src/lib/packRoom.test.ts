import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanWord, packKanjiCount, packWordSet, pickCardSession, questionMatchesWords, triedIn } from './packRoom';

const DICT: Record<string, { word: string; reading?: string }> = {
  k1: { word: '配る', reading: 'くばる' },
  k2: { word: '川 / 河', reading: 'かわ' },
  k3: { word: 'ばらばら' },
};
const book = {
  chapters: [
    { id: 'c1', bookId: 'b', chapterNumber: 1, titleJp: '', titleId: 'Wajib', items: [
      { id: 'k1', category: 'kotoba' as const, addedAt: 'x' },
      { id: 'k2', category: 'kotoba' as const, addedAt: 'x' },
      { id: '日', category: 'kanji' as const, addedAt: 'x' },
    ] },
    { id: 'c2', bookId: 'b', chapterNumber: 2, titleJp: '', titleId: 'Penting', items: [
      { id: 'k3', category: 'kotoba' as const, addedAt: 'x' },
      { id: 'missing', category: 'kotoba' as const, addedAt: 'x' },
    ] },
  ],
};

test('packWordSet: semua varian tulisan kata, kanji/bunpou dan id tak dikenal dilewati', () => {
  const words = packWordSet(book, id => DICT[id]);
  assert.deepEqual([...words].sort(), ['ばらばら', '川', '河', '配る'].sort());
});

test('cleanWord membuang tag, kurung, spasi dan titik', () => {
  assert.equal(cleanWord(' <u>配る</u>（くばる）。'), '配る');
});

test('questionMatchesWords: lewat kata yang diuji atau jawaban benar', () => {
  const words = packWordSet(book, id => DICT[id]);
  assert.equal(questionMatchesWords({ targetWord: '配る', options: ['a', 'b'], correctIndex: 0 }, words), true);
  assert.equal(questionMatchesWords({ options: ['ばらばら', 'がらがら'], correctIndex: 0 }, words), true);
  assert.equal(questionMatchesWords({ options: ['ばらばら', 'がらがら'], correctIndex: 1 }, words), false, 'pengecoh tidak dihitung');
  assert.equal(questionMatchesWords({ options: ['x'], correctIndex: 0 }, words, () => '河'), true, 'targetOf dipakai bila targetWord kosong');
  assert.equal(questionMatchesWords({ targetWord: '配る', options: [], correctIndex: 0 }, new Set()), false);
});

test('packKanjiCount menghitung kanji unik', () => {
  assert.equal(packKanjiCount(['配る', '川', '河', 'ばらばら', '配達']), 4);
});

test('pickCardSession: acak dibatasi ukuran sesi, "belum dicoba" per mode', () => {
  const pool = ['a', 'b', 'c', 'd'].map(id => ({ id }));
  const same = (xs: readonly { id: string }[]) => [...xs];
  const mastery = { a: { writingCount: 2 }, b: { flashcardCount: 1 }, c: {} };
  assert.deepEqual(pickCardSession(pool, { mode: 'flashcard', order: 'random', size: 3 }, same).map(x => x.id), ['a', 'b', 'c']);
  assert.deepEqual(pickCardSession(pool, { mode: 'writing', order: 'untried', mastery }, same).map(x => x.id), ['b', 'c', 'd']);
  assert.deepEqual(pickCardSession(pool, { mode: 'flashcard', order: 'untried', mastery }, same).map(x => x.id), ['a', 'c', 'd']);
  assert.equal(triedIn('writing', undefined), false);
});
