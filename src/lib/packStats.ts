/**
 * Statistik ruang fokus Ijin Kompe untuk satu pack (murni, tanpa I/O).
 * - Progres kata: dari itemMastery pemain (ikut sinkron cloud bersama data pemain).
 * - Latihan di ruang (Tebak Kotoba, Kanji Rush, Latihan Soal): dicatat per pack di perangkat (lihat state/packPractice).
 */
import type { OfficialBook } from '../types/books';
import type { ItemMasteryRecord } from '../types/content';

export type WordState = 'mastered' | 'learning' | 'new';

/** Sama dengan ambang "dikuasai" di BookDetailView: status MASTERED/PERFECTED atau mastery >= 80%. */
export function wordState(rec: ItemMasteryRecord | undefined): WordState {
  if (!rec) return 'new';
  if (rec.status === 'MASTERED' || rec.status === 'PERFECTED' || (rec.masteryPercentage ?? 0) >= 80) return 'mastered';
  const touched = (rec.attemptsCount ?? 0) + (rec.flashcardCount ?? 0) + (rec.writingCount ?? 0) + (rec.quizCount ?? 0) + (rec.recallCount ?? 0);
  return touched > 0 || (rec.masteryPercentage ?? 0) > 0 ? 'learning' : 'new';
}

export interface ChapterProgress {
  id: string;
  title: string;
  total: number;
  mastered: number;
  learning: number;
  pct: number;
}

export interface PackProgress {
  total: number;
  mastered: number;
  learning: number;
  fresh: number;
  pct: number;
  chapters: ChapterProgress[];
}

const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : 0);

export function packProgress(book: Pick<OfficialBook, 'chapters'>, mastery: Record<string, ItemMasteryRecord | undefined> = {}): PackProgress {
  const seen = new Set<string>();
  let mastered = 0;
  let learning = 0;
  const chapters = book.chapters.map(ch => {
    let m = 0;
    let l = 0;
    for (const it of ch.items) {
      const st = wordState(mastery[it.id]);
      if (st === 'mastered') m++;
      else if (st === 'learning') l++;
      const key = `${it.category}:${it.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        if (st === 'mastered') mastered++;
        else if (st === 'learning') learning++;
      }
    }
    return { id: ch.id, title: ch.titleId, total: ch.items.length, mastered: m, learning: l, pct: pct(m, ch.items.length) };
  });
  const total = seen.size;
  return { total, mastered, learning, fresh: total - mastered - learning, pct: pct(mastered, total), chapters };
}

/** Riwayat latihan di ruang fokus satu pack. */
export interface PackPracticeStats {
  kotobaBest: number;
  kotobaRuns: number;
  kanjiBest: number;
  kanjiRuns: number;
  soalSessions: number;
  soalCorrect: number;
  soalTotal: number;
  lastPlayedAt: string | null;
}

export const EMPTY_PRACTICE: PackPracticeStats = {
  kotobaBest: 0, kotobaRuns: 0, kanjiBest: 0, kanjiRuns: 0, soalSessions: 0, soalCorrect: 0, soalTotal: 0, lastPlayedAt: null,
};

export type PracticeEvent =
  | { type: 'kotoba'; score: number }
  | { type: 'kanji'; score: number }
  | { type: 'soal'; correct: number; total: number };

const n = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.trunc(Number(v)) : 0);

export function parsePractice(raw: unknown): PackPracticeStats {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    kotobaBest: n(r.kotobaBest), kotobaRuns: n(r.kotobaRuns), kanjiBest: n(r.kanjiBest), kanjiRuns: n(r.kanjiRuns),
    soalSessions: n(r.soalSessions), soalCorrect: n(r.soalCorrect), soalTotal: n(r.soalTotal),
    lastPlayedAt: typeof r.lastPlayedAt === 'string' ? r.lastPlayedAt : null,
  };
}

export function recordPractice(prev: PackPracticeStats, ev: PracticeEvent, now = new Date().toISOString()): PackPracticeStats {
  if (ev.type === 'kotoba') return { ...prev, kotobaBest: Math.max(prev.kotobaBest, n(ev.score)), kotobaRuns: prev.kotobaRuns + 1, lastPlayedAt: now };
  if (ev.type === 'kanji') return { ...prev, kanjiBest: Math.max(prev.kanjiBest, n(ev.score)), kanjiRuns: prev.kanjiRuns + 1, lastPlayedAt: now };
  const total = n(ev.total);
  if (total === 0) return prev;
  return {
    ...prev,
    soalSessions: prev.soalSessions + 1,
    soalCorrect: prev.soalCorrect + Math.min(n(ev.correct), total),
    soalTotal: prev.soalTotal + total,
    lastPlayedAt: now,
  };
}

/** Akurasi latihan soal (persen) atau null bila belum pernah. */
export function soalAccuracy(s: PackPracticeStats): number | null {
  return s.soalTotal > 0 ? Math.round((s.soalCorrect / s.soalTotal) * 100) : null;
}
