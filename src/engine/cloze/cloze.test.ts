// Jalankan: npm test   (node:test + tsx; memakai data dokkai nyata)
import test from 'node:test';
import assert from 'node:assert/strict';
import { chunkSentence, contentWords, isMeaningfulChunk } from './chunker';
import {
  buildDokkaiExercise, buildExerciseById, buildSentenceExercise, countAvailable, getDokkaiClozePool,
  getSentencePool, pickDokkaiExercises, pickSentenceExercises, SENTENCE_BLANKS, DOKKAI_DISTRACTORS,
} from './builder';
import { autoPlace, clearBlank, emptyPlacements, gradePlacements, isComplete, placeWord, remainingWords } from './board';
import type { ClozeExercise } from './types';

const rebuild = (ex: ClozeExercise) => ex.segments.map(s => s.text).join('');

test('pemotong: gabungan potongan = kalimat asli, partikel menempel pada kata isi', () => {
  const s = '私は毎朝コーヒーを飲んでから学校へ行きます。';
  const c = chunkSentence(s);
  assert.equal(c.join(''), s);
  assert.deepEqual(c, ['私は', '毎朝', 'コーヒーを', '飲んでから', '学校へ', '行きます。']);
});

test('pemotong: tanda kurung dan awalan お tidak memecah kata', () => {
  const s = 'お茶を「おいしい」と言いました。';
  const c = chunkSentence(s);
  assert.equal(c.join(''), s);
  assert.ok(c.includes('お茶を'), c.join('|'));
  assert.ok(c.every(x => !/^[」。、]+$/.test(x)), c.join('|'));
});

test('pemotong: tanda baca saja bukan potongan bermakna', () => {
  assert.equal(isMeaningfulChunk('。'), false);
  assert.equal(isMeaningfulChunk('学校へ'), true);
});

test('kata isi bacaan: berkanji/katakana, posisi cocok dengan teks', () => {
  const t = '村の集会所でコーヒーを飲む。';
  const w = contentWords(t);
  assert.ok(w.length >= 2);
  for (const x of w) assert.equal(t.slice(x.start, x.end), x.text);
});

test('kolam kalimat: cukup besar, tiap kalimat utuh dan layak dilubangi', () => {
  const pool = getSentencePool();
  assert.ok(pool.length > 100, `kalimat ${pool.length}`);
  const ids = new Set<string>();
  for (const s of pool) {
    assert.ok(!ids.has(s.id)); ids.add(s.id);
    assert.equal(s.chunks.join(''), s.text);
    assert.ok(s.chunks.length >= SENTENCE_BLANKS + 3 && s.chunks.length <= 14, s.text);
  }
  const avail = countAvailable('sentence');
  assert.ok(avail.N5_N4 + avail.N3 + avail.N2 + avail.N1 === avail.ALL);
});

test('kalimat rumpang: 4 lubang berurutan di tengah, kalimat tetap utuh, bank = 4 kata', () => {
  for (const s of getSentencePool().slice(0, 150)) {
    const ex = buildSentenceExercise(s, 7);
    assert.equal(rebuild(ex), s.text);
    assert.equal(ex.answers.length, SENTENCE_BLANKS);
    assert.equal(ex.bank.length, SENTENCE_BLANKS);
    const blanks = ex.segments.map((g, i) => (g.blank !== undefined ? i : -1)).filter(i => i >= 0);
    assert.equal(blanks.length, SENTENCE_BLANKS);
    // berurutan (hanya spasi yang boleh terselip di antara dua rumpang)
    for (let k = 1; k < blanks.length; k++) {
      const between = ex.segments.slice(blanks[k - 1] + 1, blanks[k]).map(g => g.text).join('');
      assert.equal(between.trim(), '', 'berurutan');
    }
    assert.ok(ex.answers.every(a => a === a.trim() && a.length > 0));
    assert.ok(blanks[0] >= 1 && blanks[SENTENCE_BLANKS - 1] <= ex.segments.length - 2, 'ada teks di depan & belakang');
    assert.deepEqual(ex.bank.map(w => w.text).sort(), [...ex.answers].sort());
    assert.notDeepEqual(ex.bank.map(w => w.text), ex.answers, 'urutan bank bukan urutan jawaban');
  }
});

