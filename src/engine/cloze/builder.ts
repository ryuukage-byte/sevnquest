// ==============================================================================
// PEMBANGUN LATIHAN RUMPANG DARI DATA DOKKAI
//  1) Kalimat Rumpang : satu kalimat utuh dari bacaan, 4 potongan berurutan di tengah dilubangi.
//  2) Dokkai Rumpang  : satu bacaan, beberapa kata isi dilubangi + 2 pengecoh di bank kata.
// Semua deterministik dari (id, seed): soal yang sama untuk semua pemain/siswa bila seed sama.
// ==============================================================================

import { getDokkaiCollection, findDokkai } from '../dokkaiStudy/collection';
import { DOKKAI_LEVELS, type DokkaiPassage } from '../dokkaiStudy/types';
import { deriveSeed, mulberry32, seededShuffle } from '../../lib/classroomCore';
import { chunkSentence, contentWords, isMeaningfulChunk } from './chunker';
import type { ClozeExercise, ClozeSegment, ClozeWord } from './types';

export const SENTENCE_BLANKS = 4;
export const DOKKAI_DISTRACTORS = 2;
/** Bacaan terlalu panjang tidak nyaman diseret di layar kecil. */
export const DOKKAI_MAX_CHARS = 520;
export const DOKKAI_MIN_CHARS = 60;

export type ClozeLevelFilter = 'ALL' | 'N5_N4' | 'N3' | 'N2' | 'N1';

export function levelMatches(level: string, filter: ClozeLevelFilter): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'N5_N4') return level === 'N5' || level === 'N4';
  return level === filter;
}

// ------------------------------------------------------------------------------ Kalimat

export interface SentenceCandidate {
  id: string;           // `${passageId}#${indeks}`
  passage: DokkaiPassage;
  text: string;
  chunks: string[];
}

const SENTENCE_MIN = 14;
const SENTENCE_MAX = 46;
const CHUNKS_MIN = SENTENCE_BLANKS + 3; // minimal 1 potongan sebelum dan 2 sesudah
const CHUNKS_MAX = 14;

function balancedBrackets(s: string): boolean {
  const pairs: [string, string][] = [['「', '」'], ['『', '』'], ['（', '）'], ['(', ')']];
  return pairs.every(([o, c]) => s.split(o).length === s.split(c).length);
}

/** Pecah teks bacaan menjadi kalimat layak latihan. */
export function sentencesOf(text: string): string[] {
  return text
    .replace(/\r/g, '')
    .split(/\n+/)
    .flatMap(line => line.split(/(?<=[。！？])/))
    .map(s => s.trim())
    .filter(s => {
      if (s.length < SENTENCE_MIN || s.length > SENTENCE_MAX) return false;
      if (!/[。！？]$/.test(s)) return false;
      if (/[A-Za-zＡ-Ｚａ-ｚ]|[0-9０-９]{4,}|[\[\]【】※→]/.test(s)) return false;
      if (!balancedBrackets(s)) return false;
      return (s.match(/[぀-ヿ一-龯]/g) || []).length >= s.length * 0.8;
    });
}

let sentenceCache: SentenceCandidate[] | null = null;

export function getSentencePool(): SentenceCandidate[] {
  if (sentenceCache) return sentenceCache;
  const out: SentenceCandidate[] = [];
  const seen = new Set<string>();
  for (const passage of getDokkaiCollection()) {
    sentencesOf(passage.text).forEach((text, i) => {
      if (seen.has(text)) return;
      const chunks = chunkSentence(text);
      if (chunks.join('') !== text) return;
      if (chunks.length < CHUNKS_MIN || chunks.length > CHUNKS_MAX) return;
      if (!windowStarts(chunks).length) return;
      seen.add(text);
      out.push({ id: `${passage.id}#${i}`, passage, text, chunks });
    });
  }
  sentenceCache = out;
  return out;
}

/** Posisi awal jendela 4 potongan berurutan yang boleh dilubangi (menyisakan 1 di depan dan 1 di belakang). */
function windowStarts(chunks: string[]): number[] {
  const starts: number[] = [];
  for (let s = 1; s + SENTENCE_BLANKS <= chunks.length - 1; s++) {
    const win = chunks.slice(s, s + SENTENCE_BLANKS);
    if (win.every(isMeaningfulChunk)) starts.push(s);
  }
  return starts;
}

