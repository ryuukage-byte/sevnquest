import test from 'node:test';
import assert from 'node:assert/strict';
import '../../data/kanjiQuestions'; // pasang bank soal (di aplikasi: ensureFullData)
import '../../data/bunpouQuestions';
import type { ItemMasteryRecord } from '../../types/content';
import type { PlayerStats } from '../../types/rpg';
import { recordItemInteraction } from '../../utils/mastery';
import { KOTOBA_DATABASE } from '../../data/kotoba';
import { KANJI_DATABASE } from '../../data/kanji';
import { BUNPOU_DATABASE } from '../../data/bunpou';
import { createDefaultBookmarkDeck, toggleBookmarkItem } from '../../utils/decks';
import { meetsLearnThreshold } from './learned';
import { getFusionPatternForBunpou } from './bunpouEngines';
import {
  applyRecallAnswer, buildDailyRecallPlan, buildWeeklyRecallPlan, collectLearnedMaterials, currentWeeklyOpening,
  ensureRecallPlan, isWeeklyStartWindow, mergeRecallPlans, planProgress, skillsFor, type RecallPlanState,
} from './plan';
import { materializePlanQuestion } from './skillQuestions';

type Mastery = Record<string, ItemMasteryRecord>;
const DAY = 86400000;

function practise(m: Mastery, id: string, cat: 'kotoba' | 'kanji' | 'bunpou', writing: number, flash: number): Mastery {
  let r = m[id];
  // Event identik dalam 3 dtk di-dedupe: bedakan lewat sumber.
  for (let i = 0; i < writing; i++) r = recordItemInteraction(r, id, cat, 'writing', true, `w${i}`);
  for (let i = 0; i < flash; i++) r = recordItemInteraction(r, id, cat, 'flashcard', true, `f${i}`);
  return { ...m, [id]: r };
}

const kanjiWord = Object.values(KOTOBA_DATABASE).find(k => /[一-龯]/.test(k.word) && k.reading && k.wordType === 'noun' && k.jlpt === 'N5')!;
const kanaWord = Object.values(KOTOBA_DATABASE).find(k => !/[一-龯]/.test(k.word) && k.jlpt === 'N5' && k.wordType === 'noun')!;
const kanji = Object.values(KANJI_DATABASE).find(k => k.jlpt === 'N5' && k.onyomi?.length)!;
const pattern = Object.values(BUNPOU_DATABASE).find(b => getFusionPatternForBunpou(b.id) && getFusionPatternForBunpou(b.id)!.requiredConjugation !== 'jisho' && b.examples?.length)!;

const stats = (m: Mastery, extra: Partial<PlayerStats> = {}) =>
  ({ itemMastery: m, userDecks: [createDefaultBookmarkDeck()], ...extra }) as PlayerStats;

test('ambang dipelajari: 7x menulis DAN 7x flashcard (kotoba/kanji); ditandai selalu dihitung', () => {
  const six = practise({}, kanjiWord.id, 'kotoba', 6, 7);
  assert.equal(meetsLearnThreshold(six[kanjiWord.id]), false);
  assert.equal(collectLearnedMaterials(stats(six)).length, 0);

  const seven = practise({}, kanjiWord.id, 'kotoba', 7, 7);
  assert.equal(meetsLearnThreshold(seven[kanjiWord.id]), true);
  assert.ok(seven[kanjiWord.id].learnedAt, 'waktu mulai dipelajari dicap');

  const marked = toggleBookmarkItem(undefined, kanaWord.id, 'kotoba').userDecks;
  const mats = collectLearnedMaterials({ itemMastery: {}, userDecks: marked });
  assert.deepEqual(mats.map(m => m.itemId), [kanaWord.id], 'ditandai tanpa latihan tetap masuk');
});

test('jenis soal: kotoba berkanji 4 soal, kotoba kana tanpa yomikata, kanji 4 soal', () => {
  assert.deepEqual(skillsFor('kotoba', kanjiWord.id), ['writing', 'produce', 'reading', 'meaning']);
  assert.deepEqual(skillsFor('kotoba', kanaWord.id), ['writing', 'produce', 'meaning']);
  assert.deepEqual(skillsFor('kanji', kanji.id), ['writing', 'produce', 'reading', 'meaning']);
  assert.ok(skillsFor('bunpou', pattern.id).includes('conjugation'));
  assert.ok(!skillsFor('bunpou', pattern.id).includes('sentence'), 'kalimat hanya untuk pola minggu ini');
});

