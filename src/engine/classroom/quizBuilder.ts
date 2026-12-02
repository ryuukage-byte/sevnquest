// Penyusun soal tugas kelas: (seed dari server, item snapshot, pengaturan) -> daftar soal deterministik.
// Seed yang sama selalu menghasilkan urutan soal, arah soal, dan pilihan jawaban yang sama, sehingga
// pengerjaan yang dilanjutkan setelah aplikasi ditutup tampil identik.
import {
  type AnswerMode,
  type AssignmentItem,
  type AssignmentKind,
  type KanjiPayload,
  type KotobaPayload,
  type QuizDirection,
  type QuizSettings,
  type WriteAnswer,
  type WriteSettings,
  type ContentType,
  type CustomSettings,
  applicableDirections,
  deriveSeed,
  writeCharsOfWord,
  displayReading,
  gradeQuizItem,
  mulberry32,
  normKana,
  normMeaning,
  seededShuffle,
} from '../../lib/classroomCore';
import type { SnapshotItem } from './snapshot';

export interface DistractorPool {
  kotoba: readonly SnapshotItem<KotobaPayload>[];
  kanji: readonly SnapshotItem<KanjiPayload>[];
}

export interface QuizQuestion {
  position: number;
  refId: string;
  dir: QuizDirection;
  /** Teks utama soal (kata/kanji/makna). */
  prompt: string;
  /** Petunjuk tugas, mis. "Apa arti kata ini?". */
  instruction: string;
  answerMode: AnswerMode;
  /** Pilihan jawaban (mode pilihan ganda), null untuk mode ketik. */
  choices: string[] | null;
  /** Jawaban benar dalam bentuk tampilan, untuk layar hasil. */
  expected: string;
}

export const CHOICE_COUNT = 4;

const INSTRUCTION: Record<QuizDirection, string> = {
  jp_id: 'Apa artinya dalam bahasa Indonesia?',
  id_jp: 'Apa bahasa Jepangnya?',
  kanji_reading: 'Bagaimana cara membacanya?',
};

const TYPED_INSTRUCTION: Record<QuizDirection, string> = {
  jp_id: 'Ketik artinya dalam bahasa Indonesia.',
  id_jp: 'Ketik dalam bahasa Jepang (kana boleh).',
  kanji_reading: 'Ketik cara bacanya dalam hiragana.',
};

function allReadings(p: KanjiPayload): string[] {
  return [...(p.onyomi ?? []), ...(p.kunyomi ?? [])].filter(r => normKana(r) !== '');
}

function pick<T>(items: readonly T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length)];
}

/** Teks jawaban benar untuk tampilan + nilai yang dikirim saat dipilih. */
function expectedText(kind: AssignmentKind, payload: KotobaPayload | KanjiPayload, dir: QuizDirection, rng: () => number): string {
  if (kind === 'kotoba_quiz') {
    const p = payload as KotobaPayload;
    if (dir === 'jp_id') return p.meaningId;
    if (dir === 'id_jp') return p.word;
    return p.reading;
  }
  const p = payload as KanjiPayload;
  if (dir === 'jp_id') return p.meaningId;
  if (dir === 'id_jp') return p.character;
  return displayReading(pick(allReadings(p), rng));
}

function promptText(kind: AssignmentKind, payload: KotobaPayload | KanjiPayload, dir: QuizDirection): string {
  if (dir === 'id_jp') return payload.meaningId;
  return kind === 'kotoba_quiz' ? (payload as KotobaPayload).word : (payload as KanjiPayload).character;
}

/** Kandidat teks pengecoh dari satu entri pool untuk arah soal tertentu. */
function candidateText(kind: AssignmentKind, entry: KotobaPayload | KanjiPayload, dir: QuizDirection, rng: () => number): string | null {
  if (kind === 'kotoba_quiz') {
    const p = entry as KotobaPayload;
    if (dir === 'jp_id') return p.meaningId || null;
    if (dir === 'id_jp') return p.word || null;
    return p.reading && normKana(p.reading) !== normKana(p.word) ? p.reading : null;
  }
  const p = entry as KanjiPayload;
  if (dir === 'jp_id') return p.meaningId || null;
  if (dir === 'id_jp') return p.character || null;
  const readings = allReadings(p);
  return readings.length ? displayReading(pick(readings, rng)) : null;
}

function choiceKey(dir: QuizDirection, text: string): string {
  return dir === 'jp_id' ? normMeaning(text) : normKana(text);
}

/**
 * Pilih pengecoh: utamakan level JLPT (dan jenis kata) yang sama, tidak sama dengan jawaban benar,
 * tidak saling kembar, dan tidak akan dinilai benar oleh server (gradeQuizItem).
 */
