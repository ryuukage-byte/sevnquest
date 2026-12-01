// Ruang Kelas (Mode Guru): logika murni tanpa React/Supabase, supaya bisa diuji.
// Rancangan: docs/architecture/KELAS_GURU_MVP.md
//
// PENTING: fungsi penilaian di sini adalah CERMIN dari fungsi SQL di
// supabase/migrations/20261201_classroom.sql (classroom_norm_kana, classroom_meaning_matches,
// classroom_kana_matches, classroom_grade_quiz_item, classroom_grade_write_item, submit_attempt).
// Server tetap sumber kebenaran nilai; versi klien dipakai untuk umpan balik instan dan pratinjau guru.
// Kesamaan keduanya dijaga oleh supabase/tests/classroom_grading_cases.json, yang diuji di
// src/lib/classroomCore.test.ts (TS) dan supabase/tests/classroom_test.sql (SQL).

// ----------------------------------------------------------------------------- Tipe

export type AssignmentKind = 'kotoba_quiz' | 'kanji_quiz' | 'kanji_write';
export type QuizDirection = 'jp_id' | 'id_jp' | 'kanji_reading';
export type AnswerMode = 'choice' | 'typed';
export type ResultVisibility = 'score' | 'score_and_answers';

export const ASSIGNMENT_KINDS: readonly AssignmentKind[] = ['kotoba_quiz', 'kanji_quiz', 'kanji_write'];
export const QUIZ_DIRECTIONS: readonly QuizDirection[] = ['jp_id', 'id_jp', 'kanji_reading'];

export interface QuizSettings {
  kind: 'kotoba_quiz' | 'kanji_quiz';
  directions: QuizDirection[];
  answerMode: AnswerMode;
  secondsPerQuestion: number;
  showResultToStudent: ResultVisibility;
}

export interface WriteSettings {
  kind: 'kanji_write';
  repetitions: number;
  showOutline: false;
  showResultToStudent: ResultVisibility;
}

export type AssignmentSettings = QuizSettings | WriteSettings;

export interface KotobaPayload {
  word: string;
  reading: string;
  meaningId: string;
  jlpt?: string;
  wordType?: string;
}

export interface KanjiPayload {
  character: string;
  meaningId: string;
  strokeCount: number;
  onyomi?: string[];
  kunyomi?: string[];
  jlpt?: string;
}

export type ItemPayload = KotobaPayload | KanjiPayload;

export interface AssignmentItem<P extends ItemPayload = ItemPayload> {
  position: number;
  ref_id: string;
  payload: P;
}

export interface QuizAnswer {
  position: number;
  dir: QuizDirection;
  answer: string | null;
  ms?: number;
}

export interface WriteAnswer {
  position: number;
  mistakes: number;
  completed: boolean;
  ms?: number;
}

export type SubmittedAnswer = QuizAnswer | WriteAnswer;

export interface QuizItemResult {
  position: number;
  dir: string | null;
  answer: string | null;
  correct: boolean;
}

export interface WriteItemResult {
  position: number;
  mistakes: number;
  completed: boolean;
  score: number;
}

export type ItemResult = QuizItemResult | WriteItemResult;

// ----------------------------------------------------------------------------- Batas (sama dengan RPC)

export const CLASSROOM_LIMITS = {
  maxActiveClassesPerTeacher: 10,
  maxMembersPerClass: 60,
  maxAssignmentsPerClass: 200,
  minItems: 1,
  maxItems: 50,
  maxPayloadBytes: 2048,
  maxAttempts: 10,
  maxSecondsPerQuestion: 120,
  defaultSecondsPerQuestion: 20,
  maxRepetitions: 5,
  maxNameLength: 60,
  maxStudentNoLength: 20,
  maxTitleLength: 80,
  maxInstructionsLength: 500,
  maxAnswerLength: 200,
  /** Toleransi pengumpulan setelah expires_at (antrean offline). */
  submitGraceMs: 30 * 60 * 1000,
} as const;

// ----------------------------------------------------------------------------- Kode gabung

const JOIN_CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

/** Huruf besar, tanpa spasi/tanda hubung. "abc 12-3" -> "ABC123". */
export function normalizeJoinCode(raw: string | null | undefined): string {
  return String(raw ?? '').replace(/[\s-]/g, '').toUpperCase();
}

export function isValidJoinCode(raw: string | null | undefined): boolean {
  return JOIN_CODE_RE.test(normalizeJoinCode(raw));
}

/** Kode ditampilkan "ABC 123" agar mudah dibacakan di kelas. */
export function formatJoinCode(code: string): string {
  const c = normalizeJoinCode(code);
  return c.length === 6 ? `${c.slice(0, 3)} ${c.slice(3)}` : c;
}

export const JOIN_QUERY_PARAM = 'kelas';

