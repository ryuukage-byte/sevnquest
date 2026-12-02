// Penyimpanan lokal pengerjaan tugas kelas:
//  - progres: jawaban yang sudah diisi, agar pengerjaan bisa dilanjutkan setelah aplikasi ditutup;
//  - antrean kirim (outbox): jawaban yang gagal dikirim karena offline, dikirim ulang nanti.
// Semua akses storage dibungkus try/catch; tanpa storage fitur tetap jalan (hanya tidak bisa melanjutkan).
import type { SubmittedAnswer } from './classroomCore';

export interface AttemptProgress {
  submissionId: string;
  answers: SubmittedAnswer[];
  /** Indeks langkah tugas kustom yang sedang dikerjakan (tugas lama: selalu 0). */
  stepIndex?: number;
  /** Indeks soal / huruf di dalam langkah yang sedang dikerjakan. */
  index: number;
  /** Waktu soal saat ini mulai (ms epoch), untuk timer per soal yang tahan muat ulang. */
  questionStartedAt: number;
  focusLost: number;
  /** Hasil per langkah tugas menulis (sebelum digabung per item). */
  writeSteps?: { step?: number; position: number; mistakes: number; completed: boolean; ms?: number }[];
}

export interface OutboxEntry {
  submissionId: string;
  assignmentId: string;
  title: string;
  itemCount: number;
  /** Level kelas, untuk menghitung hadiah saat dikirim ulang. */
  level?: string | null;
  answers: SubmittedAnswer[];
  focusLost: number;
  savedAt: string;
}

const PROGRESS_PREFIX = 'sevnquest_classroom_attempt_';
const OUTBOX_KEY = 'sevnquest_classroom_outbox';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultStore(): KeyValueStore | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function read<T>(store: KeyValueStore | null, key: string): T | null {
  if (!store) return null;
  try {
    const raw = store.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(store: KeyValueStore | null, key: string, value: unknown): void {
  if (!store) return;
  try {
    if (value === null) store.removeItem(key);
    else store.setItem(key, JSON.stringify(value));
  } catch {
    /* penuh / diblokir */
  }
}

export function loadProgress(submissionId: string, store = defaultStore()): AttemptProgress | null {
  const p = read<AttemptProgress>(store, PROGRESS_PREFIX + submissionId);
  return p && p.submissionId === submissionId && Array.isArray(p.answers) ? p : null;
}

export function saveProgress(p: AttemptProgress, store = defaultStore()): void {
  write(store, PROGRESS_PREFIX + p.submissionId, p);
}

export function clearProgress(submissionId: string, store = defaultStore()): void {
  write(store, PROGRESS_PREFIX + submissionId, null);
}

export function loadOutbox(store = defaultStore()): OutboxEntry[] {
  const list = read<OutboxEntry[]>(store, OUTBOX_KEY);
  return Array.isArray(list) ? list.filter(e => e && typeof e.submissionId === 'string') : [];
}

/** Tambah/ganti entri (satu per submission). */
export function enqueueOutbox(entry: OutboxEntry, store = defaultStore()): void {
  const list = loadOutbox(store).filter(e => e.submissionId !== entry.submissionId);
  list.push(entry);
  write(store, OUTBOX_KEY, list.slice(-20));
}

export function removeFromOutbox(submissionId: string, store = defaultStore()): void {
  const list = loadOutbox(store).filter(e => e.submissionId !== submissionId);
  write(store, OUTBOX_KEY, list.length ? list : null);
}
