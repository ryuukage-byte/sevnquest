import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listItems, sourcesFor } from './itemSource';
import { validateItems } from '../../lib/classroomCore';

test('sumber item per jenis tugas', () => {
  assert.deepEqual(sourcesFor('kotoba_quiz'), ['kotoba']);
  assert.deepEqual(sourcesFor('kanji_write'), ['kanji', 'hiragana', 'katakana']);
});

test('kosakata: filter level dan cari romaji/kana/arti', () => {
  const n5 = listItems({ source: 'kotoba', level: 'N5', limit: 1000 });
  assert.ok(n5.total > 100);
  assert.ok(n5.items.every(i => i.level === 'N5'));
  const byRomaji = listItems({ source: 'kotoba', query: 'taberu' });
  assert.ok(byRomaji.items.some(i => 'word' in i.payload && i.payload.reading === 'たべる'), 'romaji -> bacaan');
  const byMeaning = listItems({ source: 'kotoba', level: 'N5', query: 'makan' });
  assert.ok(byMeaning.total > 0);
  const exact = listItems({ source: 'kotoba', query: '水' });
  assert.equal(exact.items[0].label, '水', 'cocok persis di atas');
});

test('kanji: cari karakter dan bacaan', () => {
  const r = listItems({ source: 'kanji', query: '食' });
  assert.equal(r.items[0].label, '食');
  assert.ok(listItems({ source: 'kanji', level: 'N5', query: 'shoku' }).items.some(i => i.label === '食'));
});

test('kana: 46 dasar + dakuten, tanpa kana kecil, item valid untuk server', () => {
  const h = listItems({ source: 'hiragana', limit: 500 });
  assert.ok(h.total >= 71 && h.total <= 80, `hiragana ${h.total}`);
  assert.ok(!h.items.some(i => ['っ', 'ゃ', 'ー'].includes(i.label)), 'tanpa kana kecil / tanda panjang');
  assert.ok(!listItems({ source: 'katakana', limit: 500 }).items.some(i => i.label === 'ー'));
  assert.ok(listItems({ source: 'katakana', query: 'ka' }).items.some(i => i.label === 'カ'));
  assert.equal(validateItems('kanji_write', h.items.slice(0, 50)), null);
  assert.equal(validateItems('kanji_write', listItems({ source: 'kanji', level: 'N5', limit: 50 }).items), null);
  assert.equal(validateItems('kotoba_quiz', listItems({ source: 'kotoba', level: 'N1', limit: 50 }).items), null);
});

test('goresan kata untuk menulis kosakata', async () => {
  const { wordWriteStrokes, withWriteStrokes, sourcesForContent } = await import('./itemSource');
  assert.equal(wordWriteStrokes('あ'), 3);
  assert.ok(wordWriteStrokes('食べ物') >= 15);
  assert.equal(wordWriteStrokes('ー'), 1, 'minimal 1');
  const p = withWriteStrokes({ word: '水', reading: 'みず', meaningId: 'air' }) as { writeStrokes?: number };
  assert.equal(p.writeStrokes, 4);
  const k = { character: '水', meaningId: 'air', strokeCount: 4 };
  assert.equal(withWriteStrokes(k), k, 'kanji tidak diubah');
  assert.deepEqual(sourcesForContent('kanji'), ['kanji', 'hiragana', 'katakana']);
});

test('pencarian item memakai mesin pencarian universal & picksFromIds', async () => {
  const { listItems: list, picksFromIds } = await import('./itemSource');
  const r = list({ source: 'kotoba', query: 'makan' });
  assert.ok(r.items.length > 0);
  assert.ok(r.items.slice(0, 10).some(i => 'word' in i.payload && i.payload.word === '食べる'), 'makan -> 食べる di urutan atas');
  const ids = r.items.slice(0, 3).map(i => i.ref_id);
  assert.deepEqual(picksFromIds('kotoba', [...ids, 'tidak-ada', ids[0]]).map(i => i.ref_id), ids);
});
