// Soal Cerdas Cermat Kotoba: arti -> ketik kotobanya. Fungsi murni, basis data dioper sebagai argumen.
import * as wanakana from 'wanakana';
import type { KotobaItem } from '../../types/content';

export type QuizLevel = 'ALL' | 'N5' | 'N4' | 'N3' | 'N2' | 'N1';
export const QUIZ_LEVELS: QuizLevel[] = ['N5', 'N4', 'N3', 'N2', 'N1', 'ALL'];

export interface QuizQuestion {
  /** ID kotoba; layar pemain lain mengambil artinya dari basis data sendiri. */
  id: string;
  /** Semua jawaban yang diterima, sudah dinormalkan. */
  answers: string[];
}

const VOWEL_ROWS: Record<string, string> = {
  あ: 'あかさたなはまやらわがざだばぱぁゃ', い: 'いきしちにひみりぎじぢびぴぃ', う: 'うくすつぬふむゆるぐずづぶぷぅゅ',
  え: 'えけせてねへめれげぜでべぺぇ', お: 'おこそとのほもよろをごぞどぼぽぉょ',
};
const VOWEL_OF = new Map(Object.entries(VOWEL_ROWS).flatMap(([v, row]) => [...row].map((ch) => [ch, v] as const)));

/**
 * Samakan bentuk jawaban: romaji & katakana -> hiragana, spasi/tanda dibuang, "ー" -> vokal sebelumnya.
 * Jadi "ko-hi-", "koohii", "コーヒー" sama-sama diterima. Kanji dibiarkan.
 */
export function normalizeAnswer(raw: string): string {
  const text = raw.normalize('NFKC').toLowerCase().replace(/[\s・~〜.。、,]/g, '')
    .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
  // Kana dan kanji dilewati supaya wanakana hanya menyentuh romaji.
  const kana = text.replace(/[a-z'-]+/g, (part) => wanakana.toHiragana(part));
  let out = '';
  for (const ch of kana) out += ch === 'ー' ? VOWEL_OF.get(out.slice(-1)) ?? '' : ch;
  return out;
}

/** Bacaan yang ditampilkan sebagai jawaban; kata kana sering tidak punya `reading`. */
export const kanaOf = (item: KotobaItem): string => (item.reading || item.word || '').trim();

const senses = (meaning: string | undefined): string[] =>
  (meaning || '').toLowerCase().replace(/\([^)]*\)/g, '').split(/[,;/]/).map((s) => s.trim()).filter(Boolean);

function isEligible(item: KotobaItem): boolean {
  const meaning = item.meaningId || '';
  return /^[ぁ-ゖァ-ヶー]{2,8}$/.test(kanaOf(item)) && meaning.length <= 60 && senses(meaning).length > 0
    && !/[ぁ-ヶ一-龯]/.test(meaning); // arti yang memuat tulisan Jepang membocorkan jawaban
}

/**
 * Ambil `count` soal acak dari level itu. Kata lain (level apa pun) yang arti utamanya sama juga diterima,
 * supaya sinonim yang benar tidak disalahkan. Arti utama antarsoal tidak berulang.
 */
export function buildQuizQuestions(db: Record<string, KotobaItem>, level: QuizLevel, count: number, random: () => number = Math.random): QuizQuestion[] {
  const items = Object.values(db);
  const bySense = new Map<string, KotobaItem[]>();
  for (const item of items) {
    for (const s of senses(item.meaningId)) {
      const list = bySense.get(s);
      if (list) list.push(item); else bySense.set(s, [item]);
    }
  }
  const pool = items.filter((i) => (level === 'ALL' || i.jlpt === level) && isEligible(i));
  const used = new Set<string>();
  const out: QuizQuestion[] = [];
  while (out.length < count && pool.length > 0) {
    const i = Math.floor(random() * pool.length);
    const item = pool[i];
    pool[i] = pool[pool.length - 1];
    pool.pop();
    const main = senses(item.meaningId)[0];
    if (used.has(main)) continue;
    used.add(main);
    const answers = new Set<string>();
    for (const w of [item, ...(bySense.get(main) || [])]) {
      for (const form of [w.reading, w.word]) {
        const a = normalizeAnswer(form || '');
        if (a && a.length <= 40) answers.add(a);
      }
    }
    out.push({ id: item.id, answers: [...answers].slice(0, 40) });
  }
  return out;
}

/** Petunjuk: jumlah kana dari awal, huruf pertama setelah setengah waktu. */
export const kanaHint = (kana: string, showFirst: boolean): string[] => [...kana].map((ch, i) => (i === 0 && showFirst ? ch : ''));
