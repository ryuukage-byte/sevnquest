// ==============================================================================
// RECALL — SOAL PER JENIS (dari satu RecallPlanQuestion menjadi kartu yang bisa ditampilkan)
//  kotoba/kanji : arti (JP -> ID), menulis (kanvas; atau pilih tulisan bila belum pernah berlatih menulis),
//                 yomikata (cara baca), bahasa Jepang (ID -> JP)
//  bunpou       : konjugasi (pola + kata kerja), membuat kalimat (susun kata), pola (soal kurasi)
//  lainnya      : soal bawaan Recall (dokkai, choukai, kalimat choukai)
// Pengecoh selalu diambil dari data nyata yang sejenis (JLPT + jenis kata sama), bukan teks statis.
// ==============================================================================

import type { ItemMasteryRecord, KanjiItem, KotobaItem, Question, RecallQueueItem, RecallSkill } from '../../types/content';
import { KOTOBA_DATABASE } from '../../data/kotoba';
import { KANJI_DATABASE } from '../../data/kanji';
import { getFusionPatterns, getFusionVerbs } from '../../data/fusion/verbPool';
import { buildConjugationQuestion } from './bunpouEngines';
import { attachRecallQuestion, generateAdaptiveQuestion, pickKotobaDistractors, resolveRecallLabels } from '../../utils/mastery';
import { fisherYatesShuffle } from '../../utils/smartRandomizer';
import type { RecallPlanQuestion } from './plan';

export const SKILL_LABEL: Record<RecallSkill, string> = {
  meaning: 'Tebak Arti',
  writing: 'Menulis',
  reading: 'Yomikata',
  produce: 'Bahasa Jepang',
  conjugation: 'Konjugasi',
  sentence: 'Membuat Kalimat',
  general: 'Ulasan',
};

export const POOL_LABEL = {
  fresh: 'Materi kemarin',
  past: 'Materi lampau',
  grammar: 'Tata bahasa',
  bookmark: 'Ditandai',
} as const;

const firstVariant = (t: string) => t.trim().split(/\s*[/／、,]\s*/)[0].trim();

function mcq(id: string, prompt: string, correct: string, wrong: string[], explanation: string, ruby?: string): Question | null {
  const uniq = Array.from(new Set(wrong.filter(w => w && w !== correct))).slice(0, 3);
  if (uniq.length < 3) return null;
  const options = fisherYatesShuffle([correct, ...uniq]);
  return { id, prompt, options, correctIndex: options.indexOf(correct), difficultyLevel: 2, explanation, ...(ruby ? { ruby } : {}) };
}

/** Pengecoh kotoba yang sejenis, ditambah dari JLPT yang sama bila jenis katanya terlalu sedikit. */
function kotobaDistractors(kt: KotobaItem, n: number, distinct: (k: KotobaItem) => string): KotobaItem[] {
  const seen = new Set([distinct(kt)]);
  const out: KotobaItem[] = [];
  for (let attempt = 0; attempt < 4 && out.length < n; attempt++) {
    for (const k of pickKotobaDistractors(kt, n * 2)) {
      const key = distinct(k);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(k);
      if (out.length >= n) break;
    }
  }
  if (out.length < n) {
    const pool = Object.values(KOTOBA_DATABASE).filter(k => k.jlpt === kt.jlpt);
    for (let i = 0; i < 80 && out.length < n && pool.length > 0; i++) {
      const k = pool[Math.floor(Math.random() * pool.length)];
      const key = distinct(k);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(k);
    }
  }
  return out;
}

function kanjiDistractors(kj: KanjiItem, n: number, distinct: (k: KanjiItem) => string): KanjiItem[] {
  const all = Object.values(KANJI_DATABASE).filter(k => k && k.character !== kj.character);
  const same = all.filter(k => k.jlpt === kj.jlpt);
  const out: KanjiItem[] = [];
  const seen = new Set([distinct(kj)]);
  for (const pool of [same, all]) {
    for (let i = 0; i < 80 && out.length < n && pool.length > 0; i++) {
      const k = pool[Math.floor(Math.random() * pool.length)];
      const key = distinct(k);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(k);
    }
  }
  return out;
}

