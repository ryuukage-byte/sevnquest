// ==============================================================================
// WIDGET BERANDA — logika murni (tanpa React / localStorage di fungsi inti agar mudah diuji)
//
// Widget sederhana di Beranda: Kosakata Hari Ini, Tugas Hari Ini, Streak. Tiap widget bisa dinyalakan/
// dimatikan, jumlah kata & level bisa diatur. Pengaturan disimpan di perangkat (bukan di PlayerStats).
// ==============================================================================
import type { PlayerStats } from '../../types/rpg';
import type { KotobaItem } from '../../types/content';
import { dayProgress } from '../curriculum/curriculum';

export type WidgetId = 'kosakata' | 'tugas' | 'streak';
export type WidgetLevel = 'auto' | 'N5' | 'N4' | 'N3' | 'N2' | 'N1';

export interface WidgetSettings {
  version: 1;
  /** Urutan tampil sekaligus daftar widget yang aktif. */
  enabled: Record<WidgetId, boolean>;
  /** Jumlah kosakata per hari (1-5). */
  wordCount: number;
  /** 'auto' = ikut rencana belajar aktif; bila tak ada, pakai level target pemain. */
  level: WidgetLevel;
  /** Tampilkan arti & contoh kalimat langsung (bila false, ketuk kartu untuk membuka). */
  showMeaning: boolean;
}

export const WIDGET_IDS: readonly WidgetId[] = ['kosakata', 'tugas', 'streak'];
export const WIDGET_LABEL: Readonly<Record<WidgetId, string>> = {
  kosakata: 'Kosakata Hari Ini',
  tugas: 'Tugas Hari Ini',
  streak: 'Streak & EXP',
};
export const WORD_COUNT_MIN = 1;
export const WORD_COUNT_MAX = 5;
export const WIDGET_LEVELS: readonly WidgetLevel[] = ['auto', 'N5', 'N4', 'N3', 'N2', 'N1'];

export const DEFAULT_WIDGET_SETTINGS: WidgetSettings = {
  version: 1,
  enabled: { kosakata: true, tugas: true, streak: true },
  wordCount: 3,
  level: 'auto',
  showMeaning: true,
};

export const STORAGE_KEY_WIDGETS = 'sevnquest.homeWidgets.v1';
/** Dipancarkan di window setiap kali pengaturan widget berubah (agar widget layar utama ikut diperbarui). */
export const WIDGET_SETTINGS_EVENT = 'sevnquest:widget-settings';

/** Terima data apa pun (localStorage rusak / versi lama) → pengaturan valid. */
export function normalizeWidgetSettings(raw: unknown): WidgetSettings {
  const d = DEFAULT_WIDGET_SETTINGS;
  if (!raw || typeof raw !== 'object') return { ...d, enabled: { ...d.enabled } };
  const r = raw as Partial<WidgetSettings> & { enabled?: Partial<Record<WidgetId, unknown>> };
  const enabled = { ...d.enabled };
  for (const id of WIDGET_IDS) if (typeof r.enabled?.[id] === 'boolean') enabled[id] = r.enabled[id] as boolean;
  const count = Math.round(Number(r.wordCount));
  return {
    version: 1,
    enabled,
    wordCount: Number.isFinite(count) ? Math.min(WORD_COUNT_MAX, Math.max(WORD_COUNT_MIN, count)) : d.wordCount,
    level: WIDGET_LEVELS.includes(r.level as WidgetLevel) ? (r.level as WidgetLevel) : d.level,
    showMeaning: typeof r.showMeaning === 'boolean' ? r.showMeaning : d.showMeaning,
  };
}

export function loadWidgetSettings(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): WidgetSettings {
  try {
    const raw = storage?.getItem(STORAGE_KEY_WIDGETS);
    return normalizeWidgetSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeWidgetSettings(null);
  }
}