export function pickDistractors(
  kind: AssignmentKind,
  item: AssignmentItem,
  dir: QuizDirection,
  correct: string,
  pool: DistractorPool,
  rng: () => number,
  count = CHOICE_COUNT - 1,
): string[] {
  const source = (kind === 'kotoba_quiz' ? pool.kotoba : pool.kanji) as readonly SnapshotItem<KotobaPayload | KanjiPayload>[];
  if (source.length === 0 || count <= 0) return [];
  const level = item.payload.jlpt;
  const wordType = (item.payload as KotobaPayload).wordType;
  const sameLevel = level ? source.filter(e => e.payload.jlpt === level) : [];
  const sameType = wordType ? sameLevel.filter(e => (e.payload as KotobaPayload).wordType === wordType) : [];
  const tiers = [sameType, sameLevel, source].filter(t => t.length > 0);

  const seen = new Set<string>([choiceKey(dir, correct)]);
  const out: string[] = [];
  for (const tier of tiers) {
    for (let tries = 0; tries < 80 && out.length < count; tries++) {
      const entry = pick(tier, rng);
      if (entry.ref_id === item.ref_id) continue;
      const text = candidateText(kind, entry.payload, dir, rng);
      if (!text || text.length > 120) continue;
      const key = choiceKey(dir, text);
      if (key === '' || seen.has(key)) continue;
      if (gradeQuizItem(kind, item.payload, dir, text)) continue; // sinonim yang juga benar
      seen.add(key);
      out.push(text);
    }
    if (out.length >= count) break;
  }
  return out;
}

export interface BuildQuizInput {
  seed: number;
  settings: QuizSettings;
  items: readonly AssignmentItem[];
  pool: DistractorPool;
}

/** Susun semua soal kuis untuk satu pengerjaan. */
export function buildQuiz({ seed, settings, items, pool }: BuildQuizInput): QuizQuestion[] {
  const kind = settings.kind;
  const order = seededShuffle(
    items.slice().sort((a, b) => a.position - b.position),
    mulberry32(deriveSeed(seed, 'order')),
  );
  const questions: QuizQuestion[] = [];
  for (const item of order) {
    const rng = mulberry32(deriveSeed(seed, item.position));
    const dirs = applicableDirections(kind, item.payload, settings.directions);
    // Item tanpa arah yang cocok (mis. kosakata kana saja + hanya "bacaan") tetap memakai arah yang
    // diizinkan guru, karena server menolak arah di luar pengaturan.
    const dir: QuizDirection = dirs.length > 0 ? pick(dirs, rng) : settings.directions[0];
    const expected = expectedText(kind, item.payload, dir, rng);
    // Mengetik kanji di HP sulit dan rawan salah karakter: soal "Apa bahasa Jepangnya?" untuk kanji selalu pilihan ganda.
    const answerMode: AnswerMode = kind === 'kanji_quiz' && dir === 'id_jp' ? 'choice' : settings.answerMode;
    let choices: string[] | null = null;
    if (answerMode === 'choice') {
      const distractors = pickDistractors(kind, item, dir, expected, pool, rng);
      choices = seededShuffle([expected, ...distractors], rng);
    }
    questions.push({
      position: item.position,
      refId: item.ref_id,
      dir,
      prompt: promptText(kind, item.payload, dir),
      instruction: answerMode === 'typed' ? TYPED_INSTRUCTION[dir] : INSTRUCTION[dir],
      answerMode,
      choices,
      expected,
    });
  }
  return questions;
}

// ----------------------------------------------------------------------------- Tugas menulis

export interface WriteStep {
  position: number;
  refId: string;
  character: string;
  strokeCount: number;
  /** Arti & bacaan untuk soal (karakternya sendiri tidak ditampilkan). */
  payload: KanjiPayload | KotobaPayload;
  /** Pengulangan ke- (1..repetitions). */
  rep: number;
  /** Selalu 0 (dipertahankan untuk kompatibilitas progres tersimpan). */
  charIndex: number;
  /** Jumlah huruf yang ditulis (kata) atau 1 (kanji/kana). */
  charCount: number;
}

/** Urutan karakter yang ditulis: urutan item diacak dengan seed, pengulangan tiap karakter berurutan. */
export function buildWritePlan(seed: number, settings: WriteSettings, items: readonly AssignmentItem[]): WriteStep[] {
  const order = seededShuffle(
    items.slice().sort((a, b) => a.position - b.position),
    mulberry32(deriveSeed(seed, 'order')),
  );
  const steps: WriteStep[] = [];
  for (const item of order) {
    const p = item.payload as KanjiPayload;
    for (let rep = 1; rep <= settings.repetitions; rep++) {
      steps.push({ position: item.position, refId: item.ref_id, character: p.character, strokeCount: p.strokeCount, payload: p, rep, charIndex: 0, charCount: 1 });
    }
  }
  return steps;
}

