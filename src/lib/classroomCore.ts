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

export type AssignmentKind = 'kotoba_quiz' | 'kanji_quiz' | 'kanji_write' | 'custom' | 'checklist' | 'cloze';
export type QuizDirection = 'jp_id' | 'id_jp' | 'kanji_reading';
export type AnswerMode = 'choice' | 'typed';
export type ResultVisibility = 'score' | 'score_and_answers';

export const ASSIGNMENT_KINDS: readonly AssignmentKind[] = ['kotoba_quiz', 'kanji_quiz', 'kanji_write', 'custom', 'checklist', 'cloze'];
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

/** Isi tugas kustom: kosakata (kata) atau kanji/kana (satu karakter per item). */
export type ContentType = 'kotoba' | 'kanji';

export type StudyStep = { type: 'study' };
export type WriteStepConfig = { type: 'write'; repetitions: number };
export type QuizStepConfig = { type: 'quiz'; directions: QuizDirection[]; answerMode: AnswerMode; secondsPerQuestion: number };
export type StepConfig = StudyStep | WriteStepConfig | QuizStepConfig;

/** Tugas kustom: satu set item + langkah yang disusun guru (cermin classroom_normalize_custom). */
export interface CustomSettings {
  kind: 'custom';
  content: ContentType;
  steps: StepConfig[];
  showResultToStudent: ResultVisibility;
}

/** Aktivitas tugas checklist: membuka mode yang sudah ada dengan deck tugas terpasang. */
export type PracticeActivityType = 'flashcard' | 'writing' | 'kanji_speed' | 'kotoba_guess';
export type PracticeActivity = { type: PracticeActivityType; times: number };
export type QuizActivity = { type: 'quiz'; directions: QuizDirection[]; answerMode: AnswerMode; secondsPerQuestion: number };
export type ChecklistActivity = PracticeActivity | QuizActivity;

/** Tugas checklist (cermin classroom_normalize_checklist). */
export interface ChecklistSettings {
  kind: 'checklist';
  content: ContentType;
  activities: ChecklistActivity[];
  showResultToStudent: ResultVisibility;
}

/** Tugas Isi Rumpang Dokkai (cermin classroom_normalize_settings 'cloze'): soal ada di snapshot item. */
export interface ClozeSettings {
  kind: 'cloze';
  showResultToStudent: ResultVisibility;
}

export type AssignmentSettings = QuizSettings | WriteSettings | CustomSettings | ChecklistSettings | ClozeSettings;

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

/**
 * Snapshot satu soal rumpang. Teks utuh = parts[0] answers[0] parts[1] ... answers[n-1] parts[n]
 * (parts selalu satu lebih banyak dari answers). decoys = kata pengecoh di bank kata (bacaan).
 */
export interface ClozePayload {
  kind: 'sentence' | 'dokkai';
  level?: string;
  title?: string;
  parts: string[];
  answers: string[];
  decoys?: string[];
}

export type ItemPayload = KotobaPayload | KanjiPayload;
/** Semua jenis snapshot item, termasuk soal rumpang (tipe terpisah agar kode kosakata/kanji tidak terganggu). */
export type AnyItemPayload = ItemPayload | ClozePayload;

export interface AssignmentItem<P extends ItemPayload = ItemPayload> {
  position: number;
  ref_id: string;
  payload: P;
}

export interface QuizAnswer {
  /** Indeks langkah (tugas kustom). */
  step?: number;
  position: number;
  dir: QuizDirection;
  answer: string | null;
  ms?: number;
}

export interface WriteAnswer {
  step?: number;
  position: number;
  mistakes: number;
  completed: boolean;
  ms?: number;
}

/** Jawaban satu soal rumpang: kata yang ditaruh di tiap rumpang (null = kosong), sejajar dengan payload.answers. */
export interface ClozeAnswer {
  position: number;
  words: (string | null)[];
  ms?: number;
}

export type SubmittedAnswer = QuizAnswer | WriteAnswer;

export interface QuizItemResult {
  step?: number;
  position: number;
  dir: string | null;
  answer: string | null;
  correct: boolean;
}

export interface WriteItemResult {
  step?: number;
  position: number;
  mistakes: number;
  completed: boolean;
  score: number;
}

