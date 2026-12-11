// ==============================================================================
// RECALL — RENCANA HARIAN & MINGGUAN
//
// HARIAN (dibuat sekali per hari saat Recall pertama dibuka, lalu dibekukan & disimpan):
//  - ±70% "materi kemarin": materi yang sudah memenuhi syarat dipelajari (engine/recall/learned) SEBELUM hari ini
//    dan belum pernah menjalani Recall. kotoba/kanji mendapat paket 4 soal: menulis, tebak bahasa Jepang,
//    yomikata, arti (yomikata dilewati bila tidak ada kanji yang perlu dibaca).
//  - Tata bahasa: soal KONJUGASI selalu ada (pola yang dipelajari didahulukan; tanpa itu pola acak dasar),
//    soal MEMBUAT KALIMAT untuk pola yang dipelajari 7 hari terakhir.
//  - ±30% "materi lampau": materi yang sudah pernah di-Recall, urut prioritas SRS (kritis, lemah, jatuh tempo,
//    lama tak disentuh), 1 soal per materi dengan jenis soal terlemahnya.
// MINGGUAN (dibuka tiap Jumat 18.00 = malam Sabtu): default 100 soal (bisa diubah). Materi DITANDAI dulu,
//  sisanya diisi materi lampau yang sudah dipelajari. Soal disebar bergiliran: putaran 1 = satu soal untuk
//  tiap materi, putaran 2 = jenis soal berikutnya, dst.
//
// Jadwal SRS tidak digeser per soal. Setelah semua soal sebuah materi di rencana terjawab, hasilnya dicatat
// SEKALI (skor = benar / total soal materi itu): satu salah = jadwal turun, semua benar = jadwal naik.
// ==============================================================================

import type { ItemMasteryRecord, RecallSkill, RecallSkillStat } from '../../types/content';
import type { PlayerStats, UserDeck } from '../../types/rpg';
import { KOTOBA_DATABASE } from '../../data/kotoba';
import { KANJI_DATABASE } from '../../data/kanji';
import { BUNPOU_DATABASE } from '../../data/bunpou';
import { getFusionPatterns, getFusionVerbs } from '../../data/fusion/verbPool';
import { conjugateVerb } from '../morphology/inflectionEngine';
import type { ConjugationForm } from '../types';
import { getFusionPatternForBunpou } from './bunpouEngines';
import { meetsLearnThreshold } from './learned';
import { buildSmartRecallQueue, hasPracticed, recordItemAttempt } from '../../utils/mastery';
import { DEFAULT_BOOKMARK_DECK_ID } from '../../utils/decks';
import { recordRecallAnswer } from './session';
import { fisherYatesShuffle } from '../../utils/smartRandomizer';

export type RecallCategory = 'bunpou' | 'kotoba' | 'kanji' | 'dokkai' | 'choukai';
export type RecallPlanKind = 'daily' | 'weekly';
export type RecallPool = 'fresh' | 'past' | 'grammar' | 'bookmark';

export const RECALL_PLAN_LIMITS = {
  /** Porsi materi kemarin dalam sesi harian. */
  freshShare: 0.7,
  /** Sesi harian tanpa materi kemarin: jumlah soal materi lampau. */
  pastOnlySize: 15,
  /** Batas soal konjugasi / membuat kalimat per hari. */
  maxConjugation: 3,
  maxSentence: 3,
  /** "Dipelajari minggu ini" untuk soal membuat kalimat. */
  sentenceWindowDays: 7,
  extraSize: 5,
  weeklyDefaultSize: 100,
  weeklyMinSize: 10,
  weeklyMaxSize: 300,
  /** Jumat (5), mulai pukul 18.00 waktu lokal. */
  weeklyOpenWeekday: 5,
  weeklyOpenHour: 18,
} as const;

export const WEEKLY_SIZE_OPTIONS = [50, 100, 150, 200] as const;

export interface RecallPlanQuestion {
  /** Unik di dalam rencana: `<kategori>:<itemId>|<skill>` (konjugasi acak: `grammar:<pola>:<kata kerja>|conjugation`). */
  key: string;
  /** Materi yang dinilai; kosong untuk soal latihan yang tidak terkait materi yang dipelajari (pola acak). */
  itemId: string;
  category: RecallCategory;
  skill: RecallSkill;
  pool: RecallPool;
  /** Konjugasi: pola Fusion & kata kerja yang dipakai. */
  patternId?: string;
  verbId?: string;
}

export interface RecallPlanState {
  kind: RecallPlanKind;
  /** Harian: tanggal lokal YYYY-MM-DD. Mingguan: tanggal Jumat pembukaannya. */
  periodKey: string;
  createdAt: string;
  questions: RecallPlanQuestion[];
  /** key soal -> benar/salah. */
  results: Record<string, boolean>;
  /** Kunci materi (`<kategori>:<itemId>`) yang hasilnya sudah dicatat ke mastery/SRS. */
  committed: string[];
}

export interface RecallPlans {
  daily?: RecallPlanState;
  weekly?: RecallPlanState;
}

// ---------------------------------------------------------------- utilitas tanggal