export function saveWidgetSettings(s: WidgetSettings, storage: Pick<Storage, 'setItem'> | undefined = safeStorage()): void {
  try {
    storage?.setItem(STORAGE_KEY_WIDGETS, JSON.stringify(s));
  } catch {
    /* penyimpanan penuh/diblokir: pengaturan berlaku selama sesi */
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------------------------
// Kosakata hari ini
// ---------------------------------------------------------------------------------------------

/** Hash string → uint32 (FNV-1a); stabil antar perangkat untuk tanggal yang sama. */
export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Level efektif: pilihan pemain, atau level target pemain, atau N5. */
export function effectiveLevel(settings: Pick<WidgetSettings, 'level'>, targetJlpt?: PlayerStats['targetJlpt']): Exclude<WidgetLevel, 'auto'> {
  if (settings.level !== 'auto') return settings.level;
  return targetJlpt ?? 'N5';
}

export interface DailyWords {
  words: KotobaItem[];
  /** 'rencana' = diambil dari misi kotoba rencana belajar hari ini; 'level' = dipilih per-tanggal dari level. */
  source: 'rencana' | 'level';
  level: Exclude<WidgetLevel, 'auto'> | null;
}

/**
 * Pilih kosakata hari ini.
 *  - level 'auto' + rencana belajar aktif punya misi kotoba hari ini → pakai kata-kata itu (urut rencana).
 *  - selain itu: pilih `count` kata dari level terpilih, ditentukan oleh tanggal (sama sepanjang hari,
 *    berganti setiap hari; tidak menumpuk kata yang sama berturut-turut karena memakai langkah koprima).
 */
export function pickDailyWords(
  stats: Pick<PlayerStats, 'guidedPlan' | 'targetJlpt'>,
  settings: Pick<WidgetSettings, 'level' | 'wordCount'>,
  today: string,
  db: Record<string, KotobaItem>,
): DailyWords {
  const count = Math.min(WORD_COUNT_MAX, Math.max(WORD_COUNT_MIN, settings.wordCount));

  if (settings.level === 'auto' && stats.guidedPlan?.status === 'active' && stats.guidedPlan.today?.date === today) {
    const fromPlan = (stats.guidedPlan.today.kotoba ?? []).map(id => db[id]).filter((k): k is KotobaItem => !!k).slice(0, count);
    if (fromPlan.length > 0) return { words: fromPlan, source: 'rencana', level: null };
  }

  const level = effectiveLevel(settings, stats.targetJlpt);
  const pool = Object.keys(db)
    .filter(id => db[id].jlpt === level && db[id].word && db[id].meaningId)
    .sort();
  if (pool.length === 0) return { words: [], source: 'level', level };

  const n = pool.length;
  const start = hashString(`${today}|${level}`) % n;
  // Langkah koprima terhadap n supaya `count` indeks tidak berulang.
  let step = (hashString(`step|${level}`) % Math.max(1, n - 1)) + 1;
  while (gcd(step, n) !== 1) step = (step % n) + 1;
  const words: KotobaItem[] = [];
  for (let i = 0; i < Math.min(count, n); i++) words.push(db[pool[(start + i * step) % n]]);
  return { words, source: 'level', level };
}

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

// ---------------------------------------------------------------------------------------------
// Tugas hari ini
// ---------------------------------------------------------------------------------------------

export type TaskTarget = 'daily' | 'recall' | 'deck' | 'maps';

export interface WidgetTask {
  key: string;
  label: string;
  done: number;
  total: number;
  complete: boolean;
  /** Ke mana ketukan membawa pemain. */
  target: TaskTarget;
}

const TASK_LABEL: Record<string, string> = {
  kotoba: 'Kosakata baru',
  kanji: 'Kanji baru',
  bunpou: 'Tata bahasa baru',
  recall: 'Recall Memori',
  evaluasi: 'Evaluasi berkala',
};

export interface TodayTasks {
  tasks: WidgetTask[];
  doneCount: number;
  totalCount: number;
  /** Ada rencana belajar aktif untuk hari ini? Bila tidak, hanya Recall yang ditampilkan. */
  hasPlan: boolean;
}

/**
 * Tugas hari ini = misi rencana belajar (kotoba/kanji/bunpou/recall/evaluasi) bila ada program aktif,
 * ditambah Recall harian bila belum tercakup. Tanpa program aktif: hanya Recall (jika ada soal).
 */
export function buildTodayTasks(
  stats: Pick<PlayerStats, 'guidedPlan' | 'itemMastery' | 'recallDaily' | 'studyStats'>,
  recall: { dailyTotal: number; dailyRemaining: number },
  today: string,
): TodayTasks {
  const tasks: WidgetTask[] = [];
  const day = stats.guidedPlan?.status === 'active' ? stats.guidedPlan.today : undefined;
  const hasPlan = !!day && day.date === today;

  if (hasPlan && day) {
    const progress = dayProgress(day, stats.itemMastery ?? {}, stats.recallDaily, stats.studyStats);
    for (const m of progress.missions) {
      tasks.push({
        key: m.key,
        label: TASK_LABEL[m.key] ?? m.key,
        done: m.done,
        total: m.total,
        complete: m.complete,
        target: m.key === 'recall' ? 'recall' : m.key === 'evaluasi' ? 'daily' : 'deck',
      });
    }
  }
  if (!tasks.some(t => t.key === 'recall') && recall.dailyTotal > 0) {
    const done = Math.max(0, recall.dailyTotal - recall.dailyRemaining);
    tasks.push({ key: 'recall', label: TASK_LABEL.recall, done, total: recall.dailyTotal, complete: recall.dailyRemaining <= 0, target: 'recall' });
  }
  return { tasks, doneCount: tasks.filter(t => t.complete).length, totalCount: tasks.length, hasPlan };
}
