// ==============================================================================
// RUTE HARIAN — misi harian disusun menjadi alur bertahap (seperti daftar tugas guru).
// Murni (tanpa React). Semua kemajuan diturunkan dari data yang sudah ada:
//  - misi inti (kotoba/kanji/bunpou/recall/evaluasi) dari `dayProgress`,
//  - tahap tambahan "Tulis Kosakata" dari `writingCount` materi hari ini,
//  - tahap "Dungeon Harian" dari penanda selesai per tanggal (disimpan pemanggil).
// Tahap tambahan bersifat BONUS: tidak mengubah syarat klaim maupun "misi hari ini selesai".
// ==============================================================================

import type { ItemMasteryRecord } from '../../types/content';
import type { GuidedDay, GuidedMissionKey } from './types';
import type { MissionProgress } from './curriculum';

export type RouteStageId =
  | 'kotoba_kenali'
  | 'kotoba_tulis'
  | 'kanji_tulis'
  | 'bunpou_pola'
  | 'dungeon'
  | 'recall'
  | 'evaluasi';

export type RouteStageStatus = 'done' | 'current' | 'next';

export interface RouteStage {
  id: RouteStageId;
  /** Misi inti yang terkait (untuk klaim hadiah). Tidak ada pada tahap bonus. */
  missionKey?: GuidedMissionKey;
  bonus: boolean;
  done: number;
  total: number;
  complete: boolean;
  status: RouteStageStatus;
}

export interface DailyRoute {
  stages: RouteStage[];
  completeCount: number;
  /** Indeks tahap yang disarankan dikerjakan sekarang (−1 bila semua selesai). */
  currentIndex: number;
}

/** Jumlah lantai Dungeon Harian: cukup untuk menguji materi hari ini tanpa terlalu panjang. */
export const DAILY_DUNGEON_MAX_FLOORS = 10;

type Mastery = Record<string, ItemMasteryRecord> | undefined;

export function dailyDungeonFloors(day: Pick<GuidedDay, 'kotoba' | 'kanji' | 'bunpou'>): number {
  return Math.min(DAILY_DUNGEON_MAX_FLOORS, day.kotoba.length + day.kanji.length + day.bunpou.length);
}

export function buildDailyRoute(
  day: Pick<GuidedDay, 'kotoba' | 'kanji' | 'bunpou'>,
  missions: MissionProgress[],
  mastery: Mastery,
  dungeonDone: boolean
): DailyRoute {
  const byKey = new Map(missions.map(m => [m.key, m] as const));
  const raw: Omit<RouteStage, 'status'>[] = [];

  const fromMission = (id: RouteStageId, key: GuidedMissionKey) => {
    const m = byKey.get(key);
    if (m) raw.push({ id, missionKey: key, bonus: false, done: m.done, total: m.total, complete: m.complete });
  };

  fromMission('kotoba_kenali', 'kotoba');
  if (day.kotoba.length > 0) {
    const written = day.kotoba.filter(id => (mastery?.[id]?.writingCount || 0) > 0).length;
    raw.push({ id: 'kotoba_tulis', bonus: true, done: written, total: day.kotoba.length, complete: written >= day.kotoba.length });
  }
  fromMission('kanji_tulis', 'kanji');
  fromMission('bunpou_pola', 'bunpou');
  const floors = dailyDungeonFloors(day);
  if (floors > 0) {
    raw.push({ id: 'dungeon', bonus: true, done: dungeonDone ? 1 : 0, total: 1, complete: dungeonDone });
  }
  fromMission('recall', 'recall');
  fromMission('evaluasi', 'evaluasi');

  const currentIndex = raw.findIndex(s => !s.complete);
  const stages: RouteStage[] = raw.map((s, i) => ({
    ...s,
    status: s.complete ? 'done' : i === currentIndex ? 'current' : 'next',
  }));
  return { stages, completeCount: raw.filter(s => s.complete).length, currentIndex };
}

/** Kunci penyimpanan lokal penanda "Dungeon Harian selesai" untuk satu tanggal. */
export const dailyDungeonKey = (date: string) => `sevnquest_daily_dungeon_${date}`;