export function buildJoinLink(origin: string, code: string): string {
  const base = origin.replace(/\/+$/, '');
  return `${base}/?${JOIN_QUERY_PARAM}=${encodeURIComponent(normalizeJoinCode(code))}`;
}

/** Ambil kode dari query string (mis. location.search). null bila tidak ada/tidak valid. */
export function parseJoinCodeFromSearch(search: string | null | undefined): string | null {
  if (!search) return null;
  let value: string | null = null;
  try {
    value = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search).get(JOIN_QUERY_PARAM);
  } catch {
    return null;
  }
  return value && isValidJoinCode(value) ? normalizeJoinCode(value) : null;
}

// ----------------------------------------------------------------------------- Acak deterministik

/** PRNG mulberry32: seed yang sama -> urutan yang sama (pengerjaan yang dilanjutkan tetap identik). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Gabungkan seed dengan sub-kunci (mis. posisi soal) supaya tiap soal punya aliran acak sendiri. */
export function deriveSeed(seed: number, key: number | string): number {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  const s = String(key);
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}

/** Fisher-Yates dengan rng; tidak mengubah array asli. */
export function seededShuffle<T>(items: readonly T[], rng: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ----------------------------------------------------------------------------- Normalisasi jawaban

const KATAKANA_START = 0x30a1; // ァ
const KATAKANA_END = 0x30f6;   // ヶ

/** Cermin classroom_norm_kana: huruf kecil, buang spasi . - ・, katakana -> hiragana. */
export function normKana(value: string | null | undefined): string {
  const stripped = String(value ?? '').trim().toLowerCase().replace(/[\s　.\-・]/g, '');
  let out = '';
  for (const ch of stripped) {
    const code = ch.codePointAt(0)!;
    out += code >= KATAKANA_START && code <= KATAKANA_END ? String.fromCodePoint(code - 0x60) : ch;
  }
  return out;
}

/** Cermin classroom_norm_meaning: huruf kecil, buang isi kurung, rapatkan spasi. */
export function normMeaning(value: string | null | undefined): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^ +| +$/g, '');
}

/** Bagian makna yang bisa dijawab satu per satu ("Hubungan / Terkait" -> ["Hubungan", "Terkait"]). */
export function splitMeaning(key: string | null | undefined): string[] {
  return String(key ?? '')
    .split(/[,;/]/)
    .map(part => part.trim())
    .filter(part => normMeaning(part) !== '');
}

export function meaningMatches(answer: string | null | undefined, key: string | null | undefined): boolean {
  const a = normMeaning(answer);
  if (a === '') return false;
  if (a === normMeaning(key)) return true;
  return String(key ?? '').split(/[,;/]/).some(part => normMeaning(part) === a);
}

export function kanaMatches(answer: string | null | undefined, keys: readonly (string | null | undefined)[]): boolean {
  const a = normKana(answer);
  if (a === '') return false;
  return keys.some(k => {
    if (k == null) return false;
    if (normKana(k) === a) return true;
    return k.includes('.') && normKana(k.split('.')[0]) === a;
  });
}

/** Tampilan bacaan: "た.べる" -> "たべる". */
export function displayReading(reading: string): string {
  return reading.replace(/\./g, '').replace(/^-|-$/g, '');
}

// ----------------------------------------------------------------------------- Penilaian

function isKotobaPayload(p: ItemPayload): p is KotobaPayload {
  return typeof (p as KotobaPayload).word === 'string';
}

/** Cermin classroom_grade_quiz_item. */
export function gradeQuizItem(
  kind: AssignmentKind,
  payload: ItemPayload,
  dir: string | null | undefined,
  answer: string | null | undefined,
): boolean {
  if (answer == null) return false;
  if (kind === 'kotoba_quiz') {
    const p = payload as KotobaPayload;
    if (dir === 'jp_id') return meaningMatches(answer, p.meaningId);
    if (dir === 'id_jp') return kanaMatches(answer, [p.word, p.reading]);
    if (dir === 'kanji_reading') return kanaMatches(answer, [p.reading]);
  } else if (kind === 'kanji_quiz') {
    const p = payload as KanjiPayload;
    if (dir === 'jp_id') return meaningMatches(answer, p.meaningId);
    if (dir === 'id_jp') return answer.replace(/^ +| +$/g, '') === p.character;
    if (dir === 'kanji_reading') return kanaMatches(answer, [...(p.onyomi ?? []), ...(p.kunyomi ?? [])]);
  }
  return false;
}

/** Bulatkan seperti numeric Postgres (setengah menjauhi nol). */
export function roundHalfAway(value: number, decimals: number): number {
  const f = 10 ** decimals;
  const scaled = Math.abs(value) * f;
  // Toleransi galat biner (mis. 0.125 * 1000 = 124.99999...).
  const rounded = Math.floor(scaled + 0.5 + 1e-9);
  return (Math.sign(value) || 1) * rounded / f;
}

