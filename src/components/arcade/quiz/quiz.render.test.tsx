import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QuizRoomScreen, rankPlayers } from './QuizRoomScreen';
import type { QuizPlayer, QuizState } from '../../../lib/kotobaQuiz';

const player = (over: Partial<QuizPlayer>): QuizPlayer =>
  ({ name: 'Ana', score: 0, me: false, host: false, online: true, left: false, points: null, prev_points: null, prev_ms: null, ...over });
const render = (over: Partial<QuizState>) => renderToStaticMarkup(
  <QuizRoomScreen onExit={() => {}} initial={{
    id: 'r', code: 'ABC234', status: 'active', level: 'N5', total: 10, open: true, rev: 1, q_no: 1, starts_in: -1000, ends_in: 19000,
    item: 'kotoba_0001', prev_item: null, players: [player({ me: true, host: true }), player({ name: 'Budi' })], ...over,
  }} />
);

test('soal: arti tampil, jawaban tidak bocor', () => {
  const html = render({});
  assert.ok(html.includes('Setiap pagi') && html.includes('4 kana'));
  assert.ok(!html.includes('まいあさ') && !html.includes('毎朝') && !html.includes('>ま<'));
  assert.ok(render({ starts_in: -12000, ends_in: 8000 }).includes('>ま<'), 'huruf pertama setelah setengah waktu');
});

test('jeda: soal berikutnya belum tampil, jawaban sebelumnya tampil', () => {
  const html = render({ q_no: 2, starts_in: 4000, ends_in: 24000, item: 'kotoba_0001', prev_item: 'kotoba_0001' });
  assert.ok(html.includes('dimulai dalam') && html.includes('まいあさ'));
  assert.ok(!render({ starts_in: 4000, ends_in: 24000 }).includes('Setiap pagi'));
});

test('menunggu dan selesai', () => {
  const waiting = render({ status: 'waiting', q_no: 0, item: null, starts_in: null, ends_in: null });
  assert.ok(waiting.includes('ABC234') && waiting.includes('Mulai') && waiting.includes('Ajak di Grup Chat'));
  assert.ok(render({ status: 'finished', item: null, players: [player({ me: true, score: 9 }), player({ score: 4 })] }).includes('Kamu juara!'));
  assert.ok(render({ status: 'finished', item: null, players: [player({ me: true, score: 4 }), player({ name: 'Budi', score: 4 })] }).includes('Seri: Ana, Budi'));
});

test('rankPlayers: skor sama, peringkat sama', () => {
  assert.deepEqual(rankPlayers([player({ score: 2 }), player({ score: 5 }), player({ score: 5 })]).map((r) => r.rank), [1, 1, 3]);
});