export function findSentence(id: string): SentenceCandidate | undefined {
  return getSentencePool().find(s => s.id === id);
}

export function buildSentenceExercise(c: SentenceCandidate, seed: number): ClozeExercise {
  const rng = mulberry32(deriveSeed(seed, c.id));
  const starts = windowStarts(c.chunks);
  // Utamakan jendela yang berisi 4 potongan berbeda-beda (jawaban tidak ambigu) dan terletak di tengah.
  const distinct = starts.filter(s => new Set(c.chunks.slice(s, s + SENTENCE_BLANKS)).size === SENTENCE_BLANKS);
  const pool = distinct.length ? distinct : starts;
  const middle = (c.chunks.length - SENTENCE_BLANKS) / 2;
  const centered = pool.filter(s => Math.abs(s - middle) <= 1.5);
  const choices = centered.length ? centered : pool;
  const start = choices[Math.floor(rng() * choices.length)];

  const segments: ClozeSegment[] = [];
  const answers: string[] = [];
  c.chunks.forEach((text, i) => {
    if (i >= start && i < start + SENTENCE_BLANKS) {
      // Spasi di tepi (kalimat N5 berspasi) tetap jadi teks biasa, bukan bagian kata yang diseret.
      const word = text.trim();
      const lead = text.slice(0, text.indexOf(word));
      const trail = text.slice(lead.length + word.length);
      if (lead) segments.push({ text: lead });
      segments.push({ text: word, blank: answers.length });
      answers.push(word);
      if (trail) segments.push({ text: trail });
    } else {
      segments.push({ text });
    }
  });
  return {
    id: `sentence:${c.id}`,
    kind: 'sentence',
    level: c.passage.level,
    title: 'Lengkapi kalimat',
    sourceLabel: c.passage.sourceLabel,
    passageId: c.passage.id,
    segments,
    answers,
    bank: makeBank(answers, [], rng),
  };
}

// ------------------------------------------------------------------------------ Bacaan

export function usableForDokkaiCloze(p: DokkaiPassage): boolean {
  const len = p.text.replace(/\s/g, '').length;
  return len >= DOKKAI_MIN_CHARS && len <= DOKKAI_MAX_CHARS && contentWords(p.text).length >= 8;
}

export function getDokkaiClozePool(): DokkaiPassage[] {
  return getDokkaiCollection().filter(usableForDokkaiCloze);
}

/** Banyak rumpang menurut panjang bacaan: 4 (pendek) … 8 (panjang). */
export function blankCountFor(textLength: number): number {
  return Math.min(8, Math.max(4, Math.round(textLength / 70)));
}

/** Jarak minimum antar-rumpang (huruf) supaya tidak menumpuk di satu tempat. */
const MIN_GAP = 14;

export function buildDokkaiExercise(p: DokkaiPassage, seed: number): ClozeExercise {
  const rng = mulberry32(deriveSeed(seed, p.id));
  const text = p.text.replace(/\r/g, '').trim();
  const words = contentWords(text);
  const want = Math.min(blankCountFor(text.length), words.length);

  // Utamakan kata yang ada di glosarium bacaan (kosakata kunci), lalu kata isi lain; jaga jarak & ragam.
  const vocab = new Set((p.vocabularyList ?? []).map(v => v.word));
  const order = seededShuffle(words, rng).sort((a, b) => Number(vocab.has(b.text)) - Number(vocab.has(a.text)));
  const picked: typeof words = [];
  const usedTexts = new Set<string>();
  for (const w of order) {
    if (picked.length >= want) break;
    if (usedTexts.has(w.text)) continue;
    if (picked.some(x => Math.abs(x.start - w.start) < MIN_GAP)) continue;
    picked.push(w);
    usedTexts.add(w.text);
  }
  picked.sort((a, b) => a.start - b.start);

  const segments: ClozeSegment[] = [];
  const answers: string[] = [];
  let cursor = 0;
  for (const w of picked) {
    if (w.start > cursor) segments.push({ text: text.slice(cursor, w.start) });
    segments.push({ text: w.text, blank: answers.length });
    answers.push(w.text);
    cursor = w.end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor) });

  // Pengecoh: kata isi lain dari bacaan yang sama (tidak sama dengan jawaban mana pun).
  const decoyPool = seededShuffle(
    [...new Set(words.map(w => w.text))].filter(t => !usedTexts.has(t)),
    rng,
  );
  const decoys = decoyPool.slice(0, DOKKAI_DISTRACTORS);
  if (decoys.length < DOKKAI_DISTRACTORS) {
    for (const other of seededShuffle(getDokkaiClozePool().filter(o => o.id !== p.id && o.level === p.level), rng).slice(0, 6)) {
      for (const w of contentWords(other.text)) {
        if (decoys.length >= DOKKAI_DISTRACTORS) break;
        if (!usedTexts.has(w.text) && !decoys.includes(w.text) && !text.includes(w.text)) decoys.push(w.text);
      }
      if (decoys.length >= DOKKAI_DISTRACTORS) break;
    }
  }

  return {
    id: `dokkai:${p.id}`,
    kind: 'dokkai',
    level: p.level,
    title: p.title,
    sourceLabel: p.sourceLabel,
    passageId: p.id,
    segments,
    answers,
    bank: makeBank(answers, decoys, rng),
  };
}