/** Hasil satu soal rumpang (tanpa kunci 'correct': nilai item = score 0..1). */
export interface ClozeItemResult {
  position: number;
  hits: number;
  total: number;
  score: number;
  words: (string | null)[];
  blanks: boolean[];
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
  maxClozePayloadBytes: 4096,
  maxClozeBlanks: 8,
  maxClozeWordLength: 30,
  maxClozeTextLength: 800,
  maxClozeDecoys: 4,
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

/** Kata di rumpang dibandingkan persis; satu jawaban per posisi (yang pertama dipakai). Cermin classroom_grade_cloze. */
export function gradeClozeItem(payload: ClozePayload, answer: ClozeAnswer | undefined): ClozeItemResult {
  const total = payload.answers.length;
  const words = payload.answers.map((_, i) => {
    const w = answer?.words?.[i];
    return typeof w === 'string' ? w.slice(0, 60) : null;
  });
  const blanks = payload.answers.map((a, i) => words[i] !== null && words[i] === a);
  const hits = blanks.filter(Boolean).length;
  return { position: -1, hits, total, score: total > 0 ? roundHalfAway(hits / total, 3) : 0, words, blanks };
}

export function gradeClozeSubmission(
  items: readonly { position: number; payload: unknown }[],
  answers: readonly unknown[],
): { score: number; itemResults: ClozeItemResult[] } {
  const ordered = items.slice().sort((a, b) => a.position - b.position);
  const byPos = dedupeAnswers(answers as readonly ClozeAnswer[]);
  let hits = 0;
  let total = 0;
  const itemResults: ClozeItemResult[] = [];
  for (const item of ordered) {
    const r = gradeClozeItem(item.payload as ClozePayload, byPos.get(item.position));
    r.position = item.position;
    hits += r.hits;
    total += r.total;
    itemResults.push(r);
  }
  return { score: total > 0 ? roundHalfAway((hits / total) * 100, 2) : 0, itemResults };
}

/** Cermin classroom_valid_cloze_payload; null bila valid, selain itu pesan untuk guru. */
export function validateClozePayload(p: unknown): string | null {
  const L = CLASSROOM_LIMITS;
  const c = p as Partial<ClozePayload> | null;
  if (!c || typeof c !== 'object' || (c.kind !== 'sentence' && c.kind !== 'dokkai')) return 'jenis soal tidak dikenal';
  if (!Array.isArray(c.parts) || !Array.isArray(c.answers)) return 'bagian soal tidak lengkap';
  if (c.answers.length < 1 || c.answers.length > L.maxClozeBlanks) return `jumlah rumpang harus 1-${L.maxClozeBlanks}`;
  if (c.parts.length !== c.answers.length + 1) return 'jumlah bagian teks tidak cocok dengan rumpang';
  let len = 0;
  for (const t of c.parts) {
    if (typeof t !== 'string' || [...t].length > 700) return 'bagian teks tidak valid';
    len += [...t].length;
  }
  for (const a of c.answers) {
    if (typeof a !== 'string' || [...a].length < 1 || [...a].length > L.maxClozeWordLength) return 'kata jawaban tidak valid';
    len += [...a].length;
  }
  if (len > L.maxClozeTextLength) return 'teks terlalu panjang';
  if (c.decoys !== undefined) {
    if (!Array.isArray(c.decoys) || c.decoys.length > L.maxClozeDecoys) return 'pengecoh terlalu banyak';
    if (c.decoys.some(d => typeof d !== 'string' || [...d].length < 1 || [...d].length > L.maxClozeWordLength)) return 'pengecoh tidak valid';
  }
  return null;
}

/** Teks utuh soal rumpang. */
export function clozeFullText(p: ClozePayload): string {
  return p.parts.map((t, i) => t + (p.answers[i] ?? '')).join('');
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
  if (settings.kind === 'cloze') return gradeClozeSubmission(items, answers) as unknown as GradeResult;
  if (settings.kind === 'custom') return gradeCustomSubmission(settings, items, answers);
  if (settings.kind === 'checklist') return gradeCustomSubmission(legacyToCustom(settings), items, answers);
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
  if (kind === 'cloze') return { kind, showResultToStudent: show };
  if (kind === 'custom') return normalizeCustom(s);
  if (kind === 'checklist') return normalizeChecklist(s);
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
export function validateItems(kind: AssignmentKind, items: readonly { ref_id: string; payload: AnyItemPayload }[]): string | null {
  if (items.length < CLASSROOM_LIMITS.minItems || items.length > CLASSROOM_LIMITS.maxItems) {
    return `Tugas harus berisi ${CLASSROOM_LIMITS.minItems} sampai ${CLASSROOM_LIMITS.maxItems} item.`;
  }
  for (let i = 0; i < items.length; i++) {
    const { ref_id, payload } = items[i];
    const n = i + 1;
    const maxBytes = kind === 'cloze' ? CLASSROOM_LIMITS.maxClozePayloadBytes : CLASSROOM_LIMITS.maxPayloadBytes;
    if (!payload || typeof payload !== 'object' || !ref_id || ref_id.length > 80 || byteLength(payload) > maxBytes) {
      return `Item ke-${n} tidak valid.`;
    }
    if (kind === 'cloze') {
      if (validateClozePayload(payload)) return `Item rumpang ke-${n} tidak valid.`;
    } else if (kind === 'kotoba_quiz') {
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

// ----------------------------------------------------------------------------- Bentuk data RPC

export interface TeachingClass {
  id: string;
  name: string;
  level: string | null;
  teacherName: string | null;
  joinCode: string;
  joinOpen: boolean;
  archivedAt: string | null;
  createdAt: string;
  memberCount: number;
  publishedCount: number;
}

export interface StudyingClass {
  id: string;
  name: string;
  level: string | null;
  teacherName: string | null;
  displayName: string;
  joinedAt: string;
  pendingCount: number;
}

export interface MyClasses {
  teaching: TeachingClass[];
  studying: StudyingClass[];
}

export interface ClassMember {
  userId: string;
  displayName: string;
  studentNo: string | null;
  joinedAt: string;
}

export interface AssignmentSummary {
  id: string;
  kind: AssignmentKind;
  title: string;
  instructions: string | null;
  settings: AssignmentSettings;
  itemCount: number;
  opensAt: string;
  dueAt: string | null;
  maxAttempts: number;
  status: 'draft' | 'published' | 'closed';
  createdAt: string;
  /** Guru: jumlah siswa yang sudah mengumpulkan / menyelesaikan checklist. */
  submittedCount?: number;
  /** Guru: sudah ada pengerjaan atau progres (isi & aktivitas dikunci). */
  hasWork?: boolean;
  /** Siswa: */
  attemptsUsed?: number;
  bestScore?: number | null;
  submitted?: boolean;
  inProgressId?: string | null;
  /** Siswa, tugas checklist: progres per aktivitas. */
  progress?: ActivityProgress[];
  /** Siswa: nilai & catatan dari guru. */
  grade?: number | null;
  gradeComment?: string | null;
}

export interface ActivityProgress {
  activity: number;
  count: number;
  bestScore: number | null;
}

type Row = Record<string, unknown>;

const str = (v: unknown, def = ''): string => (typeof v === 'string' ? v : def);
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const int = (v: unknown): number => Math.max(0, Math.trunc(Number(v) || 0));
const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter((r): r is Row => !!r && typeof r === 'object') : []);

export function parseMyClasses(data: unknown): MyClasses {
  const d = (data && typeof data === 'object' ? data : {}) as Row;
  return {
    teaching: rows(d.teaching).map(r => ({
      id: str(r.id),
      name: str(r.name),
      level: strOrNull(r.level),
      teacherName: strOrNull(r.teacher_name),
      joinCode: str(r.join_code),
      joinOpen: r.join_open !== false,
      archivedAt: strOrNull(r.archived_at),
      createdAt: str(r.created_at),
      memberCount: int(r.member_count),
      publishedCount: int(r.published_count),
    })).filter(c => c.id),
    studying: rows(d.studying).map(r => ({
      id: str(r.id),
      name: str(r.name),
      level: strOrNull(r.level),
      teacherName: strOrNull(r.teacher_name),
      displayName: str(r.display_name),
      joinedAt: str(r.joined_at),
      pendingCount: int(r.pending_count),
    })).filter(c => c.id),
  };
}

export function parseMembers(data: unknown): ClassMember[] {
  return rows(data).map(r => ({
    userId: str(r.user_id),
    displayName: str(r.display_name),
    studentNo: strOrNull(r.student_no),
    joinedAt: str(r.joined_at),
  })).filter(m => m.userId);
}

export function parseAssignments(data: unknown): AssignmentSummary[] {
  return rows(data).map(r => {
    const kind = (ASSIGNMENT_KINDS as readonly string[]).includes(str(r.kind)) ? (r.kind as AssignmentKind) : 'kotoba_quiz';
    const status = r.status === 'published' || r.status === 'closed' ? r.status : 'draft';
    const a: AssignmentSummary = {
      id: str(r.id),
      kind,
      title: str(r.title),
      instructions: strOrNull(r.instructions),
      settings: normalizeSettings(kind, (r.settings && typeof r.settings === 'object' ? r.settings : {}) as Record<string, unknown>),
      itemCount: int(r.item_count),
      opensAt: str(r.opens_at),
      dueAt: strOrNull(r.due_at),
      maxAttempts: Math.max(1, int(r.max_attempts)),
      status,
      createdAt: str(r.created_at),
    };
    if ('submitted_count' in r) a.submittedCount = int(r.submitted_count);
    if ('has_work' in r) a.hasWork = r.has_work === true;
    if ('attempts_used' in r) {
      a.attemptsUsed = int(r.attempts_used);
      a.bestScore = r.best_score == null ? null : Number(r.best_score);
      a.submitted = r.submitted === true;
      a.inProgressId = strOrNull(r.in_progress_id);
      a.progress = parseProgress(r.progress);
      a.grade = r.grade == null ? null : Number(r.grade);
      a.gradeComment = strOrNull(r.grade_comment);
    }
    return a;
  }).filter(a => a.id);
}

/** Total tugas tertunda di semua kelas yang diikuti (untuk lencana di Home). */
export function totalPending(classes: MyClasses): number {
  return classes.studying.reduce((sum, c) => sum + c.pendingCount, 0);
}

/** Pesan error RPC kelas yang ramah. */
export const PREMIUM_REQUIRED_MESSAGE = 'Ruang Kelas khusus akun Premium (akses Full).';

/** Server menolak karena akun belum Premium (lihat 20261205_classroom_premium.sql). */
export function isPremiumRequired(err: { message?: string } | null | undefined): boolean {
  return /premium_required/i.test(err?.message || '');
}

export function classroomError(err: { code?: string; message?: string } | null | undefined): string {
  if (!err) return 'Terjadi kesalahan.';
  const msg = err.message || '';
  if (
    err.code === '42P01' || err.code === 'PGRST205' || err.code === 'PGRST202' || err.code === '42883' ||
    /does not exist|schema cache|Could not find the (table|function)/i.test(msg)
  ) {
    return 'Fitur Kelas belum aktif di server.';
  }
  if (err.code === 'P0001' || err.code === 'P0002' || err.code === '22023') return msg || 'Permintaan ditolak.';
  if (isPremiumRequired(err)) return PREMIUM_REQUIRED_MESSAGE;
  if (/Harus login/i.test(msg)) return 'Masuk ke akun dulu untuk memakai fitur Kelas.';
  if (err.code === '42501' || /row-level security|permission denied/i.test(msg)) return msg && !/permission denied|row-level/i.test(msg) ? msg : 'Akses ditolak.';
  if (/Failed to fetch|NetworkError|timeout|aborted/i.test(msg)) return 'Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.';
  return msg || 'Terjadi kesalahan.';
}

export const ASSIGNMENT_KIND_LABEL: Record<AssignmentKind, string> = {
  cloze: 'Isi Rumpang Dokkai',
  checklist: 'Tugas',
  custom: 'Tugas kustom',
  kotoba_quiz: 'Hafalan kosakata',
  kanji_quiz: 'Hafalan kanji',
  kanji_write: 'Menulis kanji/kana',
};

export const CLASS_LEVELS = ['Kana', 'N5', 'N4', 'N3', 'N2', 'N1', 'Kaigo', 'SSW', 'Lainnya'] as const;

/** Teks persetujuan data yang ditampilkan saat bergabung (lihat keputusan privasi di dokumen rancangan). */
export const JOIN_CONSENT_TEXT =
  'Saya setuju nama tampilan, nomor absen, dan nilai tugas saya di kelas ini dapat dilihat oleh guru kelas. ' +
  'Bila saya keluar atau dikeluarkan dari kelas, data pengerjaan saya di kelas ini dihapus.';

// ----------------------------------------------------------------------------- Waktu untuk input datetime-local

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** ISO -> nilai <input type="datetime-local"> di zona waktu perangkat ("2026-12-05T07:30"). */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** Nilai datetime-local (waktu perangkat) -> ISO UTC; kosong/tidak valid -> null. */
export function fromLocalInput(value: string | null | undefined): string | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Item cocok untuk jenis tugas? (dipakai saat guru mengganti jenis tugas) */
export function itemFitsKind(kind: AssignmentKind, item: { ref_id: string; payload: AnyItemPayload }): boolean {
  if ('parts' in item.payload) return kind === 'cloze';
  if (kind === 'cloze') return false;
  const isKotoba = typeof (item.payload as KotobaPayload).word === 'string';
  if (kind === 'kotoba_quiz') return isKotoba;
  if (isKotoba) return false;
  if (kind === 'kanji_quiz') return !item.ref_id.startsWith('kana:');
  return true;
}

export interface DraftCheck {
  title: string;
  itemCount: number;
  opensAt: string | null;
  dueAt: string | null;
}

/** Validasi ringan sebelum menyimpan tugas; null bila siap. */
export function draftProblem(d: DraftCheck): string | null {
  if (!d.title.trim()) return 'Judul tugas wajib diisi.';
  if (d.itemCount < CLASSROOM_LIMITS.minItems) return 'Pilih minimal 1 item.';
  if (d.itemCount > CLASSROOM_LIMITS.maxItems) return `Maksimal ${CLASSROOM_LIMITS.maxItems} item per tugas.`;
  if (d.dueAt && new Date(d.dueAt).getTime() <= (d.opensAt ? new Date(d.opensAt).getTime() : Date.now())) {
    return 'Tenggat harus setelah waktu buka.';
  }
  return null;
}

// ----------------------------------------------------------------------------- Pengerjaan (siswa)

export interface StartedAttempt {
  submissionId: string;
  attemptNo: number;
  seed: number;
  startedAt: string;
  expiresAt: string;
  assignment: {
    id: string;
    kind: AssignmentKind;
    title: string;
    instructions: string | null;
    settings: AssignmentSettings;
    dueAt: string | null;
  };
  items: AssignmentItem[];
}

export function parseStartedAttempt(data: unknown): StartedAttempt | null {
  const d = (data && typeof data === 'object' ? data : null) as Row | null;
  if (!d || !str(d.submission_id)) return null;
  const a = (d.assignment && typeof d.assignment === 'object' ? d.assignment : {}) as Row;
  const kind = (ASSIGNMENT_KINDS as readonly string[]).includes(str(a.kind)) ? (a.kind as AssignmentKind) : null;
  if (!kind) return null;
  const items = rows(d.items)
    .filter(r => typeof r.ref_id === 'string' && r.payload && typeof r.payload === 'object')
    .map(r => ({ position: Math.trunc(Number(r.position) || 0), ref_id: r.ref_id as string, payload: r.payload as ItemPayload }));
  return {
    submissionId: str(d.submission_id),
    attemptNo: Math.max(1, int(d.attempt_no)),
    seed: Math.trunc(Number(d.seed) || 0),
    startedAt: str(d.started_at),
    expiresAt: str(d.expires_at),
    assignment: {
      id: str(a.id),
      kind,
      title: str(a.title),
      instructions: strOrNull(a.instructions),
      settings: normalizeSettings(kind, (a.settings && typeof a.settings === 'object' ? a.settings : {}) as Record<string, unknown>),
      dueAt: strOrNull(a.due_at),
    },
    items,
  };
}

export interface SubmitResult {
  submissionId: string;
  score: number;
  late: boolean;
  firstCompletion: boolean;
  /** null bila guru memilih "nilai saja". */
  itemResults: ItemResult[] | null;
  correctAnswers: AssignmentItem[] | null;
}

export function parseSubmitResult(data: unknown): SubmitResult | null {
  const d = (data && typeof data === 'object' ? data : null) as Row | null;
  if (!d || !str(d.submission_id)) return null;
  return {
    submissionId: str(d.submission_id),
    score: Math.max(0, Math.min(100, Number(d.score) || 0)),
    late: d.late === true,
    firstCompletion: d.first_completion === true,
    itemResults: Array.isArray(d.item_results) ? (rows(d.item_results) as unknown as ItemResult[]) : null,
    correctAnswers: Array.isArray(d.correct_answers)
      ? rows(d.correct_answers).map(r => ({ position: Math.trunc(Number(r.position) || 0), ref_id: '', payload: r.payload as ItemPayload }))
      : null,
  };
}

/** Gagal karena jaringan (boleh diantre & dikirim ulang), bukan karena ditolak server. */
export function isNetworkErrorMessage(msg: string | null | undefined): boolean {
  return /Tidak dapat terhubung|Failed to fetch|NetworkError|timeout|aborted|Load failed/i.test(msg ?? '');
}

/** EXP & gold untuk tugas kelas: rumus kuis yang sama dengan modul lain, berdasarkan nilai. */
export function classroomRewardInputs(itemCount: number, score: number): { totalQuestions: number; correctCount: number } {
  const n = Math.max(1, Math.trunc(itemCount));
  return { totalQuestions: n, correctCount: Math.max(0, Math.min(n, Math.round((score / 100) * n))) };
}

/** Teks jawaban benar untuk layar hasil. */
export function expectedAnswerText(kind: AssignmentKind, payload: AnyItemPayload, dir: string | null): string {
  if ('parts' in payload) return (payload as ClozePayload).answers.join(' / ');
  if ('word' in payload && typeof (payload as KotobaPayload).word === 'string') {
    const p = payload as KotobaPayload;
    if (dir === 'jp_id') return p.meaningId;
    if (dir === 'kanji_reading') return p.reading;
    return p.word === p.reading ? p.word : `${p.word} (${p.reading})`;
  }
  const p = payload as KanjiPayload;
  if (kind === 'kanji_write') return `${p.character} · ${p.meaningId}`;
  if (dir === 'jp_id') return p.meaningId;
  if (dir === 'kanji_reading') return [...(p.onyomi ?? []), ...(p.kunyomi ?? [])].map(displayReading).join('、');
  return p.character;
}

// ----------------------------------------------------------------------------- Laporan guru

export interface OverviewAssignment { id: string; title: string; kind: AssignmentKind; status: string; dueAt: string | null }
export interface OverviewCell { attempts: number; bestScore: number | null; submitted: boolean; late: boolean; grade: number | null }
export interface ClassOverview {
  members: ClassMember[];
  assignments: OverviewAssignment[];
  /** key `${userId}|${assignmentId}` */
  cells: Map<string, OverviewCell>;
}

export const cellKey = (userId: string, assignmentId: string) => `${userId}|${assignmentId}`;

export function parseClassOverview(data: unknown): ClassOverview {
  const d = (data && typeof data === 'object' ? data : {}) as Row;
  const cells = new Map<string, OverviewCell>();
  for (const r of rows(d.cells)) {
    if (!str(r.user_id) || !str(r.assignment_id)) continue;
    cells.set(cellKey(str(r.user_id), str(r.assignment_id)), {
      attempts: int(r.attempts),
      bestScore: r.best_score == null ? null : Number(r.best_score),
      submitted: r.submitted === true,
      late: r.late === true,
      grade: r.grade == null ? null : Number(r.grade),
    });
  }
  return {
    members: parseMembers(d.members),
    assignments: rows(d.assignments).map(r => ({
      id: str(r.id),
      title: str(r.title),
      kind: (ASSIGNMENT_KINDS as readonly string[]).includes(str(r.kind)) ? (r.kind as AssignmentKind) : 'kotoba_quiz',
      status: str(r.status),
      dueAt: strOrNull(r.due_at),
    })).filter(a => a.id),
    cells,
  };
}

export interface ReportStudent {
  userId: string;
  displayName: string;
  studentNo: string | null;
  attempts: number;
  bestScore: number | null;
  submittedAt: string | null;
  late: boolean;
  totalMs: number | null;
  focusLost: number;
  done: boolean;
  progress: ActivityProgress[];
  grade: number | null;
  gradeComment: string | null;
}

export interface ReportItem {
  position: number;
  refId: string;
  payload: ItemPayload;
  answered: number;
  /** 0..1, null bila belum ada yang menjawab. */
  correctRate: number | null;
  topWrong: { answer: string; count: number }[];
}

export interface ReportStep {
  index: number;
  config: StepConfig;
  /** Rata-rata 0..100 dari pengerjaan terbaik siswa; null untuk hafalan / belum ada yang mengumpulkan. */
  average: number | null;
}

export interface AssignmentReport {
  assignment: { id: string; title: string; kind: AssignmentKind; dueAt: string | null; status: string; maxAttempts: number; settings: AssignmentSettings };
  steps: ReportStep[];
  students: ReportStudent[];
  items: ReportItem[];
}

export function parseAssignmentReport(data: unknown): AssignmentReport | null {
  const d = (data && typeof data === 'object' ? data : null) as Row | null;
  if (!d) return null;
  const a = (d.assignment && typeof d.assignment === 'object' ? d.assignment : null) as Row | null;
  if (!a || !str(a.id)) return null;
  const kind = (ASSIGNMENT_KINDS as readonly string[]).includes(str(a.kind)) ? (a.kind as AssignmentKind) : 'kotoba_quiz';
  return {
    assignment: {
      id: str(a.id), title: str(a.title), kind, dueAt: strOrNull(a.due_at), status: str(a.status), maxAttempts: Math.max(1, int(a.max_attempts)),
      settings: normalizeSettings(kind, (a.settings && typeof a.settings === 'object' ? a.settings : {}) as Record<string, unknown>),
    },
    steps: rows(d.steps).map(r => {
      const config = normalizeCustom({ steps: [r.config ?? { type: r.type }] }).steps[0];
      return config ? { index: int(r.index), config, average: r.average == null ? null : Number(r.average) } : null;
    }).filter((x): x is ReportStep => x !== null),
    students: rows(d.students).map(r => ({
      userId: str(r.user_id),
      displayName: str(r.display_name),
      studentNo: strOrNull(r.student_no),
      attempts: int(r.attempts),
      bestScore: r.best_score == null ? null : Number(r.best_score),
      submittedAt: strOrNull(r.submitted_at),
      late: r.late === true,
      totalMs: r.total_ms == null ? null : int(r.total_ms),
      focusLost: int(r.focus_lost),
      done: r.done === true,
      progress: parseProgress(r.progress),
      grade: r.grade == null ? null : Number(r.grade),
      gradeComment: strOrNull(r.grade_comment),
    })).filter(s => s.userId),
    items: rows(d.items)
      .filter(r => r.payload && typeof r.payload === 'object')
      .map(r => ({
        position: int(r.position),
        refId: str(r.ref_id),
        payload: r.payload as ItemPayload,
        answered: int(r.answered),
        correctRate: r.correct_rate == null ? null : Math.max(0, Math.min(1, Number(r.correct_rate) || 0)),
        topWrong: rows(r.top_wrong).map(w => ({ answer: str(w.answer), count: int(w.count) })).filter(w => w.answer),
      })),
  };
}

/** Statistik satu rumpang untuk laporan guru (dari teacher_cloze_blank_stats). */
export interface ClozeBlankStat {
  index: number;
  answer: string;
  answered: number;
  rate: number | null;
  topWrong: { answer: string; count: number }[];
}
export interface ClozeItemStat { position: number; blanks: ClozeBlankStat[] }

export function parseClozeBlankStats(data: unknown): ClozeItemStat[] {
  return rows(data).map(r => ({
    position: int(r.position),
    blanks: rows(r.blanks).map(b => ({
      index: int(b.index),
      answer: str(b.answer),
      answered: int(b.answered),
      rate: b.rate == null ? null : Math.max(0, Math.min(1, Number(b.rate) || 0)),
      topWrong: rows(b.top_wrong).map(w => ({ answer: str(w.answer), count: int(w.count) })).filter(w => w.answer),
    })),
  }));
}

export interface ReportSummary {
  submitted: number;
  total: number;
  average: number | null;
  late: number;
  /** Siswa yang keluar aplikasi >= 3 kali saat mengerjakan (perlu diperhatikan, bukan otomatis curang). */
  focusFlagged: number;
  /** Item dengan tingkat benar terendah (maks 5), hanya yang sudah dijawab. */
  hardest: ReportItem[];
}

export const FOCUS_FLAG_THRESHOLD = 3;

export function summarizeReport(r: AssignmentReport): ReportSummary {
  const done = r.students.filter(s => s.bestScore != null);
  const avg = done.length ? done.reduce((s, x) => s + (x.bestScore ?? 0), 0) / done.length : null;
  return {
    submitted: done.length,
    total: r.students.length,
    average: avg == null ? null : roundHalfAway(avg, 1),
    late: done.filter(s => s.late).length,
    focusFlagged: done.filter(s => s.focusLost >= FOCUS_FLAG_THRESHOLD).length,
    hardest: r.items.filter(i => i.correctRate != null && i.answered > 0)
      .sort((a, b) => (a.correctRate! - b.correctRate!) || (b.answered - a.answered))
      .slice(0, 5),
  };
}

/** "3 mnt 20 dtk" */
export function formatDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return '-';
  const total = Math.round(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m} mnt ${s} dtk` : `${s} dtk`;
}

// ----------------------------------------------------------------------------- Tugas kustom

export const CUSTOM_LIMITS = { maxSteps: 6, maxWriteRepetitions: 10, writesPerAssignment: 70 } as const;

export const STEP_LABEL: Record<StepConfig['type'], string> = {
  study: 'Hafalan',
  write: 'Menulis',
  quiz: 'Kuis',
};

export const DIRECTION_LABEL: Record<QuizDirection, string> = {
  jp_id: 'arti',
  id_jp: 'bahasa Jepang',
  kanji_reading: 'cara baca',
};

/** Cermin classroom_normalize_custom (tanpa melempar; masalah dilaporkan customProblem). */
export function normalizeCustom(raw: Partial<Record<string, unknown>> | null | undefined): CustomSettings {
  const s = raw ?? {};
  const toInt = (v: unknown, def: number) => {
    const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
    return Number.isFinite(n) ? Math.round(n) : def;
  };
  const rawSteps = Array.isArray(s.steps) ? (s.steps as Record<string, unknown>[]) : [];
  const steps: StepConfig[] = [];
  for (const st of rawSteps.slice(0, CUSTOM_LIMITS.maxSteps)) {
    if (!st || typeof st !== 'object') continue;
    if (st.type === 'study') steps.push({ type: 'study' });
    else if (st.type === 'write') {
      steps.push({ type: 'write', repetitions: Math.min(Math.max(toInt(st.repetitions, 1), 1), CUSTOM_LIMITS.maxWriteRepetitions) });
    } else if (st.type === 'quiz') {
      const dirsIn = Array.isArray(st.directions) ? st.directions : [];
      const dirs = QUIZ_DIRECTIONS.filter(d => dirsIn.includes(d)).sort();
      steps.push({
        type: 'quiz',
        directions: dirs.length ? dirs : ['jp_id'],
        answerMode: st.answerMode === 'typed' ? 'typed' : 'choice',
        secondsPerQuestion: Math.min(Math.max(toInt(st.secondsPerQuestion, CLASSROOM_LIMITS.defaultSecondsPerQuestion), 0),
                                     CLASSROOM_LIMITS.maxSecondsPerQuestion),
      });
    }
  }
  return {
    kind: 'custom',
    content: s.content === 'kanji' ? 'kanji' : 'kotoba',
    steps,
    showResultToStudent: s.showResultToStudent === 'score' ? 'score' : 'score_and_answers',
  };
}

/** Masalah pengaturan kustom yang akan ditolak server; null bila siap. */
export function customProblem(settings: CustomSettings): string | null {
  if (settings.steps.length < 1 || settings.steps.length > CUSTOM_LIMITS.maxSteps) return `Tugas harus punya 1 sampai ${CUSTOM_LIMITS.maxSteps} langkah.`;
  if (!settings.steps.some(st => st.type !== 'study')) return 'Tambahkan minimal satu langkah menulis atau kuis.';
  return null;
}

export const isGradedStep = (st: StepConfig) => st.type !== 'study';

/** Cermin classroom_grade_custom. */
export function gradeCustomSubmission(
  settings: CustomSettings,
  items: readonly AssignmentItem[],
  answers: readonly SubmittedAnswer[],
): GradeResult {
  const ordered = items.slice().sort((a, b) => a.position - b.position);
  const quizKind: AssignmentKind = settings.content === 'kanji' ? 'kanji_quiz' : 'kotoba_quiz';
  // Satu jawaban per (langkah, posisi): yang pertama dipakai.
  const first = new Map<string, SubmittedAnswer>();
  for (const a of answers) {
    if (typeof a?.step !== 'number' || typeof a?.position !== 'number') continue;
    const key = `${a.step}|${a.position}`;
    if (!first.has(key)) first.set(key, a);
  }
  let total = 0;
  let graded = 0;
  const itemResults: ItemResult[] = [];
  settings.steps.forEach((st, stepIndex) => {
    if (st.type === 'study') return;
    let sum = 0;
    for (const item of ordered) {
      const a = first.get(`${stepIndex}|${item.position}`);
      if (st.type === 'write') {
        const p = item.payload as KanjiPayload & { writeStrokes?: number };
        const strokes = typeof p.strokeCount === 'number' ? p.strokeCount : typeof p.writeStrokes === 'number' ? p.writeStrokes : 1;
        const w = a as WriteAnswer | undefined;
        const mistakes = w ? roundHalfAway(Number(w.mistakes) || 0, 0) : 0;
        const completed = Boolean(w?.completed);
        const pts = gradeWriteItem(Math.round(strokes), st.repetitions, mistakes, completed);
        sum += pts;
        itemResults.push({ step: stepIndex, position: item.position, mistakes: Math.min(Math.max(mistakes, 0), 999), completed, score: roundHalfAway(pts, 3) });
      } else {
        const q = a as QuizAnswer | undefined;
        const dir = q?.dir ?? null;
        const answer = q?.answer == null ? null : String(q.answer).slice(0, CLASSROOM_LIMITS.maxAnswerLength);
        const correct = dir !== null && st.directions.includes(dir) && gradeQuizItem(quizKind, item.payload, dir, answer);
        if (correct) sum += 1;
        itemResults.push({ step: stepIndex, position: item.position, dir, answer, correct });
      }
    }
    graded += 1;
    total += ordered.length ? sum / ordered.length : 0;
  });
  return { score: graded ? roundHalfAway((total / graded) * 100, 2) : 0, itemResults };
}

/** Tugas lama (satu jenis) sebagai tugas kustom satu langkah, untuk editor & runner. */
export function legacyToCustom(settings: AssignmentSettings): CustomSettings {
  if (settings.kind === 'custom') return settings;
  if (settings.kind === 'checklist') {
    // Hanya kuis yang dijalankan runner tugas; aktivitas lain membuka mode masing-masing.
    const quiz = settings.activities.find((a): a is QuizActivity => a.type === 'quiz');
    return {
      kind: 'custom', content: settings.content, showResultToStudent: settings.showResultToStudent,
      steps: quiz ? [{ type: 'quiz', directions: quiz.directions, answerMode: quiz.answerMode, secondsPerQuestion: quiz.secondsPerQuestion }] : [],
    };
  }
  if (settings.kind === 'cloze') {
    // Tugas rumpang tidak punya langkah kuis/menulis; runner & editornya sendiri (ClozeTask).
    return { kind: 'custom', content: 'kotoba', steps: [], showResultToStudent: settings.showResultToStudent };
  }
  if (settings.kind === 'kanji_write') {
    return { kind: 'custom', content: 'kanji', steps: [{ type: 'write', repetitions: settings.repetitions }], showResultToStudent: settings.showResultToStudent };
  }
  return {
    kind: 'custom',
    content: settings.kind === 'kanji_quiz' ? 'kanji' : 'kotoba',
    steps: [{ type: 'quiz', directions: settings.directions, answerMode: settings.answerMode, secondsPerQuestion: settings.secondsPerQuestion }],
    showResultToStudent: settings.showResultToStudent,
  };
}

/** Item cocok dengan isi tugas kustom? */
export function itemFitsContent(content: ContentType, item: { payload: ItemPayload }): boolean {
  const isKotoba = typeof (item.payload as KotobaPayload).word === 'string';
  return content === 'kotoba' ? isKotoba : !isKotoba;
}

const KANA_RE = /[ぁ-ゖァ-ヺ]/;
const KANJI_RE = /[一-鿿㐀-䶿]/;

/** Huruf yang ditulis siswa untuk sebuah kata (kanji + kana; tanda baca, ー, 々 dilewati). */
export function writeCharsOfWord(word: string): string[] {
  return [...(word ?? '')].filter(ch => KANA_RE.test(ch) || KANJI_RE.test(ch));
}

export interface SuggestionInput {
  content: ContentType;
  itemCount: number;
  /** Ada item yang mengandung kanji (kosakata) / item kanji (bukan kana). */
  hasKanji: boolean;
}

/** Pengulangan menulis yang disarankan: sekitar 70 tulisan per tugas (10 item -> 7x), 2..10. */
export function suggestedRepetitions(itemCount: number): number {
  const n = Math.max(1, Math.trunc(itemCount));
  return Math.min(CUSTOM_LIMITS.maxWriteRepetitions, Math.max(2, Math.round(CUSTOM_LIMITS.writesPerAssignment / n)));
}

/** Saran susunan langkah berdasarkan isi dan jumlah item. */
export function suggestSteps({ content, itemCount, hasKanji }: SuggestionInput): StepConfig[] {
  const reps = suggestedRepetitions(itemCount);
  const steps: StepConfig[] = [{ type: 'study' }, { type: 'write', repetitions: reps }];
  if (content === 'kotoba') {
    steps.push({ type: 'quiz', directions: ['id_jp', 'jp_id'], answerMode: 'choice', secondsPerQuestion: 20 });
    if (hasKanji) steps.push({ type: 'quiz', directions: ['kanji_reading'], answerMode: 'typed', secondsPerQuestion: 30 });
  } else if (hasKanji) {
    steps.push({ type: 'quiz', directions: ['jp_id', 'kanji_reading'], answerMode: 'choice', secondsPerQuestion: 20 });
  }
  return steps;
}

/** Perkiraan durasi pengerjaan (menit, dibulatkan ke atas). */
export function estimateMinutes(steps: readonly StepConfig[], items: readonly { payload: ItemPayload }[]): number {
  const chars = items.reduce((sum, i) => sum + ('word' in i.payload && typeof (i.payload as KotobaPayload).word === 'string'
    ? Math.max(1, writeCharsOfWord((i.payload as KotobaPayload).word).length) : 1), 0);
  let sec = 0;
  for (const st of steps) {
    if (st.type === 'study') sec += items.length * 8;
    else if (st.type === 'write') sec += chars * st.repetitions * 7;
    else sec += items.length * (st.secondsPerQuestion > 0 ? Math.min(st.secondsPerQuestion, 12) : 12);
  }
  return Math.max(1, Math.ceil(sec / 60));
}

/** Ringkasan langkah untuk daftar tugas: "Hafalan · Menulis 7x · Kuis arti". */
export function describeStep(st: StepConfig): string {
  if (st.type === 'study') return 'Hafalan';
  if (st.type === 'write') return `Menulis ${st.repetitions}x`;
  return `Kuis ${st.directions.map(d => DIRECTION_LABEL[d]).join(' & ')}`;
}

export function describeAssignment(kind: AssignmentKind, settings: AssignmentSettings): string {
  if (settings.kind === 'checklist') return settings.activities.map(describeActivity).join(' · ');
  if (settings.kind !== 'custom') return ASSIGNMENT_KIND_LABEL[kind];
  return settings.steps.map(describeStep).join(' · ');
}

// ----------------------------------------------------------------------------- Tugas checklist

export const ACTIVITY_LABEL: Record<ChecklistActivity['type'], string> = {
  flashcard: 'Flashcard',
  writing: 'Menulis',
  kanji_speed: 'Kanji Speed Rush',
  kotoba_guess: 'Tebak Kotoba',
  quiz: 'Kuis',
};

export const ACTIVITY_HINT: Record<ChecklistActivity['type'], string> = {
  flashcard: 'Buka kartu deck tugas sampai habis',
  writing: 'Tulis semua kata di papan tulis Library',
  kanji_speed: 'Arcade: tulis kanji dari deck secepatnya (60 detik)',
  kotoba_guess: 'Arcade: tebak arti kosakata dari deck',
  quiz: 'Kuis dinilai otomatis, nilainya terlihat guru',
};

export const CHECKLIST_LIMITS = { maxActivities: 6, maxTimes: 10 } as const;

function parseProgress(v: unknown): ActivityProgress[] {
  return rows(v).map(r => ({
    activity: Math.trunc(Number(r.activity) || 0),
    count: int(r.count),
    bestScore: r.best_score == null ? null : Number(r.best_score),
  }));
}

/** Cermin classroom_normalize_checklist (tanpa melempar; masalah dilaporkan checklistProblem). */
export function normalizeChecklist(raw: Partial<Record<string, unknown>> | null | undefined): ChecklistSettings {
  const s = raw ?? {};
  const toInt = (v: unknown, def: number) => {
    const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
    return Number.isFinite(n) ? Math.round(n) : def;
  };
  const list = Array.isArray(s.activities) ? (s.activities as Record<string, unknown>[]) : [];
  const activities: ChecklistActivity[] = [];
  for (const a of list.slice(0, CHECKLIST_LIMITS.maxActivities)) {
    if (!a || typeof a !== 'object') continue;
    if (a.type === 'flashcard' || a.type === 'writing' || a.type === 'kanji_speed' || a.type === 'kotoba_guess') {
      activities.push({ type: a.type, times: Math.min(Math.max(toInt(a.times, 1), 1), CHECKLIST_LIMITS.maxTimes) });
    } else if (a.type === 'quiz') {
      const dirsIn = Array.isArray(a.directions) ? a.directions : [];
      const dirs = QUIZ_DIRECTIONS.filter(d => dirsIn.includes(d)).sort();
      activities.push({
        type: 'quiz',
        directions: dirs.length ? dirs : ['jp_id'],
        answerMode: a.answerMode === 'typed' ? 'typed' : 'choice',
        secondsPerQuestion: Math.min(Math.max(toInt(a.secondsPerQuestion, CLASSROOM_LIMITS.defaultSecondsPerQuestion), 0),
                                     CLASSROOM_LIMITS.maxSecondsPerQuestion),
      });
    }
  }
  return {
    kind: 'checklist',
    content: s.content === 'kanji' ? 'kanji' : 'kotoba',
    activities,
    showResultToStudent: s.showResultToStudent === 'score' ? 'score' : 'score_and_answers',
  };
}

export function checklistProblem(settings: ChecklistSettings): string | null {
  if (settings.activities.length < 1 || settings.activities.length > CHECKLIST_LIMITS.maxActivities) {
    return `Pilih 1 sampai ${CHECKLIST_LIMITS.maxActivities} aktivitas.`;
  }
  if (settings.activities.filter(a => a.type === 'quiz').length > 1) return 'Maksimal satu kuis per tugas.';
  return null;
}

/** Target selesai sebuah aktivitas (jumlah sesi). Kuis: sekali dikumpulkan. */
export function activityTarget(a: ChecklistActivity): number {
  return a.type === 'quiz' ? 1 : a.times;
}

export function describeActivity(a: ChecklistActivity): string {
  if (a.type === 'quiz') return `Kuis ${a.directions.map(d => DIRECTION_LABEL[d]).join(' & ')}`;
  if (a.type === 'writing') return `Menulis ${a.times}x`;
  return a.times > 1 ? `${ACTIVITY_LABEL[a.type]} ${a.times}x` : ACTIVITY_LABEL[a.type];
}

export function progressFor(progress: readonly ActivityProgress[] | undefined, index: number): ActivityProgress {
  return progress?.find(p => p.activity === index) ?? { activity: index, count: 0, bestScore: null };
}

/** Cermin classroom_student_done untuk checklist. */
export function checklistDone(settings: ChecklistSettings, progress: readonly ActivityProgress[] | undefined): boolean {
  return settings.activities.every((a, i) => progressFor(progress, i).count >= activityTarget(a));
}

/** Tebak Kotoba butuh minimal sekian kata (pilihan jawaban diambil dari deck). */
export const KOTOBA_GUESS_MIN_ITEMS = 4;

/** Aktivitas yang cocok untuk isi tugas (Kanji Speed Rush butuh kanji; Tebak Kotoba butuh ≥4 kosakata). */
export function activityAvailable(type: ChecklistActivity['type'], content: ContentType, hasKanji: boolean, itemCount = Infinity): boolean {
  if (type === 'kanji_speed') return hasKanji;
  if (type === 'kotoba_guess') return content === 'kotoba' && itemCount >= KOTOBA_GUESS_MIN_ITEMS;
  return true;
}

/** Saran aktivitas: Flashcard 1x, Menulis N kali (±70 tulisan per tugas), lalu arcade yang cocok. */
export function suggestActivities({ content, itemCount, hasKanji }: SuggestionInput): ChecklistActivity[] {
  const out: ChecklistActivity[] = [
    { type: 'flashcard', times: 1 },
    { type: 'writing', times: suggestedRepetitions(itemCount) },
  ];
  if (activityAvailable('kotoba_guess', content, hasKanji, itemCount)) out.push({ type: 'kotoba_guess', times: 1 });
  if (hasKanji) out.push({ type: 'kanji_speed', times: 1 });
  return out;
}

/** Status tugas checklist untuk siswa (kuis hanya salah satu aktivitas, jadi kesempatan habis bukan status). */
export function checklistStudentStatus(
  a: { status: AssignmentSummary['status']; opensAt: string; dueAt: string | null; submitted?: boolean; progress?: ActivityProgress[] },
  now: Date = new Date(),
): AssignmentStatusForStudent {
  if (a.submitted) return 'submitted';
  if (a.status === 'closed') return 'closed';
  if (new Date(a.opensAt).getTime() > now.getTime()) return 'upcoming';
  if (a.dueAt && new Date(a.dueAt).getTime() < now.getTime()) return 'late_open';
  return (a.progress ?? []).some(p => p.count > 0) ? 'in_progress' : 'open';
}

export interface ChecklistReportSummary {
  done: number;
  total: number;
  graded: number;
  /** Rata-rata nilai guru (yang sudah dinilai). */
  gradeAverage: number | null;
  /** Rata-rata nilai kuis (siswa yang sudah mengerjakan kuis). */
  quizAverage: number | null;
  /** Per aktivitas: jumlah siswa yang mencapai target. */
  perActivity: { index: number; activity: ChecklistActivity; reached: number }[];
}

export function summarizeChecklistReport(r: AssignmentReport): ChecklistReportSummary | null {
  const st = r.assignment.settings;
  if (st.kind !== 'checklist') return null;
  const graded = r.students.filter(s => s.grade != null);
  const quizIdx = st.activities.findIndex(a => a.type === 'quiz');
  const quizScores = quizIdx < 0 ? [] : r.students.map(s => progressFor(s.progress, quizIdx).bestScore).filter((x): x is number => x != null);
  const avg = (xs: number[]) => (xs.length ? roundHalfAway(xs.reduce((a, b) => a + b, 0) / xs.length, 1) : null);
  return {
    done: r.students.filter(s => s.done).length,
    total: r.students.length,
    graded: graded.length,
    gradeAverage: avg(graded.map(s => s.grade as number)),
    quizAverage: avg(quizScores),
    perActivity: st.activities.map((activity, index) => ({
      index, activity,
      reached: r.students.filter(s => progressFor(s.progress, index).count >= activityTarget(activity)).length,
    })),
  };
}

/** Input nilai guru: kosong -> null; selain itu 0..100 dengan maksimal 2 desimal. 'invalid' bila tidak valid. */
export function parseGradeInput(text: string): number | null | 'invalid' {
  const t = text.trim().replace(',', '.');
  if (t === '') return null;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return 'invalid';
  const n = Number(t);
  return n >= 0 && n <= 100 ? n : 'invalid';
}

/** Nilai guru untuk ditampilkan: 88.5 -> "88,5", 90 -> "90". */
export function formatGrade(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10).replace('.', ',');
}
