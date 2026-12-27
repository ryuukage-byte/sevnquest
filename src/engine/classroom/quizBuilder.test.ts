import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../data/kanjiQuestions'; // pasang bank soal (di aplikasi: ensureFullData)
import '../../data/bunpouQuestions';
import {
  type AssignmentItem,
  type KanjiPayload,
  type QuizSettings,
  type WriteSettings,
  gradeQuizItem,
  gradeSubmission,
  normKana,
  normMeaning,
  normalizeSettings,
} from '../../lib/classroomCore';
import { aggregateWriteResults, buildQuiz, buildWritePlan, CHOICE_COUNT, pickDistractors } from './quizBuilder';
import { getDistractorPool } from './pool';
import { kanaSnapshot, kanjiSnapshot, kotobaSnapshot } from './snapshot';
import { KOTOBA_DATABASE } from '../../data/kotoba';
import { KANJI_DATABASE } from '../../data/kanji';

const pool = getDistractorPool();

function kotobaItems(n: number, level = 'N5'): AssignmentItem[] {
  return Object.values(KOTOBA_DATABASE)
    .filter(k => k.jlpt === level && k.word && k.meaningId)
    .slice(0, n)
    .map((k, i) => ({ position: i, ...kotobaSnapshot(k) }));
}

function kanjiItems(n: number, level = 'N5'): AssignmentItem[] {
  return Object.values(KANJI_DATABASE)
    .filter(k => k.jlpt === level && k.strokeCount > 0)
    .slice(0, n)
    .map((k, i) => ({ position: i, ...kanjiSnapshot(k) }));
}

test('pool pengecoh terisi dari kamus', () => {
  assert.ok(pool.kotoba.length > 1000);
  assert.ok(pool.kanji.length > 500);
  assert.equal(getDistractorPool(), pool, 'di-cache');
});

test('buildQuiz deterministik untuk seed yang sama, berbeda untuk seed lain', () => {
  const items = kotobaItems(20);
  const settings = normalizeSettings('kotoba_quiz', { directions: ['jp_id', 'id_jp', 'kanji_reading'] }) as QuizSettings;
  const a = buildQuiz({ seed: 12345, settings, items, pool });
  const b = buildQuiz({ seed: 12345, settings, items, pool });
  assert.deepEqual(a, b);
  const c = buildQuiz({ seed: 54321, settings, items, pool });
  assert.notDeepEqual(a.map(q => q.position), c.map(q => q.position));
  assert.deepEqual(a.map(q => q.position).sort((x, y) => x - y), items.map(i => i.position), 'semua item muncul tepat sekali');
});

test('pilihan ganda: 4 pilihan unik, tepat satu yang dinilai benar oleh aturan server', () => {
  for (const [kind, items] of [['kotoba_quiz', kotobaItems(40)], ['kanji_quiz', kanjiItems(40)]] as const) {
    const settings = normalizeSettings(kind, { directions: ['jp_id', 'id_jp', 'kanji_reading'] }) as QuizSettings;
    for (const seed of [1, 2, 3]) {
      const qs = buildQuiz({ seed, settings, items, pool });
      for (const q of qs) {
        const item = items.find(i => i.position === q.position)!;
        assert.ok(settings.directions.includes(q.dir), 'arah dari pengaturan');
        assert.ok(q.choices, 'mode pilihan');
        assert.equal(q.choices!.length, CHOICE_COUNT, `${kind} ${q.dir} ${q.prompt}: ${q.choices}`);
        const keys = q.choices!.map(c => (q.dir === 'jp_id' ? normMeaning(c) : normKana(c)));
        assert.equal(new Set(keys).size, keys.length, `pilihan kembar: ${q.choices}`);
        const correct = q.choices!.filter(c => gradeQuizItem(kind, item.payload, q.dir, c));
        assert.equal(correct.length, 1, `${kind} ${q.dir} ${q.prompt}: benar=${correct}`);
        assert.ok(gradeQuizItem(kind, item.payload, q.dir, q.expected));
      }
    }
  }
});

