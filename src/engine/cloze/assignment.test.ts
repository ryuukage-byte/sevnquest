// Jalankan: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildForTeacher, exerciseToPayload, payloadToExercise, searchCloze } from './assignment';
import { gradePlacements, placeWord, emptyPlacements } from './board';
import {
  clozeFullText, gradeClozeSubmission, gradeSubmission, normalizeSettings, validateClozePayload, validateItems,
  type ClozePayload,
} from '../../lib/classroomCore';

const sample = () => {
  const c = searchCloze({ kind: 'sentence', level: 'ALL', limit: 5 }).items[0];
  return buildForTeacher(c.id)!;
};

test('snapshot: teks utuh sama dengan soal, parts = jawaban + 1, valid, muat 4 KB', () => {
  for (const kind of ['sentence', 'dokkai'] as const) {
    const items = searchCloze({ kind, level: 'ALL', limit: 60 }).items;
    assert.ok(items.length > 10, kind);
    for (const c of items) {
      const ex = buildForTeacher(c.id)!;
      assert.ok(ex, c.id);
      const p = exerciseToPayload(ex);
      assert.equal(p.parts.length, p.answers.length + 1);
      assert.equal(clozeFullText(p), ex.segments.map(s => s.text).join(''));
      assert.equal(validateClozePayload(p), null, `${c.id}: ${validateClozePayload(p)}`);
      assert.ok(new TextEncoder().encode(JSON.stringify(p)).length <= 4096, `${c.id} terlalu besar`);
      assert.ok(c.id.length <= 80, `ref_id terlalu panjang: ${c.id}`);
      assert.equal(validateItems('cloze', [{ ref_id: c.id, payload: p }]), null);
    }
  }
});

test('payload -> soal: bank sama dengan jawaban + pengecoh, urutan ikut seed, rumpang sama', () => {
  const ex = buildForTeacher(searchCloze({ kind: 'dokkai', level: 'ALL', limit: 1 }).items[0].id)!;
  const p = exerciseToPayload(ex);
  const a = payloadToExercise(p, 'x', 11);
  const b = payloadToExercise(p, 'x', 11);
  const c = payloadToExercise(p, 'x', 12);
  assert.deepEqual(a, b, 'seed sama = tampilan sama');
  assert.deepEqual(a.answers, p.answers);
  assert.deepEqual(a.bank.map(w => w.text).sort(), [...p.answers, ...(p.decoys ?? [])].sort());
  assert.equal(a.segments.map(s => s.text).join(''), clozeFullText(p));
  assert.ok(a.bank.length === c.bank.length);
});

test('menyusun jawaban di papan lalu menilai klien = nilai server (gradeClozeSubmission)', () => {
  const p = exerciseToPayload(sample());
  const ex = payloadToExercise(p, 'q', 5);
  let pl = emptyPlacements(ex);
  ex.answers.forEach((ans, i) => { pl = placeWord(pl, ex.bank.find(w => w.text === ans)!.id, i); });
  assert.ok(gradePlacements(ex, pl).perfect);
  const words = pl.map(id => ex.bank.find(w => w.id === id)!.text);
  const items = [{ position: 0, ref_id: 'a', payload: p as never }];
  assert.equal(gradeClozeSubmission(items, [{ position: 0, words }]).score, 100);
  // dua rumpang salah dari empat -> 50; jawaban kedua untuk posisi yang sama diabaikan
  const wrong = [words[0], words[1], 'salah', null];
  const r = gradeClozeSubmission(items, [{ position: 0, words: wrong }, { position: 0, words }]);
  assert.equal(r.score, 50);
  assert.deepEqual(r.itemResults[0].blanks, [true, true, false, false]);
  assert.equal(r.itemResults[0].words[3], null);
});

test('nilai gabungan dibobot per rumpang & dispatch gradeSubmission', () => {
  const four: ClozePayload = { kind: 'sentence', parts: ['', 'a', 'b', 'c', ''], answers: ['1', '2', '3', '4'] };
  const two: ClozePayload = { kind: 'dokkai', parts: ['', 'x', ''], answers: ['村', '冬'], decoys: ['雪'] };
  const items = [{ position: 0, ref_id: 'a', payload: four as never }, { position: 1, ref_id: 'b', payload: two as never }];
  const settings = normalizeSettings('cloze', {});
  const g = gradeSubmission(settings, items, [
    { position: 0, words: ['1', '2', '3', '4'] } as never,
    { position: 1, words: ['村', '雪'] } as never,
  ]);
  assert.equal(g.score, 83.33); // 5 dari 6 rumpang (sama dengan uji SQL)
  const none = gradeSubmission(settings, items, []);
  assert.equal(none.score, 0);
});

test('validasi snapshot menolak data rusak (cermin classroom_valid_cloze_payload)', () => {
  const ok: ClozePayload = { kind: 'sentence', parts: ['a', 'b'], answers: ['x'] };
  assert.equal(validateClozePayload(ok), null);
  assert.ok(validateClozePayload({ ...ok, parts: ['a'] }));
  assert.ok(validateClozePayload({ ...ok, answers: [] , parts: ['a'] }));
  assert.ok(validateClozePayload({ ...ok, kind: 'lain' }));
  assert.ok(validateClozePayload({ ...ok, answers: ['あ'.repeat(31)] }));
  assert.ok(validateClozePayload({ ...ok, decoys: ['a', 'b', 'c', 'd', 'e'] }));
  assert.ok(validateClozePayload({ kind: 'dokkai', parts: Array(10).fill(''), answers: Array(9).fill('a') }));
  assert.ok(validateClozePayload(null));
});

test('normalizeSettings cloze hanya menyimpan visibilitas hasil', () => {
  assert.deepEqual(normalizeSettings('cloze', { showResultToStudent: 'score', x: 1 }), { kind: 'cloze', showResultToStudent: 'score' });
  assert.deepEqual(normalizeSettings('cloze', null), { kind: 'cloze', showResultToStudent: 'score_and_answers' });
});
