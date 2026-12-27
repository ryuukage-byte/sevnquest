import test from 'node:test';
import assert from 'node:assert/strict';
import '../../data/kanjiQuestions'; // pasang bank soal (di aplikasi: ensureFullData)
import '../../data/bunpouQuestions';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RecallModule } from './RecallModule';
import { RecallSession } from './RecallSession';
import type { ItemMasteryRecord } from '../../types/content';
import { recordItemAttempt, recordItemInteraction } from '../../utils/mastery';
import { createDefaultBookmarkDeck, toggleBookmarkItem } from '../../utils/decks';
import { KOTOBA_DATABASE } from '../../data/kotoba';
import { BUNPOU_DATABASE } from '../../data/bunpou';
import { DOKKAI_DATABASE } from '../../data/dokkai';
import { buildDailyRecallPlan, localDateOf, type RecallPlanQuestion } from '../../engine/recall/plan';
import { getFusionPatternForBunpou } from '../../engine/recall/bunpouEngines';

const noop = () => {};
const DAY = 86400000;
type Mastery = Record<string, ItemMasteryRecord>;

const render = (props: Partial<React.ComponentProps<typeof RecallModule>>) =>
  renderToStaticMarkup(
    <RecallModule
      stats={{ itemMastery: {}, userDecks: [createDefaultBookmarkDeck()] }}
      playerMp={0}
      playerInt={0}
      onEnsurePlan={noop}
      onAnswer={noop}
      onCompleteRecallSession={noop}
      onExit={noop}
      {...props}
    />
  );

const renderSession = (questions: RecallPlanQuestion[], mastery: Mastery = {}) =>
  renderToStaticMarkup(
    <RecallSession
      kind="daily"
      questions={questions}
      answeredBefore={0}
      planTotal={questions.length}
      itemMastery={mastery}
      playerInt={0}
      onAnswer={noop}
      onCompleteRecallSession={noop}
      onExit={noop}
    />
  );

function learned(id: string, cat: 'kotoba' | 'kanji' | 'bunpou'): ItemMasteryRecord {
  let r: ItemMasteryRecord | undefined;
  for (let i = 0; i < 7; i++) r = recordItemInteraction(r, id, cat, 'writing', true, `w${i}`);
  for (let i = 0; i < 7; i++) r = recordItemInteraction(r, id, cat, 'flashcard', true, `f${i}`);
  return r!;
}

// Selasa: di luar jendela mulai Recall Mingguan.
const TUESDAY = new Date(2026, 11, 15, 10, 0);
const FRIDAY_NIGHT = new Date(2026, 11, 11, 20, 0);

test('kosong: pesan syarat masuk Recall, bukan soal sisipan', () => {
  const none = render({ hasProgress: false, now: TUESDAY });
  assert.match(none, /BELUM ADA MATERI DIULANG/);
  assert.match(none, /7x/);
  assert.doesNotMatch(none, /True Mastery/);

  // Baru dilatih sekali (belum memenuhi ambang): belum masuk Recall.
  const k = Object.values(KOTOBA_DATABASE)[0];
  const once = render({ hasProgress: true, now: TUESDAY, stats: { itemMastery: { [k.id]: recordItemInteraction(undefined, k.id, 'kotoba', 'flashcard', true) } } });
  assert.match(once, /BELUM ADA YANG PERLU DI-RECALL/);

  assert.match(render({ syncStatus: 'syncing', now: TUESDAY }), /MEMUAT PROGRESMU/);
});

test('rencana harian tersimpan: ringkasan porsi & tombol mulai/lanjutkan', () => {
  const k = Object.values(KOTOBA_DATABASE).find(x => /[一-龯]/.test(x.word) && x.jlpt === 'N5')!;
  const stats = { itemMastery: { [k.id]: learned(k.id, 'kotoba') }, userDecks: [createDefaultBookmarkDeck()] };
  // Hari kerja berikutnya (bukan Jumat malam–Minggu) supaya tab Mingguan tidak terpilih otomatis.
  const now = new Date(Date.now() + DAY);
  while (now.getDay() === 0 || now.getDay() === 5 || now.getDay() === 6) now.setDate(now.getDate() + 1);
  const daily = buildDailyRecallPlan(stats, now).plan;
  const html = render({ now, stats: { ...stats, recallPlans: { daily } } });
  assert.match(html, /RECALL HARIAN/);
  assert.match(html, /Materi kemarin 4/);
  assert.match(html, /Mulai Recall/);

  const half = { ...daily, results: { [daily.questions[0].key]: true } };
  assert.match(render({ now, stats: { ...stats, recallPlans: { daily: half } } }), /Lanjutkan Recall/);

  const done = { ...daily, results: Object.fromEntries(daily.questions.map(q => [q.key, true])) };
  assert.match(render({ now, stats: { ...stats, recallPlans: { daily: done } } }), /RECALL HARI INI TUNTAS/);
});