export interface WriteStepResult {
  position: number;
  mistakes: number;
  completed: boolean;
  ms?: number;
}

/**
 * Gabungkan hasil per langkah menjadi jawaban per item untuk submit_attempt:
 * kesalahan dijumlahkan, item selesai bila semua pengulangannya selesai.
 */
export function aggregateWriteResults(plan: readonly WriteStep[], results: readonly WriteStepResult[]): WriteAnswer[] {
  const need = new Map<number, number>();
  for (const s of plan) need.set(s.position, (need.get(s.position) ?? 0) + 1);
  const agg = new Map<number, { mistakes: number; done: number; ms: number }>();
  for (const r of results) {
    if (!need.has(r.position)) continue;
    const cur = agg.get(r.position) ?? { mistakes: 0, done: 0, ms: 0 };
    cur.mistakes += Math.max(0, Math.round(Number(r.mistakes) || 0));
    if (r.completed) cur.done += 1;
    cur.ms += Math.max(0, Math.round(Number(r.ms) || 0));
    agg.set(r.position, cur);
  }
  return [...need.keys()].sort((a, b) => a - b).map(position => {
    const a = agg.get(position);
    return {
      position,
      mistakes: a?.mistakes ?? 0,
      completed: (a?.done ?? 0) >= (need.get(position) ?? 1),
      ms: a?.ms ?? 0,
    };
  });
}

// ----------------------------------------------------------------------------- Tugas kustom

/**
 * Rencana menulis untuk tugas kustom. Kanji/kana: satu langkah = satu karakter. Kosakata: satu langkah =
 * satu kata utuh (ditulis huruf demi huruf oleh papan tulis kosakata Library). Diulang `repetitions` kali.
 */
export function buildContentWritePlan(seed: number, content: ContentType, repetitions: number, items: readonly AssignmentItem[]): WriteStep[] {
  const order = seededShuffle(
    items.slice().sort((a, b) => a.position - b.position),
    mulberry32(deriveSeed(seed, 'order')),
  );
  const steps: WriteStep[] = [];
  for (const item of order) {
    const word = content === 'kotoba' ? (item.payload as KotobaPayload).word : (item.payload as KanjiPayload).character;
    const charCount = content === 'kotoba' ? writeCharsOfWord(word).length : 1;
    if (!word || charCount === 0) continue;
    for (let rep = 1; rep <= repetitions; rep++) {
      steps.push({
        position: item.position, refId: item.ref_id, character: word,
        strokeCount: content === 'kanji' ? (item.payload as KanjiPayload).strokeCount : 0,
        payload: item.payload as KanjiPayload | KotobaPayload, rep, charIndex: 0, charCount,
      });
    }
  }
  return steps;
}

export type RunStep =
  | { type: 'study'; stepIndex: number; cards: AssignmentItem[] }
  | { type: 'write'; stepIndex: number; repetitions: number; plan: WriteStep[] }
  | { type: 'quiz'; stepIndex: number; settings: QuizSettings; questions: QuizQuestion[] };

/** Semua langkah pengerjaan tugas kustom, deterministik dari seed (tiap langkah punya aliran acak sendiri). */
export function buildCustomPlan(
  seed: number, settings: CustomSettings, items: readonly AssignmentItem[], pool: DistractorPool,
  opts: { legacySeed?: boolean } = {},
): RunStep[] {
  const quizKind = settings.content === 'kanji' ? 'kanji_quiz' : 'kotoba_quiz';
  return settings.steps.map((st, stepIndex): RunStep => {
    // Tugas lama (satu langkah) memakai seed langsung agar urutannya sama dengan sebelum tugas kustom ada.
    const stepSeed = opts.legacySeed ? seed : deriveSeed(seed, `step${stepIndex}`);
    if (st.type === 'study') {
      return { type: 'study', stepIndex, cards: seededShuffle(items.slice().sort((a, b) => a.position - b.position), mulberry32(stepSeed)) };
    }
    if (st.type === 'write') {
      return { type: 'write', stepIndex, repetitions: st.repetitions, plan: buildContentWritePlan(stepSeed, settings.content, st.repetitions, items) };
    }
    const qs: QuizSettings = {
      kind: quizKind, directions: st.directions, answerMode: st.answerMode,
      secondsPerQuestion: st.secondsPerQuestion, showResultToStudent: settings.showResultToStudent,
    };
    return { type: 'quiz', stepIndex, settings: qs, questions: buildQuiz({ seed: stepSeed, settings: qs, items, pool }) };
  });
}