export function localDateOf(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function dateOfIso(iso: string | undefined): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? localDateOf(new Date(t)) : null;
}

/** Jumat 18.00 terakhir yang sudah lewat (awal periode Recall Mingguan yang sedang berjalan). */
export function currentWeeklyOpening(now: Date): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), RECALL_PLAN_LIMITS.weeklyOpenHour, 0, 0, 0);
  const back = (d.getDay() - RECALL_PLAN_LIMITS.weeklyOpenWeekday + 7) % 7;
  d.setDate(d.getDate() - back);
  if (d.getTime() > now.getTime()) d.setDate(d.getDate() - 7);
  return d;
}

export function nextWeeklyOpening(now: Date): Date {
  const d = currentWeeklyOpening(now);
  d.setDate(d.getDate() + 7);
  return d;
}

export function weeklyPeriodKey(now: Date): string {
  return localDateOf(currentWeeklyOpening(now));
}

/**
 * Recall Mingguan bisa DIMULAI dari Jumat 18.00 sampai Minggu 23.59 (akhir pekan). Rencana yang sudah dimulai
 * boleh dilanjutkan sampai periode berikutnya dibuka.
 */
let weeklyWindowForced = false;
/** Khusus uji admin: anggap jendela Recall Mingguan terbuka (hanya di memori; hilang saat halaman dimuat ulang). */
export function setWeeklyWindowForced(v: boolean): void { weeklyWindowForced = v; }
export function isWeeklyWindowForced(): boolean { return weeklyWindowForced; }

export function isWeeklyStartWindow(now: Date): boolean {
  if (weeklyWindowForced) return true;
  const open = currentWeeklyOpening(now);
  const close = new Date(open.getFullYear(), open.getMonth(), open.getDate() + 3, 0, 0, 0, 0); // Senin 00.00
  return now.getTime() >= open.getTime() && now.getTime() < close.getTime();
}

// ---------------------------------------------------------------- materi yang dipelajari

export interface RecallMaterialInput {
  itemMastery?: Record<string, ItemMasteryRecord>;
  userDecks?: UserDeck[];
  targetJlpt?: PlayerStats['targetJlpt'];
}

interface Material {
  ref: string; // `${category}:${itemId}`
  itemId: string;
  category: RecallCategory;
  record?: ItemMasteryRecord;
  bookmarked: boolean;
  /** Tanggal lokal materi mulai dianggap dipelajari ('' = data lama, anggap sudah lama). */
  learnedDay: string;
}

export const materialRef = (category: string, itemId: string) => `${category}:${itemId}`;

function bookmarkMap(decks: UserDeck[] | undefined): Map<string, string> {
  const out = new Map<string, string>();
  const deck = (decks || []).find(d => d.id === DEFAULT_BOOKMARK_DECK_ID || d.isDefault);
  for (const it of deck?.items || []) {
    if (it.customData) continue; // kartu buatan sendiri tidak punya data materi untuk Recall
    out.set(materialRef(it.category, it.id), it.addedAt || '');
  }
  return out;
}

function contentExists(category: RecallCategory, id: string): boolean {
  if (category === 'kotoba') return !!KOTOBA_DATABASE[id];
  if (category === 'kanji') return !!KANJI_DATABASE[id];
  if (category === 'bunpou') return !!BUNPOU_DATABASE[id];
  return true;
}

/** Sudah menjalani Recall pertamanya? Data lama yang pernah di-Recall dianggap sudah. */
export function isRecallIntroduced(r: ItemMasteryRecord | undefined): boolean {
  if (!r) return false;
  return !!r.recallIntroducedAt || (r.recallCount || 0) > 0 || r.quizCount === undefined;
}

/** Semua materi yang dianggap sudah dipelajari (ditandai, atau ambang latihan terpenuhi). */
export function collectLearnedMaterials(input: RecallMaterialInput): Material[] {
  const mastery = input.itemMastery || {};
  const marks = bookmarkMap(input.userDecks);
  const out = new Map<string, Material>();

  for (const r of Object.values(mastery)) {
    if (!r || !r.itemId) continue;
    const ref = materialRef(r.category, r.itemId);
    const markedAt = marks.get(ref);
    const bookmarked = markedAt !== undefined;
    let learned = false;
    if (r.category === 'dokkai' || r.category === 'choukai') learned = hasPracticed(r);
    else learned = bookmarked || meetsLearnThreshold(r);
    if (!learned || !contentExists(r.category, r.itemId)) continue;
    const days = [dateOfIso(r.learnedAt), bookmarked ? dateOfIso(markedAt) : null].filter(Boolean) as string[];
    // Data lama tanpa cap waktu (ambang terpenuhi sebelum fitur ini) dianggap sudah lama dipelajari.
    const learnedDay = days.length > 0 ? days.sort()[0] : '';
    out.set(ref, { ref, itemId: r.itemId, category: r.category, record: r, bookmarked, learnedDay });
  }
  // Ditandai tapi belum pernah dilatih sama sekali: tetap dipelajari (tanpa record).
  for (const [ref, at] of marks) {
    if (out.has(ref)) continue;
    const [category, ...rest] = ref.split(':');
    const itemId = rest.join(':');
    if (category !== 'kotoba' && category !== 'kanji' && category !== 'bunpou') continue;
    if (!contentExists(category, itemId)) continue;
    out.set(ref, { ref, itemId, category, bookmarked: true, learnedDay: dateOfIso(at) || '' });
  }
  return [...out.values()];
}

