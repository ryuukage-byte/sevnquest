// Akses server Cerdas Cermat Kotoba (RPC di supabase/migrations/20261229_kotoba_quiz.sql).
// Server menentukan waktu, urutan, dan poin; klien hanya mengirim jawaban.
import { supabase } from './supabase';
import { normalizeAnswer, type QuizLevel, type QuizQuestion } from '../engine/kotobaQuiz/questions';

export interface QuizPlayer {
  name: string;
  score: number;
  me: boolean;
  host: boolean;
  online: boolean;
  left: boolean;
  /** Poin di soal berjalan; null = belum benar. */
  points: number | null;
  prev_points: number | null;
  prev_ms: number | null;
}

export interface QuizState {
  id: string;
  code: string;
  status: 'waiting' | 'active' | 'finished';
  level: QuizLevel;
  total: number;
  open: boolean;
  rev: number;
  q_no: number;
  /** Milidetik sampai soal dibuka/ditutup, dihitung saat server menjawab. */
  starts_in: number | null;
  ends_in: number | null;
  item: string | null;
  prev_item: string | null;
  players: QuizPlayer[];
}

export interface QuizLobby {
  mine: string | null;
  rooms: { code: string; level: QuizLevel; total: number; host: string; players: number }[];
}

const ERROR_TEXT: Record<string, string> = {
  not_authenticated: 'Masuk dulu untuk bermain bersama pemain lain.',
  not_found: 'Kamu sudah tidak ada di ruang ini.',
  code_not_found: 'Kode ruang tidak ditemukan. Periksa lagi hurufnya.',
  room_full: 'Ruang ini sudah penuh (8 pemain).',
  already_started: 'Permainan di ruang ini sudah dimulai.',
  host_only: 'Hanya pembuat ruang yang bisa memulai.',
  need_players: 'Butuh minimal 2 pemain yang sedang online.',
  bad_questions: 'Soal gagal disiapkan. Coba lagi.',
  network: 'Koneksi bermasalah. Coba lagi sebentar.',
};

export class QuizError extends Error {
  constructor(public code: string) {
    super(ERROR_TEXT[code] || 'Terjadi kesalahan. Coba lagi.');
  }
}

export function toQuizError(err: { message?: string } | null | undefined): QuizError {
  const m = /quiz:([a-z_]+)/.exec(err?.message || '');
  if (m) return new QuizError(m[1]);
  return new QuizError(/failed to fetch|network|timeout|load failed/i.test(err?.message || '') ? 'network' : 'unknown');
}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  let res;
  try {
    res = await supabase.rpc(fn, args);
  } catch (e) {
    throw toQuizError(e as Error);
  }
  if (res.error) throw toQuizError(res.error);
  return res.data as T;
}

export const fetchQuizLobby = () => rpc<QuizLobby>('quiz_lobby');
export const createQuiz = (name: string, level: QuizLevel, open: boolean, questions: QuizQuestion[]) =>
  rpc<QuizState>('quiz_create', { p_name: name, p_level: level, p_open: open, p_questions: questions });
export const joinQuiz = (code: string, name: string) => rpc<QuizState>('quiz_join', { p_code: code, p_name: name });
export const getQuiz = (id: string) => rpc<QuizState>('quiz_state', { p_room: id });
export const startQuiz = (id: string) => rpc<QuizState>('quiz_start', { p_room: id });
export const answerQuiz = (id: string, q: number, text: string) =>
  rpc<{ correct: boolean; state: QuizState }>('quiz_answer', { p_room: id, p_q: q, p_text: normalizeAnswer(text) });
export const rematchQuiz = (id: string, questions: QuizQuestion[]) => rpc<QuizState>('quiz_rematch', { p_room: id, p_questions: questions });
export const leaveQuiz = (id: string) => rpc<null>('quiz_leave', { p_room: id });

/** Pemberitahuan perubahan lewat Realtime. Bisa tidak tersedia; pemanggil tetap polling. */
export function subscribeQuiz(id: string, onChange: () => void): () => void {
  try {
    const channel = supabase
      .channel(`quiz:${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'quiz_rooms', filter: `id=eq.${id}` }, () => onChange())
      .subscribe();
    return () => { try { void supabase.removeChannel(channel); } catch { /* abaikan */ } };
  } catch {
    return () => {};
  }
}