test('harian: materi hari ini menunggu besok; besok dapat paket 4 soal + konjugasi', () => {
  const m = practise({}, kanjiWord.id, 'kotoba', 7, 7);
  const today = buildDailyRecallPlan(stats(m), new Date());
  assert.equal(today.counts.fresh, 0, 'baru memenuhi syarat hari ini -> belum diuji');

  const tomorrow = buildDailyRecallPlan(stats(m), new Date(Date.now() + DAY));
  const mine = tomorrow.plan.questions.filter(q => q.itemId === kanjiWord.id);
  assert.deepEqual(mine.map(q => q.skill).sort(), ['meaning', 'produce', 'reading', 'writing']);
  assert.ok(mine.every(q => q.pool === 'fresh'));
  assert.ok(tomorrow.plan.questions.some(q => q.skill === 'conjugation'), 'konjugasi selalu ada');
  // urutan paket: menulis dulu (ingatan murni), arti terakhir (soal arti menampilkan katanya)
  assert.equal(mine[0].skill, 'writing');
  assert.equal(mine[mine.length - 1].skill, 'meaning');
});

test('harian: dua soal materi yang sama tidak berdampingan bila ada soal lain', () => {
  const other = Object.values(KOTOBA_DATABASE).find(k => k.id !== kanjiWord.id && /[一-龯]/.test(k.word) && k.jlpt === 'N5')!;
  let m = practise({}, kanjiWord.id, 'kotoba', 7, 7);
  m = practise(m, other.id, 'kotoba', 7, 7);
  for (let run = 0; run < 20; run++) {
    const refs = buildDailyRecallPlan(stats(m), new Date(Date.now() + DAY)).plan.questions.map(q => q.itemId || q.key);
    for (let i = 1; i < refs.length; i++) assert.notEqual(refs[i - 1], refs[i], refs.join(','));
  }
});

test('harian: SRS dicatat sekali per materi setelah semua soalnya terjawab; besoknya masuk materi lampau', () => {
  const now = new Date(Date.now() + DAY);
  let s = ensureRecallPlan(stats(practise({}, kanjiWord.id, 'kotoba', 7, 7)), 'daily', { now });
  const plan = s.recallPlans!.daily!;
  const mine = plan.questions.filter(q => q.itemId === kanjiWord.id);
  const attemptsBefore = s.itemMastery![kanjiWord.id].attemptsCount;
  mine.forEach((q, i) => {
    s = applyRecallAnswer(s, 'daily', q, i !== 0, now);
    const rec = s.itemMastery![kanjiWord.id];
    if (i < mine.length - 1) assert.equal(rec.attemptsCount, attemptsBefore, 'belum dicatat sebelum soal terakhir');
  });
  const rec = s.itemMastery![kanjiWord.id];
  assert.equal(rec.attemptsCount, attemptsBefore + 1);
  assert.ok(rec.recallIntroducedAt);
  assert.equal(rec.skillStats?.[mine[0].skill]?.lastOk, false);
  assert.equal(rec.reviewIntervalDays, 1, 'ada yang salah -> diulang besok');
  // jawaban ganda diabaikan
  assert.equal(applyRecallAnswer(s, 'daily', mine[0], true, now), s);

  const next = buildDailyRecallPlan(s, new Date(now.getTime() + DAY));
  const again = next.plan.questions.filter(q => q.itemId === kanjiWord.id);
  assert.equal(again.length, 1, 'materi lampau: 1 soal');
  assert.equal(again[0].pool, 'past');
  assert.equal(again[0].skill, mine[0].skill, 'jenis soal yang salah diulang lebih dulu');
});

test('harian: porsi materi lampau ±30%', () => {
  // 3 kata lampau (sudah di-Recall, jatuh tempo) + 1 kata kemarin
  let m: Mastery = {};
  const words = Object.values(KOTOBA_DATABASE).filter(k => /[一-龯]/.test(k.word) && k.jlpt === 'N5').slice(0, 12);
  for (const w of words.slice(0, 8)) m = practise(m, w.id, 'kotoba', 7, 7);
  const t0 = new Date(Date.now() + DAY);
  let s = ensureRecallPlan(stats(m), 'daily', { now: t0 });
  for (const q of s.recallPlans!.daily!.questions) s = applyRecallAnswer(s, 'daily', q, false, t0);
  s = { ...s, itemMastery: practise(s.itemMastery!, words[8].id, 'kotoba', 7, 7) };
  const plan = buildDailyRecallPlan(s, new Date(t0.getTime() + 2 * DAY));
  const fresh = plan.plan.questions.filter(q => q.pool === 'fresh').length;
  const past = plan.counts.past;
  assert.equal(fresh, 4);
  assert.equal(past, Math.round((fresh * 0.3) / 0.7));
});