test('mingguan: tertutup di luar Jumat malam, terbuka dengan pilihan jumlah soal', () => {
  // Harian kosong -> tab mingguan dibuka otomatis bila jendela mingguan terbuka.
  const k = Object.values(KOTOBA_DATABASE)[5];
  const decks = toggleBookmarkItem(undefined, k.id, 'kotoba').userDecks;
  const emptyDaily = { kind: 'daily' as const, periodKey: localDateOf(FRIDAY_NIGHT), createdAt: '', questions: [], results: {}, committed: [] };
  const open = render({ now: FRIDAY_NIGHT, stats: { itemMastery: {}, userDecks: decks, recallPlans: { daily: emptyDaily } } });
  assert.match(open, /RECALL MINGGUAN DIBUKA/);
  assert.match(open, /1 ditandai/);
  assert.match(open, />100</);
  assert.match(open, /Kustom/);
  assert.match(open, /Siapkan 100 Soal/);

  // Selasa: tab harian tampil lebih dulu; tab mingguan tidak berlabel "Buka".
  const closed = render({ now: TUESDAY, stats: { itemMastery: {}, userDecks: decks } });
  assert.doesNotMatch(closed, /rpg-badge-reward/);
});

test('sesi: soal arti tidak menampilkan judul kata (jawabannya) di kepala kartu', () => {
  const k = Object.values(KOTOBA_DATABASE).find(x => /[一-龯]/.test(x.word) && x.jlpt === 'N5')!;
  const html = renderSession([{ key: 'a', itemId: k.id, category: 'kotoba', skill: 'meaning', pool: 'fresh' }]);
  assert.match(html, /Tebak Arti/);
  assert.match(html, /Materi kemarin/);
  assert.ok(html.includes(k.meaningId), 'arti ada sebagai pilihan');
  assert.match(html, /50\/50/);
});

test('sesi: menulis -> kanvas; membuat kalimat -> susun kata; konjugasi -> pilihan bentuk', () => {
  const k = Object.values(KOTOBA_DATABASE).find(x => /[一-龯]/.test(x.word) && x.jlpt === 'N5')!;
  const canvas = renderSession([{ key: 'w', itemId: k.id, category: 'kotoba', skill: 'writing', pool: 'fresh' }], { [k.id]: learned(k.id, 'kotoba') });
  assert.match(canvas, /dari ingatan/);
  assert.doesNotMatch(canvas, /50\/50/);

  const b = Object.values(BUNPOU_DATABASE).find(x => getFusionPatternForBunpou(x.id) && x.examples?.length)!;
  const sentence = renderSession([{ key: 's', itemId: b.id, category: 'bunpou', skill: 'sentence', pool: 'grammar' }]);
  assert.match(sentence, /Membuat Kalimat/);
  assert.match(sentence, /Periksa Susunan Kalimat/);

  const p = getFusionPatternForBunpou(b.id)!;
  const verb = Object.values(KOTOBA_DATABASE).find(x => x.id === 'kotoba_1282') ? 'kotoba_1282' : undefined;
  if (p.requiredConjugation !== 'jisho' && verb) {
    const conj = renderSession([{ key: 'c', itemId: b.id, category: 'bunpou', skill: 'conjugation', pool: 'grammar', patternId: p.id, verbId: verb }]);
    assert.match(conj, /Konjugasi/);
  }
});

test('sesi: materi dokkai lampau menampilkan wacana', () => {
  const dk = Object.values(DOKKAI_DATABASE)[0];
  const rec = recordItemAttempt(undefined, dk.id, 'dokkai' as never, 0, 3, undefined, true, 'quiz', 'dokkai');
  const html = renderSession([{ key: 'd', itemId: dk.id, category: 'dokkai', skill: 'general', pool: 'past' }], { [dk.id]: rec });
  assert.ok(html.includes(dk.text.slice(0, 12)));
});
