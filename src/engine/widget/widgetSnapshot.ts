// ==============================================================================
// SNAPSHOT WIDGET LAYAR UTAMA (Android)
//
// Aplikasi menghitung ringkasan kecil (kosakata hari ini, tugas, streak) memakai logika yang sama dengan
// widget Beranda, lalu mengirimnya ke widget native lewat plugin SevnWidget. Widget native hanya MENAMPILKAN
// snapshot ini (tanpa jaringan/login), jadi isinya selalu sama dengan yang dilihat di aplikasi.
// Kunci JSON sengaja pendek karena disimpan di SharedPreferences. Format dibaca oleh WidgetSnapshot.java.
// ==============================================================================
import type { PlayerStats } from '../../types/rpg';
import type { KotobaItem } from '../../types/content';
import { buildTodayTasks, pickDailyWords, WIDGET_IDS, type WidgetId, type WidgetSettings } from './widgetEngine';

export const WIDGET_SNAPSHOT_VERSION = 1;

export interface WidgetSnapshot {
  v: typeof WIDGET_SNAPSHOT_VERSION;
  /** Tanggal lokal YYYY-MM-DD saat snapshot dibuat; widget menandai data usang bila tanggal perangkat berbeda. */
  date: string;
  /** Widget mana yang tampil (pengaturan pemain di aplikasi). */
  show: Record<WidgetId, boolean>;
  /** Arti kata langsung tampil di widget? */
  meaning: boolean;
  streak: number;
  exp: number;
  level: number;
  /** Kosakata hari ini: w = kata, r = bacaan, m = arti. */
  words: { w: string; r: string; m: string }[];
  /** Tugas hari ini: l = label, d = selesai, t = total. */
  tasks: { l: string; d: number; t: number }[];
  taskDone: number;
  taskTotal: number;
}

export function buildWidgetSnapshot(
  stats: Pick<PlayerStats, 'guidedPlan' | 'itemMastery' | 'recallDaily' | 'studyStats' | 'targetJlpt' | 'streakDays' | 'totalExp' | 'level'>,
  settings: WidgetSettings,
  recall: { dailyTotal: number; dailyRemaining: number },
  today: string,
  db: Record<string, KotobaItem> | null,
): WidgetSnapshot {
  const show = {} as Record<WidgetId, boolean>;
  for (const id of WIDGET_IDS) show[id] = settings.enabled[id];

  const words = show.kosakata && db
    ? pickDailyWords(stats, settings, today, db).words.map(k => ({ w: k.word, r: k.reading, m: k.meaningId }))
    : [];
  const todo = show.tugas ? buildTodayTasks(stats, recall, today) : null;

  return {
    v: WIDGET_SNAPSHOT_VERSION,
    date: today,
    show,
    meaning: settings.showMeaning,
    streak: stats.streakDays || 0,
    exp: Math.round(stats.totalExp || 0),
    level: stats.level || 1,
    words,
    tasks: todo ? todo.tasks.map(t => ({ l: t.label, d: t.done, t: t.total })) : [],
    taskDone: todo?.doneCount ?? 0,
    taskTotal: todo?.totalCount ?? 0,
  };
}