// ---------------------------------------------------------------- jenis soal per materi

/** Kata yang memuat kanji (yomikata hanya bermakna bila ada kanji yang perlu dibaca). */
export function hasKanji(text: string): boolean {
  return /[㐀-䶿一-鿿々]/.test(text);
}

/** Urutan standar jenis soal sebuah materi. */
export function skillsFor(category: RecallCategory, itemId: string, opts: { sentenceAllowed?: boolean } = {}): RecallSkill[] {
  if (category === 'kotoba') {
    const kt = KOTOBA_DATABASE[itemId];
    if (!kt) return ['general'];
    const out: RecallSkill[] = ['writing', 'produce'];
    if (kt.reading && hasKanji(kt.word)) out.push('reading');
    out.push('meaning');
    return out;
  }
  if (category === 'kanji') {
    const kj = KANJI_DATABASE[itemId];
    if (!kj) return ['general'];
    const out: RecallSkill[] = ['writing', 'produce'];
    if ((kj.onyomi?.length || 0) + (kj.kunyomi?.length || 0) > 0) out.push('reading');
    out.push('meaning');
    return out;
  }
  if (category === 'bunpou') {
    const bp = BUNPOU_DATABASE[itemId];
    const out: RecallSkill[] = [];
    const pattern = getFusionPatternForBunpou(itemId);
    if (pattern && pattern.requiredConjugation !== 'jisho') out.push('conjugation');
    if (opts.sentenceAllowed && bp?.examples?.length) out.push('sentence');
    out.push('general');
    return out;
  }
  return ['general'];
}

/** Jenis soal terlemah dulu: terakhir salah, lalu akurasi terendah, lalu yang paling jarang diuji. */
export function orderSkillsByWeakness(skills: RecallSkill[], stats: ItemMasteryRecord['skillStats'] | undefined, rotation = 0): RecallSkill[] {
  if (skills.length <= 1) return skills;
  const base = skills.map((s, i) => ({ s, i: (i - (rotation % skills.length) + skills.length) % skills.length }));
  const score = (s: RecallSkill) => {
    const st = stats?.[s];
    if (!st) return { wrongLast: 0, acc: 1, n: 0 };
    const n = st.ok + st.ng;
    return { wrongLast: st.lastOk ? 0 : 1, acc: n > 0 ? st.ok / n : 1, n };
  };
  return base
    .sort((a, b) => {
      const sa = score(a.s), sb = score(b.s);
      if (sa.wrongLast !== sb.wrongLast) return sb.wrongLast - sa.wrongLast;
      if (sa.acc !== sb.acc) return sa.acc - sb.acc;
      if (sa.n !== sb.n) return sa.n - sb.n;
      return a.i - b.i;
    })
    .map(x => x.s);
}

const qKey = (category: string, itemId: string, skill: RecallSkill) => `${materialRef(category, itemId)}|${skill}`;

function makeQuestion(m: Pick<Material, 'category' | 'itemId'>, skill: RecallSkill, pool: RecallPool): RecallPlanQuestion {
  const q: RecallPlanQuestion = { key: qKey(m.category, m.itemId, skill), itemId: m.itemId, category: m.category, skill, pool };
  if (skill === 'conjugation') {
    const p = getFusionPatternForBunpou(m.itemId);
    if (p) q.patternId = p.id;
  }
  return q;
}

// ---------------------------------------------------------------- konjugasi

const learnedVerbIds = (materials: Material[]) =>
  new Set(materials.filter(m => m.category === 'kotoba' && KOTOBA_DATABASE[m.itemId]?.wordType === 'verb').map(m => m.itemId));

/** Kata kerja untuk soal konjugasi: kosakata kerja yang sudah dipelajari dulu, lalu kata kerja dasar N5/N4. */
export function pickConjugationVerb(form: string, preferIds: Set<string>, rand: () => number = Math.random): string | null {
  const all = getFusionVerbs();
  const ok = (v: (typeof all)[number]) => {
    const forms = conjugateVerb(v.japanese, v.reading).forms;
    return !!forms[form as ConjugationForm]?.japanese && !!forms.jisho?.japanese;
  };
  const preferred = fisherYatesShuffle(all.filter(v => preferIds.has(v.id)));
  for (const v of preferred) if (ok(v)) return v.id;
  const basic = all.filter(v => v.level === 'N5' || v.level === 'N4');
  const pool = basic.length >= 20 ? basic : all;
  for (let i = 0; i < 40 && pool.length > 0; i++) {
    const v = pool[Math.floor(rand() * pool.length)];
    if (ok(v)) return v.id;
  }
  return null;
}

