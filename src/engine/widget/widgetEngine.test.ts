import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { KotobaItem } from '../../types/content';
import {
  DEFAULT_WIDGET_SETTINGS, STORAGE_KEY_WIDGETS, buildTodayTasks, loadWidgetSettings, normalizeWidgetSettings,
  pickDailyWords, saveWidgetSettings,
} from './widgetEngine';

const mk = (i: number, jlpt: string): KotobaItem => ({
  id: `k${i}`, word: `語${i}`, reading: `ご${i}`, meaningId: `arti ${i}`, meaningEn: '', meaningJa: '', jlpt,
  wordType: 'noun', kanjiComponents: [],
});
const DB: Record<string, KotobaItem> = {};
for (let i = 0; i < 40; i++) DB[`k${i}`] = mk(i, i < 20 ? 'N5' : 'N4');

test('normalizeWidgetSettings: data rusak jadi default, nilai di luar batas dijepit', () => {
  assert.deepEqual(normalizeWidgetSettings(null), DEFAULT_WIDGET_SETTINGS);
  assert.deepEqual(normalizeWidgetSettings('x'), DEFAULT_WIDGET_SETTINGS);
  const s = normalizeWidgetSettings({ wordCount: 99, level: 'N9', enabled: { tugas: false, kosakata: 'ya' }, showMeaning: false });
  assert.equal(s.wordCount, 5);
  assert.equal(s.level, 'auto');
  assert.equal(s.enabled.tugas, false);
  assert.equal(s.enabled.kosakata, true);
  assert.equal(s.showMeaning, false);
  assert.equal(normalizeWidgetSettings({ wordCount: -3 }).wordCount, 1);
});

test('simpan & muat pengaturan lewat storage', () => {
  const mem: Record<string, string> = {};
  const storage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; } };
  const s = normalizeWidgetSettings({ wordCount: 2, level: 'N4' });
  saveWidgetSettings(s, storage);
  assert.ok(mem[STORAGE_KEY_WIDGETS]);
  assert.deepEqual(loadWidgetSettings(storage), s);
  assert.deepEqual(loadWidgetSettings({ getItem: () => '{rusak' }), DEFAULT_WIDGET_SETTINGS);
});

test('pickDailyWords: stabil per tanggal, berganti antar hari, tanpa duplikat, sesuai level', () => {
  const stats = { guidedPlan: undefined, targetJlpt: undefined };
  const a = pickDailyWords(stats, { level: 'N5', wordCount: 5 }, '2026-12-16', DB);
  const b = pickDailyWords(stats, { level: 'N5', wordCount: 5 }, '2026-12-16', DB);
  assert.deepEqual(a.words.map(w => w.id), b.words.map(w => w.id));
  assert.equal(new Set(a.words.map(w => w.id)).size, 5);
  assert.ok(a.words.every(w => w.jlpt === 'N5'));
  const days = new Set<string>();
  for (let d = 1; d <= 10; d++) days.add(pickDailyWords(stats, { level: 'N5', wordCount: 1 }, `2026-12-${String(d).padStart(2, '0')}`, DB).words[0].id);
  assert.ok(days.size > 3, 'kata harian harus bervariasi');
});

test('pickDailyWords: auto memakai level target; kolam kecil tidak menduplikasi', () => {
  const r = pickDailyWords({ guidedPlan: undefined, targetJlpt: 'N4' }, { level: 'auto', wordCount: 3 }, '2026-12-16', DB);
  assert.ok(r.words.every(w => w.jlpt === 'N4'));
  const tiny = { a: mk(1, 'N1'), b: mk(2, 'N1') };
  const t = pickDailyWords({ guidedPlan: undefined }, { level: 'N1', wordCount: 5 }, '2026-12-16', tiny);
  assert.equal(t.words.length, 2);
  assert.equal(pickDailyWords({ guidedPlan: undefined }, { level: 'N2', wordCount: 3 }, '2026-12-16', tiny).words.length, 0);
});

const plan = (date: string) => ({
  version: 1, status: 'active', startDate: date,
  today: { date, kotoba: ['k3', 'k4', 'zzz'], kanji: [], bunpou: [], carried: [], recallTarget: 4, claimed: {} },
}) as never;

