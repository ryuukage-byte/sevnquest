// ==============================================================================
// RECALL — KAPAN SEBUAH MATERI DIANGGAP "SUDAH DIPELAJARI"
// Materi masuk Recall bila:
//  - DITANDAI (bookmark Buku Saku), atau
//  - kotoba / kanji: sudah ditulis >= 7x DAN dibolak-balik di flashcard >= 7x,
//  - bunpou (pola): total latihan (flashcard + menulis + kuis) >= 7x.
// Dokkai / choukai tidak memakai ambang ini (cukup pernah dilatih, perilaku lama).
// Modul ini sengaja tanpa impor dari utils/mastery supaya bisa dipakai di sana tanpa impor melingkar.
// ==============================================================================

import type { ItemMasteryRecord } from '../../types/content';

export const LEARN_THRESHOLD = {
  writing: 7,
  flashcard: 7,
  /** Bunpou tidak punya latihan menulis/kartu yang setara; dihitung dari total latihan. */
  bunpouPractice: 7,
} as const;

type Counts = Pick<ItemMasteryRecord, 'category' | 'writingCount' | 'flashcardCount' | 'quizCount'>;

/** Ambang latihan (tanpa melihat bookmark) sudah terpenuhi? */
export function meetsLearnThreshold(r: Counts | undefined): boolean {
  if (!r) return false;
  const w = r.writingCount || 0;
  const f = r.flashcardCount || 0;
  if (r.category === 'kotoba' || r.category === 'kanji') {
    return w >= LEARN_THRESHOLD.writing && f >= LEARN_THRESHOLD.flashcard;
  }
  if (r.category === 'bunpou') {
    return w + f + (r.quizCount || 0) >= LEARN_THRESHOLD.bunpouPractice;
  }
  return false;
}

/**
 * Cap waktu "mulai dipelajari" sekali saja, saat ambang pertama kali terpenuhi. Dipakai untuk aturan
 * "materi kemarin": materi yang baru memenuhi syarat hari ini baru diuji besok.
 */
export function stampLearnedAt<T extends ItemMasteryRecord>(r: T, at: string): T {
  if (r.learnedAt || !meetsLearnThreshold(r)) return r;
  return { ...r, learnedAt: at };
}