/** Soal konjugasi latihan dari pola dasar acak (sesuai target JLPT, minimal N5/N4); tidak menilai materi apa pun. */
function randomConjugationQuestion(targetJlpt: string | undefined, verbs: Set<string>): RecallPlanQuestion | null {
  const order = ['N5', 'N4', 'N3', 'N2', 'N1'];
  const maxIdx = Math.max(1, order.indexOf(targetJlpt || 'N5'));
  const levels = new Set(order.slice(0, maxIdx + 1));
  const all = getFusionPatterns().filter(p => p.requiredConjugation !== 'jisho');
  const inLevel = all.filter(p => !p.jlpt || levels.has(p.jlpt));
  const pool = fisherYatesShuffle(inLevel.length > 0 ? inLevel : all);
  for (const p of pool.slice(0, 6)) {
    const verbId = pickConjugationVerb(p.requiredConjugation, verbs);
    if (verbId) return { key: `grammar:${p.id}:${verbId}|conjugation`, itemId: '', category: 'bunpou', skill: 'conjugation', pool: 'grammar', patternId: p.id, verbId };
  }
  return null;
}

function attachVerb(q: RecallPlanQuestion, verbs: Set<string>): RecallPlanQuestion | null {
  const p = getFusionPatternForBunpou(q.itemId);
  if (!p) return null;
  const verbId = pickConjugationVerb(p.requiredConjugation, verbs);
  if (!verbId) return null;
  return { ...q, patternId: p.id, verbId };
}

// ---------------------------------------------------------------- urutan soal

/** Sebar `others` merata di antara `main` (tidak menumpuk di akhir). */
function spreadInto<T>(main: T[], others: T[]): T[] {
  if (others.length === 0) return main.slice();
  if (main.length === 0) return others.slice();
  const out: T[] = [];
  const total = main.length + others.length;
  let mi = 0, oi = 0;
  for (let i = 0; i < total; i++) {
    // Proporsi target: sisipkan "others" setiap kali porsinya tertinggal.
    const wantOthers = Math.round(((i + 1) * others.length) / total);
    if (oi < wantOthers && oi < others.length) out.push(others[oi++]);
    else if (mi < main.length) out.push(main[mi++]);
    else out.push(others[oi++]);
  }
  return out;
}

