// ==============================================================================
// RECALL — SKENARIO DATA UJI (khusus admin, dari Pengaturan)
// Membuat riwayat belajar 7 hari terakhir supaya Recall Harian & Mingguan bisa dicoba tanpa menunggu:
//  - H-7..H-3 : materi lampau (sudah lolos ambang, sudah menjalani Recall pertama). Sebagian salah
//               kemarin -> jatuh tempo hari ini; sebagian benar -> belum jatuh tempo.
//  - H-5      : satu pola bunpou (masih "minggu ini" -> soal membuat kalimat).
//  - H-2      : materi yang terlewat (belum di-Recall) -> tetap masuk "materi kemarin".
//  - H-1      : materi kemarin: kotoba berkanji, kotoba kana (tanpa yomikata), kanji, pola bunpou.
//  - Hari ini : materi yang baru dipelajari -> TIDAK boleh muncul (baru besok).
//  - Kurang ambang (3x latihan) -> tidak boleh muncul.
//  - Ditandai : beberapa materi lampau + satu kanji yang belum pernah dilatih.
// ==============================================================================

import type { ItemMasteryRecord, KotobaItem, RecallSkill } from '../../types/content';
import type { DeckItemRef, UserDeck } from '../../types/rpg';
import { KOTOBA_DATABASE } from '../../data/kotoba';
import { KANJI_DATABASE } from '../../data/kanji';
import { BUNPOU_DATABASE } from '../../data/bunpou';
import { recordItemInteraction } from '../../utils/mastery';
import { createDefaultBookmarkDeck, DEFAULT_BOOKMARK_DECK_ID, ensureUserDecks } from '../../utils/decks';
import { getFusionPatternForBunpou } from './bunpouEngines';
import { LEARN_THRESHOLD } from './learned';

const DAY = 86400000;
const KANJI_RE = /[一-鿿]/;

export interface ScenarioSummary {
  /** Penjelasan per kelompok untuk ditampilkan ke admin. */
  lines: string[];
}

export interface RecallTestScenario {
  itemMastery: Record<string, ItemMasteryRecord>;
  userDecks: UserDeck[];
  summary: ScenarioSummary;
}

/** Jam 10.00 pada H-n (waktu lokal). */
function dayAt(now: Date, daysAgo: number, hour = 10): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return d;
}

function practised(id: string, cat: 'kotoba' | 'kanji' | 'bunpou', at: Date, times: number = LEARN_THRESHOLD.writing): ItemMasteryRecord {
  let r: ItemMasteryRecord | undefined;
  for (let i = 0; i < times; i++) r = recordItemInteraction(r, id, cat, 'writing', true, `seed_w${i}`);
  for (let i = 0; i < times; i++) r = recordItemInteraction(r, id, cat, 'flashcard', true, `seed_f${i}`);
  const iso = at.toISOString();
  return {
    ...r!,
    learnedAt: r!.learnedAt ? iso : undefined,
    lastReviewedAt: iso,
    bestScoreAchievedAt: iso,
    nextReviewDue: new Date(at.getTime() + DAY).toISOString(),
    lastInteraction: { type: 'flashcard', source: 'seed', at: iso },
  };
}

/** Materi lampau yang sudah menjalani Recall pertamanya pada `recalledAt`. */
function recalled(r: ItemMasteryRecord, recalledAt: Date, correct: boolean, wrongSkill: RecallSkill): ItemMasteryRecord {
  const iso = recalledAt.toISOString();
  const interval = correct ? 4 : 1;
  const skills: RecallSkill[] = r.category === 'bunpou' ? ['conjugation', 'general'] : ['writing', 'produce', 'reading', 'meaning'];
  const skillStats: ItemMasteryRecord['skillStats'] = {};
  for (const s of skills) {
    const ok = correct || s !== wrongSkill;
    skillStats[s] = { ok: ok ? 1 : 0, ng: ok ? 0 : 1, lastOk: ok, lastAt: iso };
  }
  return {
    ...r,
    status: correct ? 'COMPLETED' : 'LEARNING',
    masteryPercentage: correct ? 70 : 45,
    masteryLevel: correct ? 2 : 1,
    bestScore: { score: correct ? 4 : 3, total: 4 },
    attemptsCount: 1,
    quizCount: 1,
    recallCount: 1,
    consecutivePerfects: correct ? 1 : 0,
    mistakeCount: correct ? 0 : 1,
    lastReviewedAt: iso,
    nextReviewDue: new Date(recalledAt.getTime() + interval * DAY).toISOString(),
    reviewIntervalDays: interval,
    recallIntroducedAt: iso,
    skillStats,
  };
}