test('menjawab semua dengan expected menghasilkan nilai 100 (klien = server)', () => {
  const items = kanjiItems(15, 'N4');
  const settings = normalizeSettings('kanji_quiz', { directions: ['jp_id', 'id_jp', 'kanji_reading'] }) as QuizSettings;
  const qs = buildQuiz({ seed: 777, settings, items, pool });
  const r = gradeSubmission(settings, items, qs.map(q => ({ position: q.position, dir: q.dir, answer: q.expected })));
  assert.equal(r.score, 100);
});

test('mode ketik: tanpa pilihan, kecuali kanji "Apa bahasa Jepangnya?"', () => {
  const settings = normalizeSettings('kanji_quiz', { directions: ['id_jp', 'kanji_reading'], answerMode: 'typed' }) as QuizSettings;
  const qs = buildQuiz({ seed: 5, settings, items: kanjiItems(12), pool });
  for (const q of qs) {
    if (q.dir === 'id_jp') assert.equal(q.answerMode, 'choice');
    else { assert.equal(q.answerMode, 'typed'); assert.equal(q.choices, null); }
  }
});

test('kosakata kana saja dengan hanya arah bacaan tetap memakai arah yang diizinkan', () => {
  const settings = normalizeSettings('kotoba_quiz', { directions: ['kanji_reading'] }) as QuizSettings;
  const items: AssignmentItem[] = [{ position: 0, ref_id: 'x', payload: { word: 'コーヒー', reading: 'コーヒー', meaningId: 'kopi', jlpt: 'N5' } }];
  const [q] = buildQuiz({ seed: 1, settings, items, pool });
  assert.equal(q.dir, 'kanji_reading');
  assert.ok(gradeQuizItem('kotoba_quiz', items[0].payload, q.dir, q.expected));
});

test('pengecoh tidak berisi sinonim yang juga benar', () => {
  const item: AssignmentItem = { position: 0, ref_id: 'self', payload: { word: '食べる', reading: 'たべる', meaningId: 'makan', jlpt: 'N5' } };
  const fakePool = {
    kotoba: [
      { ref_id: 'a', payload: { word: '食う', reading: 'くう', meaningId: 'Makan (kasar)', jlpt: 'N5' } },
      { ref_id: 'b', payload: { word: '飲む', reading: 'のむ', meaningId: 'minum', jlpt: 'N5' } },
      { ref_id: 'self', payload: { word: '食べる', reading: 'たべる', meaningId: 'makan', jlpt: 'N5' } },
    ],
    kanji: [],
  };
  let i = 0;
  const rng = () => ((i++ * 0.37) % 1);
  const d = pickDistractors('kotoba_quiz', item, 'jp_id', 'makan', fakePool, rng);
  assert.deepEqual(d, ['minum']);
});

test('rencana menulis dan agregasi hasil', () => {
  const items: AssignmentItem[] = [
    { position: 0, ref_id: 'k1', payload: { character: '口', meaningId: 'mulut', strokeCount: 3 } },
    { position: 1, ref_id: 'k2', payload: { character: '日', meaningId: 'hari', strokeCount: 4 } },
  ];
  const settings = normalizeSettings('kanji_write', { repetitions: 2 }) as WriteSettings;
  const plan = buildWritePlan(9, settings, items);
  assert.equal(plan.length, 4);
  assert.deepEqual(buildWritePlan(9, settings, items), plan);
  assert.equal(plan[0].position, plan[1].position, 'pengulangan berurutan');
  assert.deepEqual([plan[0].rep, plan[1].rep], [1, 2]);

  const answers = aggregateWriteResults(plan, [
    { position: 0, mistakes: 1, completed: true, ms: 1000 },
    { position: 0, mistakes: 2, completed: true, ms: 1500 },
    { position: 1, mistakes: 0, completed: true },
    { position: 9, mistakes: 50, completed: true }, // posisi asing diabaikan
  ]);
  assert.deepEqual(answers, [
    { position: 0, mistakes: 3, completed: true, ms: 2500 },
    { position: 1, mistakes: 0, completed: false, ms: 0 },
  ]);
  // 口: 1 - 3/(3*2*2) = 0.75 ; 日: belum selesai semua pengulangan -> 0
  assert.equal(gradeSubmission(settings, items, answers).score, 37.5);
});

