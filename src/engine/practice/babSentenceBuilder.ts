// ==============================================================================
// SUSUN KALIMAT PER BAB — latihan menyusun kalimat dari pola & kotoba satu bab
// ==============================================================================
//
// Kalimat diambil dari bank kalimat Minna no Nihongo (data/minnaLessons.ts):
//  - hanya pola dan kosakata bab itu (tidak meminjam kata dari bab lain),
//  - isian slot diutamakan dari kotoba yang ada di deck pemain,
//  - urut per bab (Bab 1 → Bab 2 → …), kalimat dalam bab urut sesuai buku.

import type { SentencePracticeExercise, SentenceTile } from '../types';
import type { UserDeck } from '../../types/rpg';
import type { MinnaSentence } from '../../data/minnaLessons';
import {
  getMinnaBabMaterials,
  MinnaBabMaterial,
  parseOption,
  parseToken,
  ParsedToken,
  ParsedOption,
  resolveKotobaId,
  splitSentence,
  slotName,
  sentenceKeys,
  babFromChapterId,
  getKotobaLite,
} from '../../data/minnaMaterials';
import { BUNPOU_DATABASE } from '../../data/bunpou';

/** Partikel yang berdiri sebagai balok sendiri. */
const PARTICLES = new Set(['は', 'が', 'を', 'に', 'で', 'へ', 'と', 'や', 'も', 'の', 'から', 'まで', 'より', 'か', 'ね', 'よ']);

/** Partikel yang sering tertukar → dipakai sebagai balok pengecoh. */
const CONFUSABLE: Record<string, string> = {
  'は': 'が', 'が': 'を', 'を': 'が', 'に': 'で', 'で': 'に', 'へ': 'を', 'と': 'や', 'や': 'と',
  'も': 'は', 'の': 'が', 'から': 'まで', 'まで': 'から', 'より': 'ほど',
};

/** Urutan partikel yang paling layak dijadikan pengecoh. */
const PARTICLE_PRIORITY = ['を', 'に', 'で', 'へ', 'と', 'から', 'まで', 'より', 'や', 'も', 'の', 'が', 'は'];

export interface BabExerciseOptions {
  deck?: UserDeck;
  /** Jumlah soal. Bila tidak diisi: satu putaran semua kalimat bab terpilih. */
  count?: number;
  /** Paksa bab tertentu (mis. dari tombol di Kurikulum Resmi). */
  babs?: number[];
  /** Tambahkan balok pengecoh (default true). */
  includeDistractors?: boolean;
  rng?: () => number;
}

function deckSets(deck?: UserDeck) {
  const kotoba = new Set<string>();
  const bunpou = new Set<string>();
  for (const it of deck?.items || []) {
    if (it.category === 'kotoba') kotoba.add(it.id);
    else if (it.category === 'bunpou') bunpou.add(it.id);
  }
  return { kotoba, bunpou };
}

/**
 * Bab mana yang cocok dengan deck ini?
 * - Deck bab resmi (atau salinannya) → tepat bab itu.
 * - Deck lain → bab yang pola/kotobanya paling banyak beririsan dengan deck.
 */
export function selectBabsForDeck(deck: UserDeck | undefined): number[] {
  if (!deck) return [];
  const direct = babFromChapterId(deck.sourceChapterId) ?? babFromChapterId(deck.id);
  if (direct) return [direct];

  const { kotoba, bunpou } = deckSets(deck);
  if (kotoba.size === 0 && bunpou.size === 0) return [];

  const scored = getMinnaBabMaterials().map(m => {
    const g = m.bunpouIds.filter(id => bunpou.has(id)).length;
    const v = m.kotobaIds.filter(id => kotoba.has(id)).length;
    return { bab: m.lesson.bab, score: g * 3 + v };
  });
  const top = Math.max(0, ...scored.map(s => s.score));
  if (top < 3) return [];
  return scored
    .filter(s => s.score >= 3 && s.score >= top * 0.4)
    .map(s => s.bab)
    .sort((a, b) => a - b);
}