test('bacaan rumpang: teks utuh, rumpang tersebar, pengecoh bukan jawaban', () => {
  const pool = getDokkaiClozePool();
  assert.ok(pool.length >= 20, `bacaan ${pool.length}`);
  for (const p of pool) {
    const ex = buildDokkaiExercise(p, 11);
    assert.equal(rebuild(ex), p.text.replace(/\r/g, '').trim());
    assert.ok(ex.answers.length >= 4 && ex.answers.length <= 8, `${p.id}: ${ex.answers.length}`);
    assert.equal(new Set(ex.answers).size, ex.answers.length, 'jawaban unik');
    assert.equal(ex.bank.length, ex.answers.length + DOKKAI_DISTRACTORS, p.id);
    const decoys = [...ex.bank.map(w => w.text)];
    for (const a of ex.answers) decoys.splice(decoys.indexOf(a), 1);
    for (const d of decoys) assert.ok(!ex.answers.includes(d), `pengecoh sama dengan jawaban: ${d}`);
  }
});

test('deterministik: id + seed yang sama = soal identik; seed beda = beda', () => {
  const a = pickSentenceExercises({ count: 5, seed: 123 });
  const b = pickSentenceExercises({ count: 5, seed: 123 });
  assert.deepEqual(a, b);
  assert.equal(a.length, 5);
  assert.equal(new Set(a.map(x => x.passageId)).size, 5, 'bacaan berbeda tiap soal');
  const c = pickSentenceExercises({ count: 5, seed: 124 });
  assert.notDeepEqual(a.map(x => x.id), c.map(x => x.id));
  for (const ex of [...a, ...pickDokkaiExercises({ count: 3, seed: 5 })]) {
    assert.deepEqual(buildExerciseById(ex.id, ex === a[0] ? 123 : 5) !== null, true);
  }
  assert.deepEqual(buildExerciseById(a[0].id, 123), a[0]);
  assert.equal(buildExerciseById('sentence:tidak-ada#0', 1), null);
});

test('filter level', () => {
  for (const ex of pickSentenceExercises({ count: 4, seed: 9, level: 'N3' })) assert.equal(ex.level, 'N3');
  for (const ex of pickDokkaiExercises({ count: 2, seed: 9, level: 'N5_N4' })) assert.ok(['N5', 'N4'].includes(ex.level));
});

test('papan: taruh, pindah, tukar, kembalikan, ketuk-otomatis', () => {
  const ex = pickSentenceExercises({ count: 1, seed: 3 })[0];
  let p = emptyPlacements(ex);
  assert.equal(p.length, 4);
  const [w0, w1, w2] = ex.bank;
  p = placeWord(p, w0.id, 2);
  assert.equal(p[2], w0.id);
  p = placeWord(p, w0.id, 0); // pindah, tidak menggandakan
  assert.deepEqual(p, [w0.id, null, null, null]);
  p = placeWord(p, w1.id, 0); // menimpa dari bank: w0 kembali ke bank
  assert.deepEqual(p, [w1.id, null, null, null]);
  assert.ok(remainingWords(ex, p).some(w => w.id === w0.id));
  p = placeWord(p, w0.id, 3);
  p = placeWord(p, w0.id, 0); // tukar antar-rumpang
  assert.equal(p[0], w0.id);
  assert.equal(p[3], w1.id);
  p = clearBlank(p, 0);
  assert.equal(p[0], null);
  p = autoPlace(p, w2.id);
  assert.equal(p[0], w2.id);
  assert.equal(autoPlace(p, w2.id), p, 'kata yang sudah ditaruh diabaikan');
});

test('penilaian: benar/salah per rumpang, kata kembar saling menggantikan', () => {
  const ex = pickSentenceExercises({ count: 1, seed: 4 })[0];
  const byAnswer = ex.answers.map(a => ex.bank.find(w => w.text === a)!.id);
  let p = emptyPlacements(ex);
  assert.equal(gradePlacements(ex, p).complete, false);
  byAnswer.forEach((id, i) => { p = placeWord(p, id, i); });
  const g = gradePlacements(ex, p);
  assert.ok(isComplete(p) && g.perfect && g.correct === 4);
  // tukar dua jawaban -> dua salah (kecuali teksnya kebetulan sama)
  const swapped = [p[1], p[0], p[2], p[3]];
  const g2 = gradePlacements(ex, swapped);
  if (ex.answers[0] !== ex.answers[1]) assert.equal(g2.correct, 2);
});