test('pickDailyWords: level auto + rencana aktif memakai kata rencana (abaikan id tak dikenal)', () => {
  const r = pickDailyWords({ guidedPlan: plan('2026-12-16') }, { level: 'auto', wordCount: 5 }, '2026-12-16', DB);
  assert.equal(r.source, 'rencana');
  assert.deepEqual(r.words.map(w => w.id), ['k3', 'k4']);
  // level dipilih manual → abaikan rencana
  assert.equal(pickDailyWords({ guidedPlan: plan('2026-12-16') }, { level: 'N5', wordCount: 2 }, '2026-12-16', DB).source, 'level');
  // rencana kedaluwarsa (tanggal lain) → jatuh ke level
  assert.equal(pickDailyWords({ guidedPlan: plan('2026-12-15') }, { level: 'auto', wordCount: 2 }, '2026-12-16', DB).source, 'level');
});

test('buildTodayTasks: tanpa rencana hanya Recall; tanpa soal Recall kosong', () => {
  const none = buildTodayTasks({}, { dailyTotal: 0, dailyRemaining: 0 }, '2026-12-16');
  assert.equal(none.totalCount, 0);
  assert.equal(none.hasPlan, false);
  const r = buildTodayTasks({}, { dailyTotal: 10, dailyRemaining: 4 }, '2026-12-16');
  assert.equal(r.tasks.length, 1);
  assert.deepEqual([r.tasks[0].done, r.tasks[0].total, r.tasks[0].complete], [6, 10, false]);
  assert.equal(buildTodayTasks({}, { dailyTotal: 5, dailyRemaining: 0 }, '2026-12-16').doneCount, 1);
});

test('buildTodayTasks: rencana aktif menurunkan misi dari mastery, Recall tidak dobel', () => {
  const t = buildTodayTasks({ guidedPlan: plan('2026-12-16'), itemMastery: {} }, { dailyTotal: 4, dailyRemaining: 4 }, '2026-12-16');
  assert.equal(t.hasPlan, true);
  assert.deepEqual(t.tasks.map(x => x.key), ['kotoba', 'recall']);
  assert.equal(t.tasks.filter(x => x.key === 'recall').length, 1);
  assert.equal(t.tasks[0].total, 3);
});

import { buildWidgetSnapshot } from './widgetSnapshot';

test('buildWidgetSnapshot: hormati pengaturan, kata dari db, tugas dari rencana', () => {
  const settings = normalizeWidgetSettings({ wordCount: 2, level: 'N5', enabled: { streak: false } });
  const snap = buildWidgetSnapshot(
    { guidedPlan: undefined, targetJlpt: undefined, streakDays: 7, totalExp: 1234.6, level: 3 } as never,
    settings, { dailyTotal: 10, dailyRemaining: 4 }, '2026-12-16', DB,
  );
  assert.equal(snap.v, 1);
  assert.equal(snap.date, '2026-12-16');
  assert.equal(snap.words.length, 2);
  assert.deepEqual(Object.keys(snap.words[0]).sort(), ['m', 'r', 'w']);
  assert.deepEqual(snap.show, { kosakata: true, tugas: true, streak: false });
  assert.deepEqual([snap.streak, snap.exp, snap.level], [7, 1235, 3]);
  assert.deepEqual(snap.tasks, [{ l: 'Recall Memori', d: 6, t: 10 }]);
  assert.deepEqual([snap.taskDone, snap.taskTotal], [0, 1]);
  // db belum dimuat → tanpa kata; widget tugas dimatikan → tanpa tugas
  const bare = buildWidgetSnapshot({ streakDays: 0, totalExp: 0, level: 1 } as never,
    normalizeWidgetSettings({ enabled: { tugas: false } }), { dailyTotal: 5, dailyRemaining: 5 }, '2026-12-16', null);
  assert.deepEqual([bare.words, bare.tasks, bare.taskTotal], [[], [], 0]);
  // aman di-JSON-kan
  assert.deepEqual(JSON.parse(JSON.stringify(snap)), snap);
});