/** Kalimat bab yang relevan dengan deck (deck bab resmi: semua kalimat bab). */
function sentencesFor(material: MinnaBabMaterial, deck: UserDeck | undefined, exactBab: boolean): MinnaSentence[] {
  const all = material.lesson.sentences;
  if (!deck || exactBab) return all;
  const { kotoba, bunpou } = deckSets(deck);
  const relevant = all.filter(s =>
    (s.g && bunpou.has(s.g)) || sentenceKeys(s).some(k => {
      const id = resolveKotobaId(k);
      return !!id && kotoba.has(id);
    })
  );
  return relevant.length ? relevant : all;
}

/** Banyak kalimat yang bisa dilatih dari deck ini (0 = tidak ada bab yang cocok). */
export function countBabSentencesForDeck(deck: UserDeck | undefined): number {
  const babs = selectBabsForDeck(deck);
  if (!babs.length) return 0;
  const exact = babs.length === 1 && (babFromChapterId(deck?.sourceChapterId) ?? babFromChapterId(deck?.id)) !== null;
  const mats = getMinnaBabMaterials();
  return babs.reduce((n, bab) => {
    const m = mats.find(x => x.lesson.bab === bab);
    return n + (m ? sentencesFor(m, deck, exact).length : 0);
  }, 0);
}

function pick<T>(list: T[], rng: () => number): T {
  return list[Math.floor(rng() * list.length) % list.length];
}

function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** Pilih isian slot: utamakan pilihan yang kotobanya ada di deck. */
function chooseOption(options: ParsedOption[], deckKotoba: Set<string>, rng: () => number): ParsedOption {
  const inDeck = options.filter(o => o.tokens.some(t => {
    const id = resolveKotobaId(t.key);
    return !!id && deckKotoba.has(id);
  }));
  return pick(inDeck.length ? inDeck : options, rng);
}

/** Bangun satu soal Susun Kalimat dari kalimat bab. */
export function buildBabExercise(
  material: MinnaBabMaterial,
  sentence: MinnaSentence,
  opts: { deckKotoba?: Set<string>; includeDistractors?: boolean; rng?: () => number; serial?: number } = {}
): SentencePracticeExercise {
  const rng = opts.rng || Math.random;
  const deckKotoba = opts.deckKotoba || new Set<string>();
  const { lesson } = material;

  const tokens: ParsedToken[] = [];
  const meanings: Record<string, string> = {};
  for (const raw of splitSentence(sentence.jp)) {
    const slot = slotName(raw);
    if (slot) {
      const options = (sentence.s?.[slot] || []).map(parseOption);
      if (!options.length) continue;
      const chosen = chooseOption(options, deckKotoba, rng);
      meanings[slot] = chosen.meaning;
      tokens.push(...chosen.tokens);
    } else {
      tokens.push(parseToken(raw));
    }
  }

  const serial = opts.serial ?? 0;
  const tiles: SentenceTile[] = tokens.map((t, i) => ({
    id: `bab${lesson.bab}_${serial}_t${i}`,
    text: t.text,
    reading: t.reading !== t.text ? t.reading : undefined,
    role: PARTICLES.has(t.text) ? 'particle' : i === tokens.length - 1 ? 'grammar_suffix' : 'subject',
    isDistractor: false,
  }));

  const ordered = tiles.map(t => t.id);

  if (opts.includeDistractors !== false) {
    const texts = new Set(tokens.map(t => t.text));
    // Pengecoh 1: partikel yang sering tertukar (utamakan を/に/で/へ, inti pola bab awal).
    const particle = PARTICLE_PRIORITY
      .map(pt => tokens.find(t => t.text === pt))
      .find(t => t && CONFUSABLE[t.text] && !texts.has(CONFUSABLE[t.text]));
    if (particle) {
      const wrong = CONFUSABLE[particle.text];
      const used = [...new Set(tokens.filter(t => PARTICLES.has(t.text)).map(t => `「${t.text}」`))].join('');
      tiles.push({
        id: `bab${lesson.bab}_${serial}_dp`,
        text: wrong,
        role: 'distractor',
        isDistractor: true,
        hint: `Partikel 「${wrong}」 tidak dipakai di kalimat ini. Partikel yang dipakai: ${used}. Perhatikan lagi partikel setelah tiap kata benda.`,
      });
    }
    // Pengecoh 2: kosakata lain dari bab yang sama (melatih kotoba bab).
    const usedIds = new Set(tokens.map(t => resolveKotobaId(t.key)).filter(Boolean) as string[]);
    const candidates = material.kotobaIds
      .filter(id => !usedIds.has(id))
      .map(id => ({ id, lite: getKotobaLite(id) }))
      .filter(c => c.lite && !texts.has(c.lite.word));
    const preferred = candidates.filter(c => deckKotoba.has(c.id));
    const extra = (preferred.length ? preferred : candidates);
    if (extra.length) {
      const w = pick(extra, rng).lite!;
      tiles.push({
        id: `bab${lesson.bab}_${serial}_dw`,
        text: w.word,
        reading: w.reading !== w.word ? w.reading : undefined,
        role: 'distractor',
        isDistractor: true,
        hint: `「${w.word}」 adalah kotoba Bab ${lesson.bab}, tetapi tidak dipakai di kalimat ini.`,
      });
    }
  }

  // Acak urutan balok di bank.
  const shuffled = [...tiles];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const endsOpen = /[？！?!]$/.test(tokens[tokens.length - 1]?.text || '');
  const jp = tokens.map(t => t.text).join('') + (endsOpen ? '' : '。');
  const reading = tokens.map(t => t.reading).join('') + (endsOpen ? '' : '。');

  let meaningId = sentence.id;
  for (const [slot, m] of Object.entries(meanings)) meaningId = meaningId.split(`{${slot}}`).join(m);
  meaningId = capitalize(meaningId);

  const grammar = sentence.g ? BUNPOU_DATABASE[sentence.g] : undefined;
  const patternName = grammar?.title || sentence.p || lesson.titleJp;
  const formula = grammar?.formula ? ` (${grammar.formula})` : '';

  return {
    id: `exercise_bab${lesson.bab}_${serial}_${Date.now()}`,
    patternId: sentence.g || `minna_bab_${lesson.bab}`,
    patternTitle: `Bab ${lesson.bab} · ${patternName}`,
    promptMeaningId: meaningId,
    promptMeaningEn: meaningId,
    targetSentenceJp: jp,
    targetSentenceReading: reading,
    availableTiles: shuffled,
    validSequences: [ordered],
    hint: `Bab ${lesson.bab} (${lesson.title}) · pola 「${patternName}」${formula}.`,
    grammarExplanation: grammar?.meaningId || lesson.summary,
    bab: lesson.bab,
  };
}