/** Hindari dua soal materi yang sama berdampingan (jawaban satu soal membocorkan soal berikutnya). */
export function separateSameMaterial(list: RecallPlanQuestion[]): RecallPlanQuestion[] {
  const out = list.slice();
  const ref = (q: RecallPlanQuestion) => (q.itemId ? materialRef(q.category, q.itemId) : q.key);
  for (let i = 1; i < out.length; i++) {
    if (ref(out[i]) !== ref(out[i - 1])) continue;
    let j = i + 1;
    while (j < out.length && (ref(out[j]) === ref(out[i - 1]) || (i + 1 < out.length && j !== i + 1 && ref(out[j]) === ref(out[i + 1])))) j++;
    if (j < out.length) [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ---------------------------------------------------------------- rencana harian

function pastRanking(input: RecallMaterialInput, materials: Material[], excludeRefs: Set<string>, now: Date) {
  const learnedRefs = new Set(materials.map(m => m.ref));
  const mastery = input.itemMastery || {};
  const subset: Record<string, ItemMasteryRecord> = {};
  for (const m of materials) {
    if (!m.record || excludeRefs.has(m.ref)) continue;
    if (m.category !== 'dokkai' && m.category !== 'choukai' && !isRecallIntroduced(m.record)) continue;
    subset[m.itemId] = mastery[m.itemId] ?? m.record;
  }
  return buildSmartRecallQueue(subset, Number.MAX_SAFE_INTEGER, false, now)
    .filter(it => learnedRefs.has(materialRef(it.category, it.itemId)));
}

function pastQuestionFor(category: RecallCategory, itemId: string, record: ItemMasteryRecord | undefined, pool: RecallPool, verbs: Set<string>, sentenceAllowed: boolean): RecallPlanQuestion | null {
  const skills = skillsFor(category, itemId, { sentenceAllowed });
  const skill = orderSkillsByWeakness(skills, record?.skillStats, record?.attemptsCount || 0)[0];
  const q = makeQuestion({ category, itemId }, skill, pool);
  if (skill === 'conjugation') return attachVerb(q, verbs) ?? makeQuestion({ category, itemId }, 'general', pool);
  return q;
}

export interface BuiltPlan {
  plan: RecallPlanState;
  counts: { fresh: number; past: number; grammar: number; bookmark: number };
}

const isWithinDays = (day: string, today: string, days: number) => {
  if (!day) return false;
  const a = Date.parse(`${day}T00:00:00`);
  const b = Date.parse(`${today}T00:00:00`);
  return Number.isFinite(a) && Number.isFinite(b) && b - a < days * 86400000 && b >= a;
};

function countPools(questions: RecallPlanQuestion[]): BuiltPlan['counts'] {
  const c = { fresh: 0, past: 0, grammar: 0, bookmark: 0 };
  for (const q of questions) c[q.pool]++;
  return c;
}

export function buildDailyRecallPlan(input: RecallMaterialInput, now: Date = new Date()): BuiltPlan {
  const today = localDateOf(now);
  const materials = collectLearnedMaterials(input);
  const verbs = learnedVerbIds(materials);

  // 1. Materi kemarin: sudah dipelajari sebelum hari ini & belum pernah menjalani Recall.
  const fresh = materials.filter(m =>
    (m.category === 'kotoba' || m.category === 'kanji' || m.category === 'bunpou') &&
    !isRecallIntroduced(m.record) && m.learnedDay < today);
  const rounds: RecallPlanQuestion[][] = [];
  for (const m of fresh.filter(x => x.category !== 'bunpou')) {
    skillsFor(m.category, m.itemId).forEach((skill, i) => {
      (rounds[i] ||= []).push(makeQuestion(m, skill, 'fresh'));
    });
  }
  const freshSeq = rounds.flatMap(r => fisherYatesShuffle(r));

  // 2. Tata bahasa: konjugasi selalu ada; membuat kalimat untuk pola minggu ini.
  const bunpouLearned = materials.filter(m => m.category === 'bunpou');
  const freshBunpou = new Set(fresh.filter(m => m.category === 'bunpou').map(m => m.ref));
  const grammar: RecallPlanQuestion[] = [];
  const usedConj = new Set<string>();
  const conjCands = [
    ...bunpouLearned.filter(m => freshBunpou.has(m.ref)),
    ...pastRanking(input, bunpouLearned, freshBunpou, now)
      .map(it => bunpouLearned.find(m => m.itemId === it.itemId)!)
      .filter(Boolean),
    ...fisherYatesShuffle(bunpouLearned),
  ];
  const conjTarget = Math.max(1, Math.min(RECALL_PLAN_LIMITS.maxConjugation, freshBunpou.size));
  for (const m of conjCands) {
    if (grammar.length >= conjTarget) break;
    if (usedConj.has(m.ref) || !skillsFor('bunpou', m.itemId).includes('conjugation')) continue;
    const q = attachVerb(makeQuestion(m, 'conjugation', freshBunpou.has(m.ref) ? 'fresh' : 'grammar'), verbs);
    if (!q) continue;
    usedConj.add(m.ref);
    grammar.push(q);
  }
  // Pola acak hanya sebagai pelengkap: rencana tanpa materi apa pun tetap kosong (pemain baru).
  const needsRandomConjugation = grammar.length === 0;
  const weekBunpou = bunpouLearned.filter(m => isWithinDays(m.learnedDay, today, RECALL_PLAN_LIMITS.sentenceWindowDays) || freshBunpou.has(m.ref));
  let sentences = 0;
  for (const m of weekBunpou) {
    if (sentences >= RECALL_PLAN_LIMITS.maxSentence) break;
    if (!BUNPOU_DATABASE[m.itemId]?.examples?.length) continue;
    grammar.push(makeQuestion(m, 'sentence', freshBunpou.has(m.ref) ? 'fresh' : 'grammar'));
    sentences++;
  }
  // Pola baru tanpa konjugasi/kalimat tetap diuji (soal pola kurasi) supaya tercatat "sudah di-Recall".
  for (const m of bunpouLearned) {
    if (!freshBunpou.has(m.ref)) continue;
    if (grammar.some(q => q.itemId === m.itemId)) continue;
    grammar.push(makeQuestion(m, 'general', 'fresh'));
  }

  // 3. Materi lampau ±30% (atau sesi penuh materi lampau bila tidak ada materi kemarin).
  const mainCount = freshSeq.length + grammar.filter(q => q.pool === 'fresh').length;
  const pastTarget = mainCount > 0
    ? Math.max(1, Math.round((mainCount * (1 - RECALL_PLAN_LIMITS.freshShare)) / RECALL_PLAN_LIMITS.freshShare))
    : RECALL_PLAN_LIMITS.pastOnlySize;
  const inPlan = new Set<string>([...fresh.map(m => m.ref), ...grammar.filter(q => q.itemId).map(q => materialRef(q.category, q.itemId))]);
  const past: RecallPlanQuestion[] = [];
  for (const it of pastRanking(input, materials, inPlan, now)) {
    if (past.length >= pastTarget) break;
    const q = pastQuestionFor(it.category, it.itemId, it.masteryRecord, 'past', verbs, false);
    if (q) past.push(q);
  }

  if (needsRandomConjugation && freshSeq.length + grammar.length + past.length > 0) {
    const q = randomConjugationQuestion(input.targetJlpt, verbs);
    if (q) grammar.push(q);
  }
  const ordered = separateSameMaterial(spreadInto(freshSeq, fisherYatesShuffle([...grammar, ...past])));
  const questions = dedupeKeys(ordered);
  return {
    plan: { kind: 'daily', periodKey: today, createdAt: now.toISOString(), questions, results: {}, committed: [] },
    counts: countPools(questions),
  };
}

function dedupeKeys(list: RecallPlanQuestion[]): RecallPlanQuestion[] {
  const seen = new Set<string>();
  return list.filter(q => (seen.has(q.key) ? false : (seen.add(q.key), true)));
}

// ---------------------------------------------------------------- rencana mingguan

/** Materi yang tersedia untuk Recall Mingguan (untuk layar pembuka). */
export function weeklyMaterialCounts(input: RecallMaterialInput): { bookmarked: number; other: number } {
  const mats = collectLearnedMaterials(input).filter(m => m.category === 'kotoba' || m.category === 'kanji' || m.category === 'bunpou');
  const bookmarked = mats.filter(m => m.bookmarked).length;
  return { bookmarked, other: mats.length - bookmarked };
}

export function clampWeeklySize(n: number | undefined): number {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v) || v <= 0) return RECALL_PLAN_LIMITS.weeklyDefaultSize;
  return Math.min(RECALL_PLAN_LIMITS.weeklyMaxSize, Math.max(RECALL_PLAN_LIMITS.weeklyMinSize, v));
}

export function buildWeeklyRecallPlan(input: RecallMaterialInput, size: number, now: Date = new Date()): BuiltPlan {
  const today = localDateOf(now);
  const target = clampWeeklySize(size);
  const materials = collectLearnedMaterials(input).filter(m => m.category === 'kotoba' || m.category === 'kanji' || m.category === 'bunpou');
  const verbs = learnedVerbIds(materials);

  // Lemah dulu: mastery terendah, lalu yang paling lama tidak diulang.
  const weakness = (m: Material) => {
    const r = m.record;
    const tested = r && isRecallIntroduced(r) ? r.masteryPercentage : -1; // belum pernah diuji = paling perlu
    const last = Date.parse(r?.lastReviewedAt || '') || 0;
    return { tested, last };
  };
  const byWeakness = (a: Material, b: Material) => {
    const wa = weakness(a), wb = weakness(b);
    if (wa.tested !== wb.tested) return wa.tested - wb.tested;
    return wa.last - wb.last;
  };
  const candidates = [
    ...materials.filter(m => m.bookmarked).sort(byWeakness),
    ...materials.filter(m => !m.bookmarked).sort(byWeakness),
  ];

  const perItem = candidates.map(m => {
    const sentenceAllowed = m.category === 'bunpou' && isWithinDays(m.learnedDay, today, RECALL_PLAN_LIMITS.sentenceWindowDays);
    const skills = orderSkillsByWeakness(skillsFor(m.category, m.itemId, { sentenceAllowed }), m.record?.skillStats);
    return { m, skills };
  });

  const passes: RecallPlanQuestion[][] = [];
  let total = 0;
  for (let pass = 0; total < target; pass++) {
    const round: RecallPlanQuestion[] = [];
    for (const { m, skills } of perItem) {
      if (total + round.length >= target) break;
      const skill = skills[pass];
      if (!skill) continue;
      let q: RecallPlanQuestion | null = makeQuestion(m, skill, m.bookmarked ? 'bookmark' : 'past');
      if (skill === 'conjugation') q = attachVerb(q, verbs);
      if (q) round.push(q);
    }
    if (round.length === 0) break;
    total += round.length;
    passes.push(fisherYatesShuffle(round));
  }
  let questions = separateSameMaterial(passes.flat());

  // Konjugasi selalu ada (bila ada materi untuk diuji).
  if (questions.length > 0 && !questions.some(q => q.skill === 'conjugation')) {
    const q = randomConjugationQuestion(input.targetJlpt, verbs);
    if (q) {
      if (questions.length >= target) {
        // Beri tempat: buang soal terakhir materi yang TIDAK ditandai (materi ditandai didahulukan).
        let drop = -1;
        for (let i = questions.length - 1; i >= 0; i--) if (questions[i].pool !== 'bookmark') { drop = i; break; }
        questions = questions.filter((_, i) => i !== (drop >= 0 ? drop : questions.length - 1));
      }
      const at = Math.floor(questions.length / 2);
      questions.splice(at, 0, q);
    }
  }
  questions = dedupeKeys(questions);
  return {
    plan: { kind: 'weekly', periodKey: weeklyPeriodKey(now), createdAt: now.toISOString(), questions, results: {}, committed: [] },
    counts: countPools(questions),
  };
}

// ---------------------------------------------------------------- latihan ekstra (setelah rencana harian selesai)

export function buildExtraQuestions(input: RecallMaterialInput, exclude: RecallPlanQuestion[], count: number = RECALL_PLAN_LIMITS.extraSize, now: Date = new Date()): RecallPlanQuestion[] {
  const materials = collectLearnedMaterials(input);
  const verbs = learnedVerbIds(materials);
  const done = new Set(exclude.filter(q => q.itemId).map(q => materialRef(q.category, q.itemId)));
  const out: RecallPlanQuestion[] = [];
  for (const it of pastRanking(input, materials, done, now)) {
    if (out.length >= count) break;
    const q = pastQuestionFor(it.category, it.itemId, it.masteryRecord, 'past', verbs, false);
    if (q) out.push({ ...q, key: `extra:${q.key}` });
  }
  return out;
}

// ---------------------------------------------------------------- status & ringkasan

export function planProgress(plan: RecallPlanState | undefined): { answered: number; total: number; correct: number; done: boolean } {
  if (!plan) return { answered: 0, total: 0, correct: 0, done: false };
  let answered = 0, correct = 0;
  for (const q of plan.questions) {
    if (q.key in plan.results) {
      answered++;
      if (plan.results[q.key]) correct++;
    }
  }
  return { answered, total: plan.questions.length, correct, done: plan.questions.length > 0 && answered >= plan.questions.length };
}

export interface RecallOverview {
  /** Rencana harian hari ini sudah dibuat? */
  dailyBuilt: boolean;
  dailyTotal: number;
  dailyRemaining: number;
  weeklyStarted: boolean;
  weeklyDone: boolean;
  weeklyRemaining: number;
  /** Bisa memulai / melanjutkan Recall Mingguan sekarang. */
  weeklyAvailable: boolean;
}

/** Ringkasan untuk Beranda. Rencana harian yang belum dibuat diperkirakan dari pembangunnya (tanpa disimpan). */
export function recallOverview(stats: Pick<PlayerStats, 'itemMastery' | 'userDecks' | 'targetJlpt' | 'recallPlans'>, now: Date = new Date()): RecallOverview {
  const today = localDateOf(now);
  const daily = stats.recallPlans?.daily?.periodKey === today ? stats.recallPlans.daily : undefined;
  const dp = daily ? planProgress(daily) : null;
  const dailyTotal = daily ? daily.questions.length : buildDailyRecallPlan(stats, now).plan.questions.length;
  const weekly = stats.recallPlans?.weekly?.periodKey === weeklyPeriodKey(now) ? stats.recallPlans.weekly : undefined;
  const wp = planProgress(weekly);
  const weeklyStarted = !!weekly;
  return {
    dailyBuilt: !!daily,
    dailyTotal,
    dailyRemaining: dp ? dp.total - dp.answered : dailyTotal,
    weeklyStarted,
    weeklyDone: wp.done,
    weeklyRemaining: wp.total - wp.answered,
    weeklyAvailable: weeklyStarted ? !wp.done : isWeeklyStartWindow(now),
  };
}

// ---------------------------------------------------------------- pencatatan jawaban

function bumpSkill(stats: ItemMasteryRecord['skillStats'], skill: RecallSkill, ok: boolean, at: string): NonNullable<ItemMasteryRecord['skillStats']> {
  const prev: RecallSkillStat = stats?.[skill] || { ok: 0, ng: 0, lastOk: true, lastAt: at };
  return { ...(stats || {}), [skill]: { ok: prev.ok + (ok ? 1 : 0), ng: prev.ng + (ok ? 0 : 1), lastOk: ok, lastAt: at } };
}

/**
 * Catat hasil satu materi ke mastery/SRS sekali: skor = benar / jumlah soalnya. Statistik per jenis soal ikut
 * diperbarui, dan materi kemarin ditandai sudah menjalani Recall pertamanya.
 */
export function commitMaterial(
  mastery: Record<string, ItemMasteryRecord>,
  category: RecallCategory,
  itemId: string,
  answers: { skill: RecallSkill; ok: boolean }[],
  introduce: boolean,
  now: Date
): Record<string, ItemMasteryRecord> {
  if (!itemId || answers.length === 0) return mastery;
  const at = now.toISOString();
  const correct = answers.filter(a => a.ok).length;
  let rec = recordItemAttempt(mastery[itemId], itemId, category, correct, answers.length, undefined, false, 'quiz', 'recall');
  let skillStats = rec.skillStats;
  for (const a of answers) skillStats = bumpSkill(skillStats, a.skill, a.ok, at);
  rec = { ...rec, skillStats };
  if (introduce && !rec.recallIntroducedAt) rec = { ...rec, recallIntroducedAt: at };
  return { ...mastery, [itemId]: rec };
}

/** Jawaban dari soal-soal sebuah materi di rencana (yang sudah dijawab). */
function answersFor(plan: RecallPlanState, ref: string) {
  return plan.questions
    .filter(q => q.itemId && materialRef(q.category, q.itemId) === ref && q.key in plan.results)
    .map(q => ({ skill: q.skill, ok: plan.results[q.key], pool: q.pool }));
}

/**
 * Terapkan satu jawaban pada rencana `kind`. Mengembalikan stats baru (atau `prev` bila jawaban ganda).
 * `extraQuestion` dipakai untuk Latihan Ekstra (tanpa rencana tersimpan): hasilnya langsung dicatat.
 */
export function applyRecallAnswer(
  prev: PlayerStats,
  kind: RecallPlanKind | 'extra',
  question: RecallPlanQuestion,
  ok: boolean,
  now: Date = new Date()
): PlayerStats {
  const today = localDateOf(now);
  let mastery = { ...(prev.itemMastery || {}) };
  const wasNew = question.pool === 'fresh';

  if (kind === 'extra') {
    if (question.itemId) mastery = commitMaterial(mastery, question.category, question.itemId, [{ skill: question.skill, ok }], false, now);
    return {
      ...prev,
      itemMastery: mastery,
      recallQueue: buildSmartRecallQueue(mastery),
      recallDaily: recordRecallAnswer(prev.recallDaily, today, false),
    };
  }

  const plan = prev.recallPlans?.[kind];
  if (!plan || !plan.questions.some(q => q.key === question.key) || question.key in plan.results) return prev;
  const nextPlan: RecallPlanState = { ...plan, results: { ...plan.results, [question.key]: ok } };

  let changedMastery = false;
  if (question.itemId) {
    const ref = materialRef(question.category, question.itemId);
    const all = plan.questions.filter(q => q.itemId && materialRef(q.category, q.itemId) === ref);
    const answers = answersFor(nextPlan, ref);
    if (answers.length >= all.length && !plan.committed.includes(ref)) {
      mastery = commitMaterial(mastery, question.category, question.itemId, answers, answers.some(a => a.pool === 'fresh'), now);
      nextPlan.committed = [...plan.committed, ref];
      changedMastery = true;
    }
  }

  // Materi baru dihitung sekali (jawaban pertamanya) di penghitung harian.
  const firstOfItem = wasNew && !plan.questions.some(q =>
    q.key in plan.results && q.itemId === question.itemId && q.category === question.category);
  return {
    ...prev,
    ...(changedMastery ? { itemMastery: mastery, recallQueue: buildSmartRecallQueue(mastery) } : {}),
    recallPlans: { ...(prev.recallPlans || {}), [kind]: nextPlan },
    recallDaily: recordRecallAnswer(prev.recallDaily, today, firstOfItem),
  };
}

/**
 * Rencana lama diganti (hari/minggu berganti): materi yang sebagian soalnya sudah dijawab tetap dicatat
 * dengan jawaban yang ada, supaya hasilnya tidak hilang.
 */
export function flushPlan(mastery: Record<string, ItemMasteryRecord>, plan: RecallPlanState | undefined, now: Date): Record<string, ItemMasteryRecord> {
  if (!plan) return mastery;
  let out = mastery;
  const refs = new Set(plan.questions.filter(q => q.itemId).map(q => materialRef(q.category, q.itemId)));
  for (const ref of refs) {
    if (plan.committed.includes(ref)) continue;
    const answers = answersFor(plan, ref);
    if (answers.length === 0) continue;
    const q = plan.questions.find(x => x.itemId && materialRef(x.category, x.itemId) === ref)!;
    out = commitMaterial(out, q.category, q.itemId, answers, answers.some(a => a.pool === 'fresh'), now);
  }
  return out;
}

/**
 * Pastikan rencana `kind` untuk periode sekarang ada di stats. Rencana harian hari ini yang belum dijawab sama sekali
 * dibangun ulang bila isinya berubah (mis. progres baru termuat dari cloud setelah rencana kosong dibuat).
 */
export function ensureRecallPlan(prev: PlayerStats, kind: RecallPlanKind, opts: { weeklySize?: number; now?: Date } = {}): PlayerStats {
  const now = opts.now || new Date();
  const period = kind === 'daily' ? localDateOf(now) : weeklyPeriodKey(now);
  const current = prev.recallPlans?.[kind];
  if (current && current.periodKey === period) {
    if (kind === 'weekly' || Object.keys(current.results).length > 0) return prev;
    const rebuilt = buildDailyRecallPlan(prev, now).plan;
    if (rebuilt.questions.length === current.questions.length) return prev;
    return { ...prev, recallPlans: { ...(prev.recallPlans || {}), daily: rebuilt } };
  }
  if (kind === 'weekly' && !isWeeklyStartWindow(now)) return prev;
  const mastery = flushPlan(prev.itemMastery || {}, current, now);
  const base = mastery === prev.itemMastery ? prev : { ...prev, itemMastery: mastery, recallQueue: buildSmartRecallQueue(mastery) };
  const built = kind === 'daily'
    ? buildDailyRecallPlan(base, now).plan
    : buildWeeklyRecallPlan(base, opts.weeklySize ?? prev.weeklyRecallSize ?? RECALL_PLAN_LIMITS.weeklyDefaultSize, now).plan;
  return { ...base, recallPlans: { ...(base.recallPlans || {}), [kind]: built } };
}

/** Gabungan rencana lokal vs cloud: periode terbaru menang; periode sama -> hasil jawaban di-union. */
export function mergeRecallPlans(a: RecallPlans | undefined, b: RecallPlans | undefined): RecallPlans | undefined {
  if (!a) return b;
  if (!b) return a;
  const one = (x?: RecallPlanState, y?: RecallPlanState): RecallPlanState | undefined => {
    if (!x) return y;
    if (!y) return x;
    if (x.periodKey !== y.periodKey) return x.periodKey > y.periodKey ? x : y;
    const base = Object.keys(x.results).length >= Object.keys(y.results).length ? x : y;
    const keys = new Set(base.questions.map(q => q.key));
    const results = { ...base.results };
    for (const [k, v] of Object.entries(base === x ? y.results : x.results)) if (keys.has(k) && !(k in results)) results[k] = v;
    return { ...base, results, committed: Array.from(new Set([...x.committed, ...y.committed])) };
  };
  return { daily: one(a.daily, b.daily), weekly: one(a.weekly, b.weekly) };
}