const kanjiReading = (k: KanjiItem) => [...(k.onyomi || []).slice(0, 2), ...(k.kunyomi || []).slice(0, 2)].join('・');

function kotobaQuestion(kt: KotobaItem, skill: RecallSkill): Question | null {
  const word = firstVariant(kt.word);
  const reading = firstVariant(kt.reading || kt.word);
  if (skill === 'meaning') {
    const w = kotobaDistractors(kt, 3, k => k.meaningId);
    return mcq(`rp_mn_${kt.id}`, `【Tebak Arti】\nApa arti kosakata 「${word}」?`, kt.meaningId, w.map(k => k.meaningId),
      `「${word}」 (${reading}) = ${kt.meaningId}.`);
  }
  if (skill === 'reading') {
    const w = kotobaDistractors(kt, 3, k => firstVariant(k.reading || ''));
    return mcq(`rp_rd_${kt.id}`, `【Yomikata】\nBagaimana cara membaca 「${word}」?`, reading, w.map(k => firstVariant(k.reading)),
      `「${word}」 dibaca ${reading} (${kt.meaningId}).`);
  }
  if (skill === 'produce') {
    const w = kotobaDistractors(kt, 3, k => firstVariant(k.word));
    return mcq(`rp_pd_${kt.id}`, `【Bahasa Jepang】\nApa bahasa Jepangnya "${kt.meaningId}"?`, word, w.map(k => firstVariant(k.word)),
      `"${kt.meaningId}" = 「${word}」 (${reading}).`);
  }
  if (skill === 'writing') {
    // Cadangan pilihan ganda (dipakai bila kata ini belum pernah dilatih menulis di kanvas).
    const w = kotobaDistractors(kt, 3, k => firstVariant(k.word));
    return mcq(`rp_wr_${kt.id}`, `【Menulis】\nBagaimana menulis 「${reading}」 (${kt.meaningId}) dengan benar?`, word, w.map(k => firstVariant(k.word)),
      `Penulisan yang benar: 「${word}」 (${reading}) = ${kt.meaningId}.`);
  }
  return null;
}

function kanjiQuestion(kj: KanjiItem, skill: RecallSkill): Question | null {
  if (skill === 'meaning') {
    const w = kanjiDistractors(kj, 3, k => k.meaningId);
    return mcq(`rp_mn_${kj.id}`, `【Tebak Arti】\nApa arti kanji 「${kj.character}」?`, kj.meaningId, w.map(k => k.meaningId),
      `Kanji 「${kj.character}」 = ${kj.meaningId}.`);
  }
  if (skill === 'reading') {
    const correct = kanjiReading(kj);
    const w = kanjiDistractors(kj, 3, kanjiReading);
    return mcq(`rp_rd_${kj.id}`, `【Yomikata】\nBagaimana cara membaca kanji 「${kj.character}」?`, correct, w.map(kanjiReading),
      `「${kj.character}」 — on: ${(kj.onyomi || []).join('、') || '-'} · kun: ${(kj.kunyomi || []).join('、') || '-'} (${kj.meaningId}).`);
  }
  if (skill === 'produce' || skill === 'writing') {
    const w = kanjiDistractors(kj, 3, k => k.character);
    return mcq(`rp_pd_${kj.id}`, `【${skill === 'writing' ? 'Menulis' : 'Bahasa Jepang'}】\nKanji mana yang berarti "${kj.meaningId}"?`, kj.character, w.map(k => k.character),
      `"${kj.meaningId}" ditulis 「${kj.character}」 (${kanjiReading(kj)}).`);
  }
  return null;
}

