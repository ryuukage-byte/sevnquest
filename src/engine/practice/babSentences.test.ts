// Jalankan: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { MINNA_LESSONS } from '../../data/minnaLessons';
import { getMinnaBabMaterials, parseToken, parseOption, splitSentence, slotName, minnaChapterId } from '../../data/minnaMaterials';
import { BUNPOU_DATABASE } from '../../data/bunpou';
import { KOTOBA_DATABASE } from '../../data/kotoba';
import { OFFICIAL_BOOKS, chapterToUserDeck, cloneChapterToUserDecks } from '../../data/officialBooks';
import {
  buildBabExercise,
  buildBabSentenceExercises,
  countBabSentencesForDeck,
  selectBabsForDeck,
} from './babSentenceBuilder';
import { validateSentenceSubmission, validateSentenceTextSubmission } from './sentenceBuilderEngine';
import { generateDungeonSession } from '../../utils/dungeonGenerator';
import type { UserDeck } from '../../types/rpg';

/** RNG tetap agar hasil tes stabil. */
function seeded(seed = 7) {
  let x = seed;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

function minnaBook(id: 'book_minna_n5' | 'book_minna_n4') {
  const book = OFFICIAL_BOOKS.find(b => b.id === id);
  assert.ok(book, `buku ${id} harus ada`);
  return book!;
}

test('data bab: Bab 1–50 lengkap, urut, dan tiap bab punya kalimat', () => {
  assert.deepEqual(MINNA_LESSONS.map(l => l.bab), Array.from({ length: 50 }, (_, i) => i + 1));
  for (const l of MINNA_LESSONS) {
    assert.ok(l.sentences.length >= 4, `Bab ${l.bab} minimal 4 kalimat`);
    assert.ok(l.grammar.length >= 1, `Bab ${l.bab} punya pola`);
  }
});

test('data bab: semua ID pola ada di kamus bunpou', () => {
  for (const l of MINNA_LESSONS) {
    for (const g of l.grammar) assert.ok(BUNPOU_DATABASE[g], `Bab ${l.bab}: pola ${g} tidak ada`);
    for (const s of l.sentences) {
      assert.ok(s.g || s.p, `Bab ${l.bab}: kalimat "${s.jp}" butuh pola`);
      if (s.g) assert.ok(BUNPOU_DATABASE[s.g], `Bab ${l.bab}: pola ${s.g} tidak ada`);
    }
  }
});

test('data bab: setiap slot di kalimat punya pilihan, dan setiap pilihan punya arti', () => {
  for (const l of MINNA_LESSONS) {
    for (const s of l.sentences) {
      for (const raw of splitSentence(s.jp)) {
        const slot = slotName(raw);
        if (!slot) continue;
        const opts = s.s?.[slot] || [];
        assert.ok(opts.length > 0, `Bab ${l.bab}: slot {${slot}} kosong`);
        assert.ok(s.id.includes(`{${slot}}`), `Bab ${l.bab}: arti tidak memakai {${slot}}`);
        for (const o of opts) assert.ok(parseOption(o).meaning && o.includes('='), `Bab ${l.bab}: pilihan "${o}" tanpa arti`);
      }
    }
  }
});

test('semua kalimat bab tersusun utuh (tanpa slot tersisa) dan bisa dijawab', () => {
  for (const m of getMinnaBabMaterials()) {
    for (const s of m.lesson.sentences) {
      for (let seed = 1; seed <= 3; seed++) {
        const ex = buildBabExercise(m, s, { rng: seeded(seed) });
        assert.ok(!/[{}]/.test(ex.targetSentenceJp), `Bab ${m.lesson.bab}: ${ex.targetSentenceJp}`);
        assert.ok(!/[{}]/.test(ex.promptMeaningId), `Bab ${m.lesson.bab}: ${ex.promptMeaningId}`);
        assert.equal(validateSentenceSubmission(ex, ex.validSequences[0]).isCorrect, true);
      }
    }
  }
});

test('token: furigana, tanda baca, dan kunci kamus terbaca benar', () => {
  assert.deepEqual(parseToken('学生(がくせい)'), { text: '学生', reading: 'がくせい', key: { word: '学生', reading: 'がくせい' } });
  const t = parseToken('降ったら(ふったら)@降る:ふる、');
  assert.deepEqual(t, { text: '降ったら、', reading: 'ふったら、', key: { word: '降る', reading: 'ふる' } });
  const comma = parseToken('降ったら(ふったら)、@降る:ふる');
  assert.equal(comma.text, '降ったら、');
  assert.equal(comma.reading, 'ふったら、');
  assert.equal(parseToken('は').key, undefined, 'partikel hiragana bukan kotoba');
});

test('materi bab: sebagian besar kotoba bab ditemukan di kamus', () => {
  const mats = getMinnaBabMaterials();
  for (const m of mats) {
    assert.ok(m.kotobaIds.length >= 10, `Bab ${m.lesson.bab} hanya ${m.kotobaIds.length} kotoba`);
    for (const id of m.kotobaIds) assert.ok(KOTOBA_DATABASE[id], `ID ${id} tidak ada`);
  }
});

test('kurikulum resmi: Minna I = Bab 1–25, Minna II = Bab 26–50, satu deck per bab', () => {
  const n5 = minnaBook('book_minna_n5');
  const n4 = minnaBook('book_minna_n4');
  assert.deepEqual(n5.chapters.map(c => c.chapterNumber), Array.from({ length: 25 }, (_, i) => i + 1));
  assert.deepEqual(n4.chapters.map(c => c.chapterNumber), Array.from({ length: 25 }, (_, i) => i + 26));
  const bab6 = n5.chapters[5];
  assert.equal(bab6.id, minnaChapterId(6));
  // Bab 6 memuat pola を dan kotoba 食べる.
  assert.ok(bab6.items.some(i => i.category === 'bunpou' && i.id === 'bp_n5_117'));
  const taberu = bab6.items.filter(i => i.category === 'kotoba').map(i => KOTOBA_DATABASE[i.id]?.word);
  assert.ok(taberu.includes('食べる'));
});

test('deck bab resmi & salinannya: tepat bab itu, urut sesuai buku', () => {
  const book = minnaBook('book_minna_n5');
  const ch = book.chapters[3]; // Bab 4
  const virtualDeck = chapterToUserDeck(ch, book);
  assert.deepEqual(selectBabsForDeck(virtualDeck), [4]);

  const { clonedDeck } = cloneChapterToUserDecks(ch, book, []);
  assert.deepEqual(selectBabsForDeck(clonedDeck), [4]);

  // Salinan lama tanpa sourceChapterId tetap dikenali dari isinya.
  const legacy: UserDeck = { ...clonedDeck, sourceChapterId: undefined, id: 'deck_lama' };
  assert.deepEqual(selectBabsForDeck(legacy), [4]);

  const total = MINNA_LESSONS[3].sentences.length;
  assert.equal(countBabSentencesForDeck(virtualDeck), total);
  const ex = buildBabSentenceExercises({ deck: virtualDeck, rng: seeded() });
  assert.equal(ex.length, total);
  assert.ok(ex.every(e => e.bab === 4));
});

test('kotoba ikut deck: slot diisi kotoba yang ada di deck', () => {
  const book = minnaBook('book_minna_n5');
  const bab6 = book.chapters[5];
  const deck = chapterToUserDeck(bab6, book);
  // Buang semua kotoba makanan kecuali パン → kalimat "毎朝 {food} を 食べます" harus memakai パン.
  const breadId = deck.items.find(i => i.category === 'kotoba' && KOTOBA_DATABASE[i.id]?.word === 'パン')!.id;
  const foodWords = new Set(['卵', '果物', '野菜', 'ご飯']);
  const trimmed: UserDeck = {
    ...deck,
    items: deck.items.filter(i => !(i.category === 'kotoba' && foodWords.has(KOTOBA_DATABASE[i.id]?.word || ''))),
  };
  assert.ok(trimmed.items.some(i => i.id === breadId));
  for (let seed = 1; seed <= 5; seed++) {
    const [first] = buildBabSentenceExercises({ deck: trimmed, count: 1, rng: seeded(seed) });
    assert.match(first.targetSentenceJp, /パンを食べます/);
  }
});

test('urut per bab: deck gabungan beberapa bab menghasilkan soal Bab kecil → besar', () => {
  const book = minnaBook('book_minna_n5');
  const items = [book.chapters[9], book.chapters[1], book.chapters[4]].flatMap(c => c.items);
  const deck: UserDeck = {
    id: 'deck_campur', title: 'Campur', type: 'mixed', createdAt: '', updatedAt: '', items,
  };
  assert.deepEqual(selectBabsForDeck(deck), [2, 5, 10]);
  const ex = buildBabSentenceExercises({ deck, count: 9, rng: seeded() });
  assert.equal(ex.length, 9);
  const babs = ex.map(e => e.bab!);
  assert.deepEqual(babs, [...babs].sort((a, b) => a - b), 'soal harus urut per bab');
  assert.deepEqual([...new Set(babs)], [2, 5, 10]);
});

test('soal: susunan benar diterima, pengecoh memberi penjelasan, ketik manual diterima', () => {
  const book = minnaBook('book_minna_n5');
  const deck = chapterToUserDeck(book.chapters[0], book);
  for (const ex of buildBabSentenceExercises({ deck, rng: seeded(3) })) {
    const ok = validateSentenceSubmission(ex, ex.validSequences[0]);
    assert.equal(ok.isCorrect, true, ex.targetSentenceJp);
    assert.equal(validateSentenceTextSubmission(ex, ex.targetSentenceJp).isCorrect, true);
    assert.ok(!/\{\w+\}/.test(ex.promptMeaningId), `arti masih bersisa slot: ${ex.promptMeaningId}`);
    assert.ok(/^[A-Z"]/.test(ex.promptMeaningId), `arti diawali huruf besar: ${ex.promptMeaningId}`);

    const distractor = ex.availableTiles.find(t => t.isDistractor);
    if (distractor) {
      const withWrong = [...ex.validSequences[0].slice(0, -1), distractor.id];
      const bad = validateSentenceSubmission(ex, withWrong);
      assert.equal(bad.isCorrect, false);
      assert.equal(bad.pedagogicalAdvice, distractor.hint);
    }
  }
});

test('Dungeon Kuil Tata Bahasa memakai bank kalimat bab untuk deck bab', () => {
  const book = minnaBook('book_minna_n4');
  const { clonedDeck } = cloneChapterToUserDecks(book.chapters[11], book, []); // Bab 37
  const payload = generateDungeonSession(
    { type: 'sakubun', levelCategory: 'all', floorCount: 6, mode: 'standard', deckId: clonedDeck.id, sourceType: 'deck' },
    [clonedDeck]
  );
  assert.equal(payload.sakubunExercises?.length, 6);
  assert.ok(payload.sakubunExercises!.every(e => e.bab === 37));
});