/** Cermin classroom_grade_write_item: 0..1. */
export function gradeWriteItem(strokeCount: number, repetitions: number, mistakes: number, completed: boolean): number {
  if (!completed) return 0;
  const sc = Math.max(Math.trunc(strokeCount) || 0, 1);
  const reps = Math.max(Math.trunc(repetitions) || 0, 1);
  const m = Math.min(Math.max(roundHalfAway(Number(mistakes) || 0, 0), 0), sc * 5 * reps);
  return Math.max(0, 1 - m / (sc * 2 * reps));
}

/** Satu jawaban per posisi (yang pertama dipakai), seperti submit_attempt. */
export function dedupeAnswers<A extends { position: number }>(answers: readonly A[]): Map<number, A> {
  const byPos = new Map<number, A>();
  for (const a of answers) {
    if (typeof a?.position !== 'number' || !Number.isFinite(a.position)) continue;
    if (!byPos.has(a.position)) byPos.set(a.position, a);
  }
  return byPos;
}

export interface GradeResult {
  /** 0..100, dua desimal. */
  score: number;
  itemResults: ItemResult[];
}

/** Cermin penilaian submit_attempt (nilai dan item_results). */
export function gradeSubmission(
  settings: AssignmentSettings,
  items: readonly AssignmentItem[],
  answers: readonly SubmittedAnswer[],
): GradeResult {
  const ordered = items.slice().sort((a, b) => a.position - b.position);
  if (ordered.length === 0) return { score: 0, itemResults: [] };
  const byPos = dedupeAnswers(answers);
  let total = 0;
  const itemResults: ItemResult[] = [];

  if (settings.kind === 'kanji_write') {
    for (const item of ordered) {
      const a = byPos.get(item.position) as WriteAnswer | undefined;
      const completed = Boolean(a?.completed);
      const mistakesRaw = a ? roundHalfAway(Number(a.mistakes) || 0, 0) : 0;
      const pts = gradeWriteItem((item.payload as KanjiPayload).strokeCount, settings.repetitions, mistakesRaw, completed);
      total += pts;
      itemResults.push({
        position: item.position,
        mistakes: Math.min(Math.max(mistakesRaw, 0), 999),
        completed,
        score: roundHalfAway(pts, 3),
      });
    }
  } else {
    const allowed = new Set<string>(settings.directions);
    for (const item of ordered) {
      const a = byPos.get(item.position) as QuizAnswer | undefined;
      const dir = a?.dir ?? null;
      const answer = a?.answer == null ? null : String(a.answer).slice(0, CLASSROOM_LIMITS.maxAnswerLength);
      const correct = dir !== null && allowed.has(dir) && gradeQuizItem(settings.kind, item.payload, dir, answer);
      if (correct) total += 1;
      itemResults.push({ position: item.position, dir, answer, correct });
    }
  }

  return { score: roundHalfAway((total / ordered.length) * 100, 2), itemResults };
}

// ----------------------------------------------------------------------------- Pengaturan & item

/** Cermin classroom_normalize_settings. */
export function normalizeSettings(kind: AssignmentKind, raw: Partial<Record<string, unknown>> | null | undefined): AssignmentSettings {
  const s = raw ?? {};
  const show: ResultVisibility = s.showResultToStudent === 'score' ? 'score' : 'score_and_answers';
  const toInt = (v: unknown, def: number) => {
    const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
    return Number.isFinite(n) ? Math.round(n) : def;
  };
  if (kind === 'kanji_write') {
    const reps = Math.min(Math.max(toInt(s.repetitions, 1), 1), CLASSROOM_LIMITS.maxRepetitions);
    return { kind, repetitions: reps, showOutline: false, showResultToStudent: show };
  }
  const dirsIn = Array.isArray(s.directions) ? s.directions : [];
  const dirs = QUIZ_DIRECTIONS.filter(d => dirsIn.includes(d)).sort();
  return {
    kind,
    directions: dirs.length > 0 ? dirs : ['jp_id'],
    answerMode: s.answerMode === 'typed' ? 'typed' : 'choice',
    secondsPerQuestion: Math.min(Math.max(toInt(s.secondsPerQuestion, CLASSROOM_LIMITS.defaultSecondsPerQuestion), 0),
                                 CLASSROOM_LIMITS.maxSecondsPerQuestion),
    showResultToStudent: show,
  };
}