/**
 * Bangun kartu tampilan untuk satu soal rencana. `record` = catatan mastery materinya (bila ada).
 * Hasilnya memakai bentuk RecallQueueItem supaya bisa dirender oleh engine Recall yang sudah ada.
 */
export function materializePlanQuestion(q: RecallPlanQuestion, record: ItemMasteryRecord | undefined): RecallQueueItem {
  const labelId = q.itemId || '';
  const { title, subtitle } = labelId && record
    ? resolveRecallLabels(record)
    : labelId
      ? resolveRecallLabels({ itemId: labelId, category: q.category } as ItemMasteryRecord)
      : { title: 'Latihan Konjugasi', subtitle: 'Pola dasar' };
  const base: RecallQueueItem = {
    id: `plan_${q.key}`,
    itemId: q.itemId,
    category: q.category,
    title,
    subtitle,
    reason: q.pool === 'fresh' ? 'NEW_UNTESTED' : 'SRS_DUE',
    reasonText: '',
    urgencyScore: 0,
    priorityTier: 'REVIEW',
    difficultyLevel: Math.min(4, Math.max(1, record?.masteryLevel || 1)) as 1 | 2 | 3 | 4,
    masteryRecord: record,
  };

  // --- kotoba / kanji
  if (q.category === 'kotoba' || q.category === 'kanji') {
    const kt = q.category === 'kotoba' ? KOTOBA_DATABASE[q.itemId] : undefined;
    const kj = q.category === 'kanji' ? KANJI_DATABASE[q.itemId] : undefined;
    if (kt || kj) {
      // Kanvas: kanji selalu bisa ditulis; kotoba memakai kanvas bila sudah pernah berlatih menulisnya.
      if (q.skill === 'writing' && (kj || (record?.writingCount || 0) > 0)) {
        return { ...base, exerciseFormat: 'canvas', sampleQuestion: kt ? kotobaQuestion(kt, 'writing') ?? undefined : undefined };
      }
      const question = kt ? kotobaQuestion(kt, q.skill) : kanjiQuestion(kj!, q.skill);
      if (question) {
        const format = q.skill === 'meaning' ? 'meaning' : q.skill === 'reading' ? 'reading' : q.skill === 'produce' ? 'produce' : 'writing_recall';
        return { ...base, sampleQuestion: question, exerciseFormat: format };
      }
    }
  }

  // --- bunpou
  if (q.category === 'bunpou') {
    if (q.skill === 'conjugation' && q.patternId && q.verbId) {
      const pattern = getFusionPatterns().find(p => p.id === q.patternId);
      const verb = getFusionVerbs().find(v => v.id === q.verbId);
      const question = pattern && verb ? buildConjugationQuestion(pattern, verb, fisherYatesShuffle, 3) : null;
      if (question) {
        return {
          ...base,
          title: q.itemId ? title : `Pola ${pattern!.pattern}`,
          subtitle: q.itemId ? subtitle : 'Latihan konjugasi (pola dasar)',
          sampleQuestion: question,
          exerciseFormat: 'conjugation',
        };
      }
    }
    if (q.skill === 'sentence' && q.itemId) {
      const question = generateAdaptiveQuestion(base, 5);
      if (question.scrambleWords?.length) {
        return { ...base, sampleQuestion: { ...question, prompt: question.prompt.replace('【Level 5: Sentence Production】', '【Membuat Kalimat】') }, exerciseFormat: 'sentence' };
      }
    }
    if (q.itemId) {
      return { ...base, sampleQuestion: generateAdaptiveQuestion(base, Math.min(2, base.difficultyLevel) as 1 | 2), exerciseFormat: 'curated' };
    }
  }

  // --- dokkai / choukai / cadangan: pemilihan engine bawaan Recall
  return attachRecallQuestion({ ...base, difficultyLevel: Math.min(4, base.difficultyLevel) as 1 | 2 | 3 | 4 });
}