test('snapshot kana memakai jumlah goresan yang diberikan', () => {
  const s = kanaSnapshot('あ', 3);
  assert.equal(s.ref_id, 'kana:あ');
  assert.equal((s.payload as KanjiPayload).strokeCount, 3);
  assert.match(s.payload.meaningId, /Hiragana "a"/);
  assert.match(kanaSnapshot('ア', 2).payload.meaningId, /Katakana/);
});

test('snapshot kamus cukup kecil untuk batas 2 KB server', () => {
  const enc = new TextEncoder();
  let max = 0;
  for (const k of Object.values(KOTOBA_DATABASE)) max = Math.max(max, enc.encode(JSON.stringify(kotobaSnapshot(k).payload)).length);
  for (const k of Object.values(KANJI_DATABASE)) max = Math.max(max, enc.encode(JSON.stringify(kanjiSnapshot(k).payload)).length);
  assert.ok(max <= 2048, `payload terbesar ${max} byte`);
});

test('tugas kustom: rencana per langkah, menulis kata utuh, nilai klien = server', async () => {
  const { buildCustomPlan } = await import('./quizBuilder');
  const { normalizeCustom, gradeSubmission } = await import('../../lib/classroomCore');
  const settings = normalizeCustom({ content: 'kotoba', steps: [{ type: 'study' }, { type: 'write', repetitions: 2 }, { type: 'quiz', directions: ['jp_id'] }] });
  const items: AssignmentItem[] = [
    { position: 0, ref_id: 'w1', payload: { word: '食べ物', reading: 'たべもの', meaningId: 'makanan', jlpt: 'N5', writeStrokes: 20 } as never },
    { position: 1, ref_id: 'w2', payload: { word: '水', reading: 'みず', meaningId: 'air', jlpt: 'N5', writeStrokes: 4 } as never },
  ];
  const plan = buildCustomPlan(11, settings, items, pool);
  assert.deepEqual(buildCustomPlan(11, settings, items, pool), plan, 'deterministik');
  assert.deepEqual(plan.map(p => p.type), ['study', 'write', 'quiz']);
  const write = plan[1];
  assert.ok(write.type === 'write');
  assert.equal(write.plan.length, 2 * 2, 'satu langkah per kata per ulangan');
  const word = write.plan.filter(s => s.position === 0);
  assert.deepEqual(word.map(s => s.character), ['食べ物', '食べ物'], 'kata utuh, diulang');
  assert.deepEqual(word.map(s => s.charCount), [3, 3]);

  const writeAnswers = aggregateWriteResults(write.plan, write.plan.map(s => ({ position: s.position, mistakes: s.character === '食べ物' ? 1 : 0, completed: true })))
    .map(a => ({ ...a, step: 1 }));
  assert.equal(writeAnswers.find(a => a.position === 0)!.mistakes, 2);
  const quiz = plan[2];
  assert.ok(quiz.type === 'quiz');
  const quizAnswers = quiz.questions.map(q => ({ step: 2, position: q.position, dir: q.dir, answer: q.expected }));
  // menulis: 食べ物 1 - 2/(20*2*2) = 0.975, 水 1 -> 0.9875 ; kuis 1 -> rata-rata 0.99375
  assert.equal(gradeSubmission(settings, items, [...writeAnswers, ...quizAnswers]).score, 99.38);
});