test('harian: soal membuat kalimat hanya untuk pola yang dipelajari 7 hari terakhir', () => {
  let m: Mastery = {};
  let r: ItemMasteryRecord | undefined;
  for (let i = 0; i < 7; i++) r = recordItemInteraction(r, pattern.id, 'bunpou', 'flashcard', true, `f${i}`);
  m[pattern.id] = r!;
  const soon = buildDailyRecallPlan(stats(m), new Date(Date.now() + DAY));
  assert.ok(soon.plan.questions.some(q => q.skill === 'sentence' && q.itemId === pattern.id));
  assert.ok(soon.plan.questions.some(q => q.skill === 'conjugation' && q.itemId === pattern.id), 'konjugasi memakai pola yang dipelajari');
  // Setelah Recall pertamanya, 9 hari kemudian pola ini bukan lagi "pola minggu ini".
  const t1 = new Date(Date.now() + DAY);
  let s = ensureRecallPlan(stats(m), 'daily', { now: t1 });
  for (const q of s.recallPlans!.daily!.questions) s = applyRecallAnswer(s, 'daily', q, true, t1);
  assert.ok(s.itemMastery![pattern.id].recallIntroducedAt);
  const late = buildDailyRecallPlan(s, new Date(Date.now() + 9 * DAY));
  assert.ok(!late.plan.questions.some(q => q.skill === 'sentence'));
  assert.ok(late.plan.questions.some(q => q.skill === 'conjugation'), 'konjugasi tetap selalu ada');
});

test('mingguan: Jumat 18.00 dibuka, ditandai didahulukan, ukuran sesuai pilihan, konjugasi ada', () => {
  const fri = new Date(2026, 11, 11, 19, 0); // Jumat 11 Des 2026 19.00
  assert.equal(fri.getDay(), 5);
  assert.equal(isWeeklyStartWindow(fri), true);
  assert.equal(isWeeklyStartWindow(new Date(2026, 11, 11, 17, 0)), false);
  assert.equal(isWeeklyStartWindow(new Date(2026, 11, 13, 23, 0)), true, 'Minggu malam masih bisa mulai');
  assert.equal(isWeeklyStartWindow(new Date(2026, 11, 15, 10, 0)), false, 'Selasa tidak');
  assert.equal(currentWeeklyOpening(new Date(2026, 11, 15, 10, 0)).getDate(), 11);

  let m: Mastery = {};
  const words = Object.values(KOTOBA_DATABASE).filter(k => k.jlpt === 'N5').slice(0, 40);
  for (const w of words) m = practise(m, w.id, 'kotoba', 7, 7);
  let decks = [createDefaultBookmarkDeck()];
  decks = toggleBookmarkItem(decks, kanji.id, 'kanji').userDecks;
  const built = buildWeeklyRecallPlan(stats(m, { userDecks: decks }), 30, fri);
  assert.equal(built.plan.questions.length, 30);
  assert.equal(built.plan.questions[0].pool === 'bookmark' || built.plan.questions.slice(0, 41).some(q => q.itemId === kanji.id), true);
  assert.ok(built.plan.questions.some(q => q.itemId === kanji.id && q.pool === 'bookmark'));
  assert.ok(built.plan.questions.some(q => q.skill === 'conjugation'));

  const s = ensureRecallPlan(stats(m), 'weekly', { now: new Date(2026, 11, 15, 10, 0), weeklySize: 50 });
  assert.equal(s.recallPlans?.weekly, undefined, 'di luar jendela tidak dibuat');
});