function byteLength(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

/**
 * Validasi daftar item sebelum dikirim ke save_assignment (cermin validasi RPC).
 * Mengembalikan pesan error berbahasa Indonesia, atau null bila valid.
 */
export function validateItems(kind: AssignmentKind, items: readonly { ref_id: string; payload: ItemPayload }[]): string | null {
  if (items.length < CLASSROOM_LIMITS.minItems || items.length > CLASSROOM_LIMITS.maxItems) {
    return `Tugas harus berisi ${CLASSROOM_LIMITS.minItems} sampai ${CLASSROOM_LIMITS.maxItems} item.`;
  }
  for (let i = 0; i < items.length; i++) {
    const { ref_id, payload } = items[i];
    const n = i + 1;
    if (!payload || typeof payload !== 'object' || !ref_id || ref_id.length > 80 || byteLength(payload) > CLASSROOM_LIMITS.maxPayloadBytes) {
      return `Item ke-${n} tidak valid.`;
    }
    if (kind === 'kotoba_quiz') {
      const p = payload as KotobaPayload;
      if (!p.word || !p.reading || !p.meaningId) return `Item kosakata ke-${n} harus punya word, reading, meaningId.`;
    } else {
      const p = payload as KanjiPayload;
      if ([...(p.character ?? '')].length !== 1 || !p.meaningId || typeof p.strokeCount !== 'number'
          || p.strokeCount < 1 || p.strokeCount > 40) {
        return `Item kanji/kana ke-${n} harus punya character, meaningId, strokeCount (1-40).`;
      }
    }
  }
  return null;
}

/** Arah soal yang masuk akal untuk item ini (mis. kosakata kana saja tidak punya soal bacaan kanji). */
export function applicableDirections(kind: AssignmentKind, payload: ItemPayload, allowed: readonly QuizDirection[]): QuizDirection[] {
  return allowed.filter(dir => {
    if (kind === 'kotoba_quiz' && isKotobaPayload(payload)) {
      if (dir === 'kanji_reading') return normKana(payload.word) !== normKana(payload.reading);
      return true;
    }
    if (kind === 'kanji_quiz') {
      const p = payload as KanjiPayload;
      if (dir === 'kanji_reading') return (p.onyomi?.length ?? 0) + (p.kunyomi?.length ?? 0) > 0;
      return true;
    }
    return false;
  });
}

// ----------------------------------------------------------------------------- Waktu & status

export type AssignmentStatusForStudent = 'upcoming' | 'open' | 'in_progress' | 'submitted' | 'late_open' | 'closed' | 'exhausted';

export interface StudentAssignmentInfo {
  status: 'draft' | 'published' | 'closed';
  opens_at: string;
  due_at: string | null;
  max_attempts: number;
  attempts_used: number;
  submitted: boolean;
  in_progress_id: string | null;
}

/** Status tugas dari sisi siswa (untuk lencana & tombol). */
export function studentAssignmentStatus(a: StudentAssignmentInfo, now: Date = new Date()): AssignmentStatusForStudent {
  if (a.in_progress_id) return 'in_progress';
  const canRetry = a.attempts_used < a.max_attempts;
  if (a.status === 'closed') return a.submitted ? 'submitted' : 'closed';
  if (new Date(a.opens_at).getTime() > now.getTime()) return 'upcoming';
  if (a.submitted) return 'submitted';
  if (!canRetry) return 'exhausted';
  if (a.due_at && new Date(a.due_at).getTime() < now.getTime()) return 'late_open';
  return 'open';
}

/** Apakah siswa masih bisa menekan "Mulai"/"Coba lagi". */
export function canStartAttempt(a: StudentAssignmentInfo, now: Date = new Date()): boolean {
  if (a.in_progress_id) return true;
  if (a.status !== 'published') return false;
  if (new Date(a.opens_at).getTime() > now.getTime()) return false;
  return a.attempts_used < a.max_attempts;
}

/** Sisa detik sampai batas waktu pengerjaan (0 bila habis). */
export function secondsLeft(expiresAt: string, now: Date = new Date()): number {
  return Math.max(0, Math.floor((new Date(expiresAt).getTime() - now.getTime()) / 1000));
}

/** Masih boleh dikumpulkan (termasuk toleransi antrean offline)? */
export function withinSubmitWindow(expiresAt: string, now: Date = new Date()): boolean {
  return now.getTime() <= new Date(expiresAt).getTime() + CLASSROOM_LIMITS.submitGraceMs;
}

// ----------------------------------------------------------------------------- Pesan error RPC

export type JoinError = 'invalid_code' | 'too_many_attempts';

export function joinErrorMessage(err: JoinError | string): string {
  if (err === 'invalid_code') return 'Kode kelas tidak ditemukan, atau kelas sudah tidak menerima siswa baru.';
  if (err === 'too_many_attempts') return 'Terlalu banyak kode salah. Coba lagi dalam 1 jam.';
  return 'Gagal bergabung ke kelas.';
}
