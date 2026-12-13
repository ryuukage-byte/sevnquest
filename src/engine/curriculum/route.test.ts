import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDailyRoute } from './route';
import { dailyDungeonFloors, DAILY_DUNGEON_MAX_FLOORS } from './curriculum';
import type { MissionProgress } from './curriculum';
import type { ItemMasteryRecord } from '../../types/content';

const mission = (key: MissionProgress['key'], done: number, total: number): MissionProgress => ({
  key, ids: [], done, total, complete: done >= total, claimed: false, minutesLeft: 0,
});

const day = { kotoba: ['k1', 'k2'], kanji: ['j1'], bunpou: ['b1'] };

test('rute harian: urutan tahap belajar → tulis → dungeon → recall → evaluasi', () => {
  const route = buildDailyRoute(day, [
    mission('kotoba', 0, 2), mission('kanji', 0, 1), mission('bunpou', 0, 1), mission('dungeon', 0, 1), mission('recall', 0, 8), mission('evaluasi', 0, 10),
  ], {});
  assert.deepEqual(route.stages.map(s => s.id), [
    'kotoba_kenali', 'kotoba_tulis', 'kanji_tulis', 'bunpou_pola', 'dungeon', 'recall', 'evaluasi',
  ]);
  assert.equal(route.currentIndex, 0);
  assert.equal(route.stages[0].status, 'current');
  assert.ok(route.stages.slice(1).every(s => s.status === 'next'));
  assert.deepEqual(route.stages.filter(s => s.bonus).map(s => s.id), ['kotoba_tulis']);
  assert.equal(route.stages.find(s => s.id === 'dungeon')?.missionKey, 'dungeon');
});

test('rute harian: tahap selesai dilewati, tahap berikutnya menjadi "sekarang"', () => {
  const mastery = {
    k1: { writingCount: 1 } as ItemMasteryRecord,
    k2: { writingCount: 2 } as ItemMasteryRecord,
  };
  const route = buildDailyRoute(day, [mission('kotoba', 2, 2), mission('kanji', 0, 1)], mastery);
  assert.equal(route.stages[0].status, 'done');
  assert.equal(route.stages[1].id, 'kotoba_tulis');
  assert.equal(route.stages[1].done, 2);
  assert.equal(route.stages[1].status, 'done');
  assert.equal(route.stages[2].status, 'current');
  assert.equal(route.completeCount, 2);
});

test('rute harian: semua tahap selesai → currentIndex −1', () => {
  const mastery = { k1: { writingCount: 1 } as ItemMasteryRecord, k2: { writingCount: 1 } as ItemMasteryRecord };
  const route = buildDailyRoute(day, [mission('kotoba', 2, 2), mission('kanji', 1, 1), mission('bunpou', 1, 1), mission('dungeon', 1, 1)], mastery);
  assert.equal(route.currentIndex, -1);
  assert.equal(route.completeCount, route.stages.length);
});

test('rute harian: tanpa materi baru hanya tahap misi yang ada (tanpa dungeon/tulis)', () => {
  const route = buildDailyRoute({ kotoba: [], kanji: [], bunpou: [] }, [mission('recall', 3, 10)], {});
  assert.deepEqual(route.stages.map(s => s.id), ['recall']);
});

test('dungeon harian dibatasi jumlah lantainya', () => {
  assert.equal(dailyDungeonFloors(day), 4);
  assert.equal(dailyDungeonFloors({ kotoba: Array(30).fill('x'), kanji: [], bunpou: [] }), DAILY_DUNGEON_MAX_FLOORS);
});