/**
 * Bangun deretan soal Susun Kalimat, urut per bab.
 * Mengembalikan [] bila deck tidak cocok dengan bab mana pun.
 */
export function buildBabSentenceExercises(opts: BabExerciseOptions): SentencePracticeExercise[] {
  const rng = opts.rng || Math.random;
  const babs = (opts.babs && opts.babs.length ? [...opts.babs] : selectBabsForDeck(opts.deck)).sort((a, b) => a - b);
  if (!babs.length) return [];

  const exact = !!opts.babs?.length ||
    (babs.length === 1 && (babFromChapterId(opts.deck?.sourceChapterId) ?? babFromChapterId(opts.deck?.id)) !== null);
  const { kotoba } = deckSets(opts.deck);
  const mats = getMinnaBabMaterials();

  const perBab = babs
    .map(bab => mats.find(m => m.lesson.bab === bab))
    .filter((m): m is MinnaBabMaterial => !!m)
    .map(m => ({ material: m, sentences: sentencesFor(m, opts.deck, exact) }))
    .filter(x => x.sentences.length);
  if (!perBab.length) return [];

  const total = perBab.reduce((n, x) => n + x.sentences.length, 0);
  const count = Math.max(1, opts.count ?? total);

  // Bagi kuota rata per bab (sisa ke bab awal), lalu isi urut per bab.
  const base = Math.floor(count / perBab.length);
  let rest = count % perBab.length;
  const out: SentencePracticeExercise[] = [];
  let serial = 0;
  for (const { material, sentences } of perBab) {
    const quota = base + (rest > 0 ? 1 : 0);
    if (rest > 0) rest--;
    for (let i = 0; i < quota; i++) {
      // Lewat satu putaran: kalimat diulang dengan isian slot yang berbeda.
      const sentence = sentences[i % sentences.length];
      out.push(buildBabExercise(material, sentence, {
        deckKotoba: kotoba,
        includeDistractors: opts.includeDistractors,
        rng,
        serial: serial++,
      }));
    }
  }
  return out;
}
