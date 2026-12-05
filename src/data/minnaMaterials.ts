// ==============================================================================
// MINNA NO NIHONGO — PENGHUBUNG DATA BAB KE KAMUS (kotoba / kanji / bunpou)
// ==============================================================================
//
// Menerjemahkan token di `minnaLessons.ts` menjadi balok kata (teks + furigana) dan
// mencari ID kotoba/kanji di kamus, sehingga setiap bab punya daftar materi yang nyata.

import kotobaDb from './db/kotoba.json';
import kanjiDb from './db/kanji.json';
import { MINNA_LESSONS, MinnaLesson, MinnaSentence } from './minnaLessons';

export interface LookupKey {
  word: string;
  reading?: string;
}

export interface ParsedToken {
  /** Teks balok (yang disusun). */
  text: string;
  /** Bacaan kana balok (sama dengan teks bila tanpa furigana). */
  reading: string;
  /** Kunci kamus kotoba, bila token ini sebuah kosakata. */
  key?: LookupKey;
}

export interface ParsedOption {
  tokens: ParsedToken[];
  /** Arti Indonesia untuk mengisi {slot} di terjemahan. */
  meaning: string;
}

const PUNCT_TAIL = /[、。？！?!]+$/;
const HAS_KANJI_OR_KATAKANA = /[㐀-鿿ァ-ヺー]/;
const SLOT_RE = /^\{(\w+)\}$/;

/** Ubah katakana ke hiragana agar bacaan bisa dibandingkan. */
export function toHira(s: string): string {
  return (s || '').replace(/[ァ-ヶ]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

/** `teks(baca)akhiran@kata:baca` → balok + kunci kamus. */
export function parseToken(raw: string): ParsedToken {
  let display = raw;
  let lookup: string | undefined;
  const at = raw.indexOf('@');
  if (at >= 0) {
    display = raw.slice(0, at);
    lookup = raw.slice(at + 1);
    // Tanda baca yang ditulis setelah kunci kamus tetap milik balok (降ったら(ふったら)@降る:ふる、).
    const tail = lookup.match(PUNCT_TAIL);
    if (tail) {
      lookup = lookup.slice(0, -tail[0].length);
      display += tail[0];
    }
  }
  const m = display.match(/^([^()]*)\(([^()]+)\)(.*)$/);
  const text = m ? m[1] + m[3] : display;
  const reading = m ? m[2] + m[3] : display;

  let key: LookupKey | undefined;
  if (lookup) {
    const [word, rd] = lookup.split(':');
    key = { word, reading: rd || undefined };
  } else if (HAS_KANJI_OR_KATAKANA.test(text)) {
    key = { word: text.replace(PUNCT_TAIL, ''), reading: reading.replace(PUNCT_TAIL, '') };
  }
  return { text, reading, key };
}

/** `tok_tok=arti` → token-token pilihan slot + artinya. */
export function parseOption(raw: string): ParsedOption {
  const eq = raw.lastIndexOf('=');
  const body = eq >= 0 ? raw.slice(0, eq) : raw;
  const meaning = eq >= 0 ? raw.slice(eq + 1) : body;
  return { tokens: body.split('_').filter(Boolean).map(parseToken), meaning };
}

/** Potong kalimat bab menjadi token mentah (slot dibiarkan `{nama}`). */
export function splitSentence(jp: string): string[] {
  return jp.trim().split(/\s+/);
}

export function slotName(rawToken: string): string | null {
  const m = rawToken.match(SLOT_RE);
  return m ? m[1] : null;
}

// ------------------------------------------------------------------
// Pencarian kamus kotoba
// ------------------------------------------------------------------
interface KotobaLite {
  id: string;
  word: string;
  reading?: string;
  jlpt?: string;
  level?: string;
}

let byWord: Map<string, KotobaLite[]> | null = null;
let byReading: Map<string, KotobaLite[]> | null = null;

function buildIndex() {
  byWord = new Map();
  byReading = new Map();
  for (const raw of Object.values(kotobaDb as Record<string, KotobaLite>)) {
    if (!raw || !raw.id || !raw.word) continue;
    const w = raw.word.trim();
    if (!byWord.has(w)) byWord.set(w, []);
    byWord.get(w)!.push(raw);
    // Entri yang ditulis kana sering tidak punya `reading`: pakai kata itu sendiri.
    const r = toHira((raw.reading || w).trim());
    if (r) {
      if (!byReading.has(r)) byReading.set(r, []);
      byReading.get(r)!.push(raw);
    }
  }
}

function rank(k: KotobaLite): number {
  const lv = k.jlpt || k.level || '';
  const levelRank = lv === 'N5' ? 0 : lv === 'N4' ? 1 : lv === 'N3' ? 2 : 3;
  const trainPenalty = k.id.startsWith('kt_train_') ? 10 : 0;
  return levelRank + trainPenalty;
}

function best(list: KotobaLite[]): KotobaLite | undefined {
  return [...list].sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id))[0];
}

const resolveCache = new Map<string, string | null>();

function readingOf(k: KotobaLite): string {
  return toHira(k.reading || k.word);
}