export function buildRecallTestScenario(now: Date = new Date(), existingDecks?: UserDeck[]): RecallTestScenario {
  const kotobaN5 = Object.values(KOTOBA_DATABASE).filter(k => k.jlpt === 'N5' && k.reading && k.meaningId);
  const withKanji = kotobaN5.filter(k => KANJI_RE.test(k.word));
  const kanaOnly = kotobaN5.filter(k => !KANJI_RE.test(k.word));
  const verbs = withKanji.filter(k => k.wordType === 'verb');
  const kanji = Object.values(KANJI_DATABASE).filter(k => k.jlpt === 'N5' && (k.onyomi?.length || k.kunyomi?.length));
  const patterns = Object.values(BUNPOU_DATABASE).filter(b => {
    const p = getFusionPatternForBunpou(b.id);
    return p && p.requiredConjugation !== 'jisho' && b.examples?.length;
  });

  let ki = 0, ji = 0, pi = 0;
  const used = new Set<string>();
  // Tiap materi dipakai sekali saja (satu record per materi).
  const take = (pool: KotobaItem[], start: number): KotobaItem => {
    for (let i = 0; i < pool.length; i++) {
      const k = pool[(start + i * 7) % pool.length];
      if (!used.has(k.id)) { used.add(k.id); return k; }
    }
    return pool[start % pool.length];
  };
  const nextKotoba = (): KotobaItem => take(withKanji, ki++ * 7);
  const m: Record<string, ItemMasteryRecord> = {};
  const lines: string[] = [];
  const label = (r: ItemMasteryRecord) =>
    r.category === 'kotoba' ? KOTOBA_DATABASE[r.itemId].word
      : r.category === 'kanji' ? KANJI_DATABASE[r.itemId].character
        : BUNPOU_DATABASE[r.itemId].title;

  // H-7..H-3: materi lampau. Selang-seling salah (jatuh tempo hari ini) / benar (belum jatuh tempo).
  const past: ItemMasteryRecord[] = [];
  for (let d = 7; d >= 3; d--) {
    const learnedOn = dayAt(now, d);
    const ids: [string, 'kotoba' | 'kanji'][] = [[nextKotoba().id, 'kotoba'], [nextKotoba().id, 'kotoba'], [kanji[ji++].id, 'kanji']];
    ids.forEach(([id, cat], i) => {
      const wrong = (d + i) % 2 === 0;
      // salah -> diulang 1 hari setelah Recall; dibuat jatuh tempo hari ini dengan Recall terakhir kemarin
      const recalledAt = wrong ? dayAt(now, 1, 20) : dayAt(now, d - 1, 20);
      const rec = recalled(practised(id, cat, learnedOn), recalledAt, !wrong, i === 2 ? 'reading' : 'writing');
      m[id] = rec;
      past.push(rec);
    });
  }
  lines.push(`Materi lampau (H-7 s.d. H-3): ${past.length} materi; yang salah kemarin jatuh tempo hari ini: ${past.filter(r => r.mistakeCount > 0).map(label).join(', ')}.`);

  // H-5: pola bunpou yang sudah di-Recall tapi masih "minggu ini" -> soal membuat kalimat.
  if (patterns[pi]) {
    const b = patterns[pi++];
    m[b.id] = recalled(practised(b.id, 'bunpou', dayAt(now, 5)), dayAt(now, 4, 20), true, 'conjugation');
    lines.push(`Pola minggu ini (H-5, sudah di-Recall): ${b.title} -> soal membuat kalimat.`);
  }

  // H-2: terlewat, belum di-Recall -> tetap masuk materi kemarin.
  const missed = [nextKotoba(), nextKotoba()];
  for (const k of missed) m[k.id] = practised(k.id, 'kotoba', dayAt(now, 2));
  lines.push(`Terlewat (H-2, belum di-Recall): ${missed.map(k => k.word).join(', ')} -> ikut "materi kemarin".`);

  // H-1: materi kemarin.
  const yKotoba = [nextKotoba(), ...(verbs.length ? [take(verbs, 0)] : [])];
  const yKana = kanaOnly.length ? take(kanaOnly, 3) : undefined;
  const yKanji = kanji[ji++];
  for (const k of yKotoba) m[k.id] = practised(k.id, 'kotoba', dayAt(now, 1));
  if (yKana) m[yKana.id] = practised(yKana.id, 'kotoba', dayAt(now, 1));
  if (yKanji) m[yKanji.id] = practised(yKanji.id, 'kanji', dayAt(now, 1));
  const yPattern = patterns[pi++];
  if (yPattern) m[yPattern.id] = practised(yPattern.id, 'bunpou', dayAt(now, 1));
  lines.push(`Kemarin (H-1): ${yKotoba.map(k => k.word).join(', ')} (4 soal/kata), ${yKana ? `${yKana.word} (kana: tanpa yomikata), ` : ''}kanji ${yKanji?.character ?? '-'}${yPattern ? `, pola ${yPattern.title} (konjugasi + kalimat)` : ''}.`);

  // Hari ini: belum boleh muncul.
  const today = [nextKotoba(), nextKotoba()];
  for (const k of today) m[k.id] = practised(k.id, 'kotoba', new Date(now.getTime() - 60_000));
  lines.push(`Hari ini: ${today.map(k => k.word).join(', ')} -> TIDAK muncul (baru besok).`);

  // Kurang ambang: tidak boleh muncul.
  const under = nextKotoba();
  m[under.id] = practised(under.id, 'kotoba', dayAt(now, 3), 3);
  lines.push(`Kurang ambang (3x latihan): ${under.word} -> TIDAK muncul.`);

  // Ditandai: 3 materi lampau + 1 kanji yang belum pernah dilatih.
  const fresh = kanji[ji++];
  const marks: DeckItemRef[] = [
    ...past.slice(0, 3).map(r => ({ id: r.itemId, category: r.category as 'kotoba' | 'kanji', addedAt: dayAt(now, 4).toISOString() })),
    ...(fresh ? [{ id: fresh.id, category: 'kanji' as const, addedAt: dayAt(now, 2).toISOString() }] : []),
  ];
  const decks = ensureUserDecks(existingDecks).map(d => {
    if (d.id !== DEFAULT_BOOKMARK_DECK_ID && !d.isDefault) return d;
    const keep = d.items.filter(it => !marks.some(mk => mk.id === it.id && mk.category === it.category));
    return { ...d, items: [...marks, ...keep], updatedAt: now.toISOString() };
  });
  lines.push(`Ditandai: ${past.slice(0, 3).map(label).join(', ')}${fresh ? ` + kanji ${fresh.character} (belum pernah dilatih -> ikut materi kemarin & Recall Mingguan)` : ''}.`);

  return { itemMastery: m, userDecks: decks.length ? decks : [createDefaultBookmarkDeck()], summary: { lines } };
}
