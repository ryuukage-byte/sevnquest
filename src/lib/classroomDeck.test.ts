import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignmentDeckId, buildAssignmentDeck, hasAssignmentDeck, upsertAssignmentDeck } from './classroomDeck';
import { resolveDeckItem } from '../utils/decks';

const now = new Date('2026-12-02T00:00:00Z');

test('deck dari tugas: kosakata, kanji, kana; bisa dibaca Buku Saku', () => {
  const deck = buildAssignmentDeck({
    assignmentId: 'a1', title: 'Menghafal 10 kotoba', className: 'XI-2', content: 'kotoba',
    items: [
      { ref_id: 'kotoba_0001', payload: { word: '毎朝', reading: 'まいあさ', meaningId: 'Setiap pagi', jlpt: 'N5' } },
      { ref_id: 'x_custom', payload: { word: 'てすと', reading: 'てすと', meaningId: 'ujian', jlpt: 'N5' } },
    ],
  }, now);
  assert.equal(deck.id, assignmentDeckId('a1'));
  assert.equal(deck.type, 'kotoba');
  assert.equal(deck.items.length, 2);
  assert.equal(resolveDeckItem(deck.items[0])?.kotoba?.word, '毎朝', 'item kamus dipakai');
  assert.equal(resolveDeckItem(deck.items[1])?.displayTitle, 'てすと', 'cadangan customData');

  const kanji = buildAssignmentDeck({
    assignmentId: 'a2', title: 'Tulis', className: 'XI-2', content: 'kanji',
    items: [{ ref_id: 'kana:あ', payload: { character: 'あ', meaningId: 'Hiragana "a"', strokeCount: 3 } },
            { ref_id: 'kanji_zzz', payload: { character: '食', meaningId: 'makan', strokeCount: 9, onyomi: ['ショク'] } }],
  }, now);
  assert.equal(kanji.type, 'kanji');
  assert.equal(resolveDeckItem(kanji.items[0])?.displayTitle, 'あ');
  assert.equal(resolveDeckItem(kanji.items[1])?.displayTitle, '食');
});

test('simpan ulang memperbarui deck yang sama, catatan dipertahankan', () => {
  const d1 = buildAssignmentDeck({ assignmentId: 'a1', title: 'T', className: 'K', content: 'kotoba',
    items: [{ ref_id: 'w1', payload: { word: '水', reading: 'みず', meaningId: 'air' } }] }, now);
  let decks = upsertAssignmentDeck([], d1);
  assert.equal(decks.length, 1);
  decks = [{ ...decks[0], items: [{ ...decks[0].items[0], notes: 'penting' }] }];
  const d2 = buildAssignmentDeck({ assignmentId: 'a1', title: 'T2', className: 'K', content: 'kotoba',
    items: [{ ref_id: 'w1', payload: { word: '水', reading: 'みず', meaningId: 'air' } },
            { ref_id: 'w2', payload: { word: '山', reading: 'やま', meaningId: 'gunung' } }] }, new Date('2026-12-03T00:00:00Z'));
  decks = upsertAssignmentDeck(decks, d2);
  assert.equal(decks.length, 1);
  assert.equal(decks[0].title, 'T2');
  assert.equal(decks[0].items.length, 2);
  assert.equal(decks[0].items[0].notes, 'penting');
  assert.equal(decks[0].createdAt, now.toISOString());
  assert.ok(hasAssignmentDeck(decks, 'a1'));
  assert.ok(!hasAssignmentDeck(decks, 'b'));
});