function lookupOnce(word: string, reading: string | undefined): KotobaLite | undefined {
  const byW = byWord!.get(word) || [];
  if (byW.length) {
    // Bacaan yang cocok diutamakan, lalu level paling dasar.
    const score = (k: KotobaLite) => rank(k) + (reading && readingOf(k) !== reading ? 2 : 0);
    return [...byW].sort((a, b) => score(a) - score(b) || a.id.localeCompare(b.id))[0];
  }
  // Kata ditulis kana tetapi kamus memakai kanji (atau sebaliknya): cocokkan lewat bacaan.
  const r = reading || toHira(word);
  const viaReading = (byReading!.get(r) || []).filter(k => rank(k) <= 1);
  if (viaReading.length === 1 || (viaReading.length > 1 && !HAS_KANJI_OR_KATAKANA.test(word))) {
    return best(viaReading);
  }
  // Ejaan kanji lain (奇麗/綺麗): satu-satunya entri dasar berbacaan sama.
  const anyLevel = byReading!.get(r) || [];
  const kanaEntry = anyLevel.find(k => toHira(k.word) === r && rank(k) <= 1);
  return kanaEntry;
}

/** Cari ID kotoba untuk sebuah kunci (`kata` + bacaan opsional). */
export function resolveKotobaId(key: LookupKey | undefined): string | undefined {
  if (!key || !key.word) return undefined;
  const cacheKey = `${key.word}:${key.reading || ''}`;
  if (resolveCache.has(cacheKey)) return resolveCache.get(cacheKey) || undefined;
  if (!byWord) buildIndex();

  const reading = key.reading ? toHira(key.reading) : undefined;
  let hit = lookupOnce(key.word, reading);
  // Kata kerja する: kamus menyimpan kata bendanya (心配する → 心配).
  if (!hit && key.word.endsWith('する') && key.word.length > 2) {
    hit = lookupOnce(key.word.slice(0, -2), reading?.endsWith('する') ? reading.slice(0, -2) : undefined);
  }
  resolveCache.set(cacheKey, hit ? hit.id : null);
  return hit?.id;
}

/** Ambil kata/bacaan/arti kotoba dari ID (untuk balok pengecoh). */
export function getKotobaLite(id: string): { word: string; reading: string } | undefined {
  const raw = (kotobaDb as Record<string, KotobaLite>)[id];
  if (!raw) return undefined;
  return { word: raw.word, reading: raw.reading || raw.word };
}

// ------------------------------------------------------------------
// Kanji per bab (dari kanji yang muncul di kotoba bab)
// ------------------------------------------------------------------
const kanjiByChar = new Map<string, { id: string; jlpt?: string }>();
for (const k of Object.values(kanjiDb as Record<string, { id?: string; character: string; jlpt?: string }>)) {
  if (k && k.character && !kanjiByChar.has(k.character)) {
    kanjiByChar.set(k.character, { id: k.id || k.character, jlpt: k.jlpt });
  }
}

// ------------------------------------------------------------------
// Materi per bab
// ------------------------------------------------------------------
export interface MinnaBabMaterial {
  lesson: MinnaLesson;
  /** Kotoba bab (urut: daftar inti, lalu yang muncul di kalimat). */
  kotobaIds: string[];
  /** Pola bab (urut kemunculan di bab). */
  bunpouIds: string[];
  /** Kanji baru dari kotoba bab. */
  kanjiIds: string[];
}

/** Semua kunci kamus yang dipakai sebuah kalimat (token tetap + semua pilihan slot). */
export function sentenceKeys(sentence: MinnaSentence): LookupKey[] {
  const keys: LookupKey[] = [];
  for (const raw of splitSentence(sentence.jp)) {
    const slot = slotName(raw);
    if (slot) {
      for (const opt of sentence.s?.[slot] || []) {
        for (const t of parseOption(opt).tokens) if (t.key) keys.push(t.key);
      }
    } else {
      const t = parseToken(raw);
      if (t.key) keys.push(t.key);
    }
  }
  return keys;
}

function vocabKey(entry: string): LookupKey {
  const [word, reading] = entry.split(':');
  return { word, reading: reading || undefined };
}

let materialsCache: MinnaBabMaterial[] | null = null;

export function getMinnaBabMaterials(): MinnaBabMaterial[] {
  if (materialsCache) return materialsCache;
  const seenKanjiByBook: Record<'I' | 'II', Set<string>> = { I: new Set(), II: new Set() };

  materialsCache = MINNA_LESSONS.map(lesson => {
    const kotobaIds: string[] = [];
    const seen = new Set<string>();
    const add = (id: string | undefined) => {
      if (id && !seen.has(id)) {
        seen.add(id);
        kotobaIds.push(id);
      }
    };
    lesson.vocab.forEach(v => add(resolveKotobaId(vocabKey(v))));
    lesson.sentences.forEach(s => sentenceKeys(s).forEach(k => add(resolveKotobaId(k))));

    const book = lesson.bab <= 25 ? 'I' : 'II';
    const allowed = book === 'I' ? ['N5'] : ['N5', 'N4'];
    const kanjiIds: string[] = [];
    const kotobaMap = kotobaDb as Record<string, KotobaLite>;
    for (const id of kotobaIds) {
      for (const ch of kotobaMap[id]?.word || '') {
        const k = kanjiByChar.get(ch);
        if (!k || !allowed.includes(k.jlpt || '') || seenKanjiByBook[book].has(ch)) continue;
        seenKanjiByBook[book].add(ch);
        kanjiIds.push(k.id);
      }
    }

    return {
      lesson,
      kotobaIds,
      bunpouIds: [...new Set(lesson.grammar)],
      kanjiIds: kanjiIds.slice(0, 15),
    };
  });
  return materialsCache;
}

/** ID bab (chapter) di Buku Kurikulum Resmi. */
export function minnaChapterId(bab: number): string {
  return `ch_minna_b${String(bab).padStart(2, '0')}`;
}

/** Nomor bab dari ID chapter Minna, atau null. */
export function babFromChapterId(chapterId: string | undefined): number | null {
  const m = chapterId?.match(/^ch_minna_b(\d{2})$/);
  return m ? Number(m[1]) : null;
}