// ------------------------------------------------------------------------------ Umum

function makeBank(answers: string[], decoys: string[], rng: () => number): ClozeWord[] {
  const words = [...answers, ...decoys].map((text, i) => ({ id: `w${i}`, text }));
  // Acak, lalu pastikan urutan awal bank tidak kebetulan sama dengan urutan jawaban.
  let shuffled = seededShuffle(words, rng);
  for (let tries = 0; tries < 4 && words.length > 1 && shuffled.every((w, i) => w.text === (answers[i] ?? w.text)); tries++) {
    shuffled = seededShuffle(words, rng);
  }
  return shuffled;
}

export interface PickOptions {
  count: number;
  seed: number;
  level?: ClozeLevelFilter;
}

/** Pilih beberapa soal berbeda (acak berseed), jauhkan dari pengulangan bacaan yang sama. */
export function pickSentenceExercises({ count, seed, level = 'ALL' }: PickOptions): ClozeExercise[] {
  const rng = mulberry32(deriveSeed(seed, 'pick-sentence'));
  const pool = seededShuffle(getSentencePool().filter(s => levelMatches(s.passage.level, level)), rng);
  const usedPassages = new Set<string>();
  const out: SentenceCandidate[] = [];
  for (const s of pool) {
    if (out.length >= count) break;
    if (usedPassages.has(s.passage.id)) continue;
    usedPassages.add(s.passage.id);
    out.push(s);
  }
  for (const s of pool) { // pool kecil: boleh bacaan yang sama
    if (out.length >= count) break;
    if (!out.includes(s)) out.push(s);
  }
  return out.map(s => buildSentenceExercise(s, seed));
}

export function pickDokkaiExercises({ count, seed, level = 'ALL' }: PickOptions): ClozeExercise[] {
  const rng = mulberry32(deriveSeed(seed, 'pick-dokkai'));
  const pool = seededShuffle(getDokkaiClozePool().filter(p => levelMatches(p.level, level)), rng);
  return pool.slice(0, count).map(p => buildDokkaiExercise(p, seed));
}

/** Pembuat ulang dari id yang tersimpan (tugas guru / sesi yang dilanjutkan). */
export function buildExerciseById(id: string, seed: number): ClozeExercise | null {
  if (id.startsWith('sentence:')) {
    const s = findSentence(id.slice('sentence:'.length));
    return s ? buildSentenceExercise(s, seed) : null;
  }
  if (id.startsWith('dokkai:')) {
    const p = findDokkai(id.slice('dokkai:'.length));
    return p && usableForDokkaiCloze(p) ? buildDokkaiExercise(p, seed) : null;
  }
  return null;
}

/** Jumlah soal tersedia per level (untuk layar pemilihan). */
export function countAvailable(kind: 'sentence' | 'dokkai'): Record<ClozeLevelFilter, number> {
  const levels = kind === 'sentence' ? getSentencePool().map(s => s.passage.level) : getDokkaiClozePool().map(p => p.level);
  const n = (f: ClozeLevelFilter) => levels.filter(l => levelMatches(l, f)).length;
  return { ALL: levels.length, N5_N4: n('N5_N4'), N3: n('N3'), N2: n('N2'), N1: n('N1') };
}

export { DOKKAI_LEVELS };