test('kartu soal: semua jenis bisa dirender dengan jawaban di pilihan', () => {
  for (const skill of ['meaning', 'reading', 'produce'] as const) {
    const card = materializePlanQuestion({ key: 'k', itemId: kanjiWord.id, category: 'kotoba', skill, pool: 'fresh' }, undefined);
    const q = card.sampleQuestion!;
    assert.equal(q.options.length, 4, skill);
    assert.ok(q.correctIndex >= 0);
  }
  const w = materializePlanQuestion({ key: 'k', itemId: kanjiWord.id, category: 'kotoba', skill: 'writing', pool: 'fresh' }, practise({}, kanjiWord.id, 'kotoba', 7, 7)[kanjiWord.id]);
  assert.equal(w.exerciseFormat, 'canvas');
  const kj = materializePlanQuestion({ key: 'k', itemId: kanji.id, category: 'kanji', skill: 'reading', pool: 'fresh' }, undefined);
  assert.equal(kj.sampleQuestion!.options.length, 4);
});

test('gabung rencana lokal/cloud: periode sama -> jawaban di-union', () => {
  const q = [{ key: 'a', itemId: 'x', category: 'kotoba' as const, skill: 'meaning' as const, pool: 'fresh' as const },
    { key: 'b', itemId: 'x', category: 'kotoba' as const, skill: 'reading' as const, pool: 'fresh' as const }];
  const base: RecallPlanState = { kind: 'daily', periodKey: '2026-12-10', createdAt: '', questions: q, results: {}, committed: [] };
  const merged = mergeRecallPlans({ daily: { ...base, results: { a: true } } }, { daily: { ...base, results: { b: false } } });
  assert.deepEqual(planProgress(merged!.daily).answered, 2);
  const newer = mergeRecallPlans({ daily: base }, { daily: { ...base, periodKey: '2026-12-11' } });
  assert.equal(newer!.daily!.periodKey, '2026-12-11');
});

import { buildRecallTestScenario } from './testScenario';

test('skenario data uji admin: tiap kelompok muncul / tidak muncul sesuai aturan', () => {
  const now = new Date();
  const sc = buildRecallTestScenario(now);
  const s = { itemMastery: sc.itemMastery, userDecks: sc.userDecks } as PlayerStats;
  const plan = buildDailyRecallPlan(s, now).plan;
  const ids = (pool: string) => new Set(plan.questions.filter(q => q.pool === pool).map(q => q.itemId));
  const fresh = ids('fresh');
  const recs = Object.values(sc.itemMastery);
  const learnedOn = (daysAgo: number) => recs.filter(r => {
    const d = new Date(r.learnedAt || r.lastReviewedAt);
    const ref = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo);
    return d.toDateString() === ref.toDateString();
  });
  // kemarin & terlewat (belum di-Recall) masuk materi kemarin
  for (const r of [...learnedOn(1), ...learnedOn(2)].filter(r => !r.recallIntroducedAt)) assert.ok(fresh.has(r.itemId), `${r.itemId} harus materi kemarin`);
  // hari ini & di bawah ambang tidak muncul sama sekali
  const inPlan = new Set(plan.questions.map(q => q.itemId));
  for (const r of learnedOn(0)) assert.ok(!inPlan.has(r.itemId), `${r.itemId} dipelajari hari ini`);
  const under = recs.find(r => (r.writingCount || 0) < 7)!;
  assert.ok(!inPlan.has(under.itemId));
  // kanji ditandai tanpa latihan ikut materi kemarin
  const markedOnly = sc.userDecks[0].items.find(it => !sc.itemMastery[it.id])!;
  assert.ok(fresh.has(markedOnly.id));
  // materi lampau ±30%, konjugasi & membuat kalimat ada
  assert.ok(plan.questions.some(q => q.pool === 'past'));
  assert.ok(plan.questions.some(q => q.skill === 'conjugation'));
  assert.ok(plan.questions.some(q => q.skill === 'sentence'));
  // kotoba kana tidak punya soal yomikata
  const kana = plan.questions.filter(q => q.category === 'kotoba' && q.pool === 'fresh' && !/[一-龯]/.test(KOTOBA_DATABASE[q.itemId].word));
  assert.ok(kana.length > 0 && kana.every(q => q.skill !== 'reading'));

  // Mingguan: materi ditandai didahulukan -> tetap kebagian soal walau jumlah soal paling kecil
  const small = buildWeeklyRecallPlan(s, 10, now).plan;
  for (const it of sc.userDecks[0].items) assert.ok(small.questions.some(q => q.itemId === it.id && q.pool === 'bookmark'), it.id);
  assert.equal(buildWeeklyRecallPlan(s, 100, now).plan.questions.length, 100);
});
