// Akses backend Scrabble Kana (RPC di supabase/migrations/20261208_scrabble.sql).
// Server memegang kantong dan rak; klien hanya mengirim posisi ubin dan menerima keadaan publik + rak sendiri.
import { supabase } from './supabase';
import type { Placement } from '../engine/scrabble/rules';

export interface ScrabbleGame {
  id: string;
  join_code: string;
  p1: string;
  p2: string | null;
  p1_name: string;
  p2_name: string | null;
  status: 'waiting' | 'active' | 'finished';
  /** 225 karakter, '.' = kosong. */
  board: string;
  score1: number;
  score2: number;
  turn: 1 | 2;
  move_no: number;
  passes: number;
  bag_count: number;
  rack1_count: number;
  rack2_count: number;
  last_move: { player: number; kind: string; score: number; words?: { text: string; score: number }[]; count?: number } | null;
  winner: 0 | 1 | 2 | null;
  end_reason: 'out' | 'passes' | 'resign' | null;
  created_at: string;
  updated_at: string;
}

/** Keadaan permainan untuk pemanggil: baris publik + kursi (1/2) + rak sendiri. */
export interface ScrabbleView extends ScrabbleGame {
  seat: 1 | 2;
  my_rack: string;
}

export interface ScrabbleMove {
  move_no: number;
  player: 1 | 2;
  kind: 'play' | 'pass' | 'exchange' | 'resign';
  words: { text: string; score: number }[] | null;
  score: number;
  created_at: string;
}

const ERROR_TEXT: Record<string, string> = {
  not_authenticated: 'Masuk dulu untuk bermain bersama pemain lain.',
  not_found: 'Permainan tidak ditemukan.',
  code_not_found: 'Kode undangan tidak ditemukan. Periksa lagi hurufnya.',
  game_full: 'Permainan ini sudah punya dua pemain.',
  too_many_games: 'Kamu sudah punya 10 permainan berjalan. Selesaikan atau batalkan salah satunya.',
  not_active: 'Permainan belum dimulai atau sudah selesai.',
  not_your_turn: 'Belum giliranmu.',
  tiles_not_in_rack: 'Ubin itu tidak ada di rakmu.',
  bag_too_small: 'Kantong ubin kurang dari 7, jadi tidak bisa menukar ubin.',
  empty_move: 'Letakkan minimal satu ubin dulu.',
  too_many_tiles: 'Maksimal 7 ubin per langkah.',
  bad_tile: 'Ada ubin yang tidak dikenal.',
  out_of_bounds: 'Ubin keluar dari papan.',
  cell_taken: 'Kotak itu sudah terisi.',
  duplicate_cell: 'Dua ubin menempati kotak yang sama.',
  not_in_line: 'Semua ubin harus dalam satu baris atau satu kolom.',
  has_gap: 'Ada celah di antara ubinmu. Isi kotak kosong itu.',
  first_move_center: 'Kata pertama harus melewati kotak bintang di tengah.',
  not_connected: 'Kata harus menyambung ke ubin yang sudah ada di papan.',
  no_word: 'Susun kata minimal 2 kana.',
  unknown_word: 'Kata tidak ditemukan di kamus.',
};

export class ScrabbleError extends Error {
  code: string;
  badWords: string[];
  constructor(code: string, badWords: string[] = []) {
    super(ERROR_TEXT[code] || 'Terjadi kesalahan. Coba lagi.');
    this.code = code;
    this.badWords = badWords;
  }
}

export function scrabbleErrorText(code: string): string {
  return ERROR_TEXT[code] || 'Terjadi kesalahan. Coba lagi.';
}

/** Ubah error PostgREST ('scrabble:<kode>' + details berisi kata tak dikenal) menjadi ScrabbleError. */
export function toScrabbleError(err: { message?: string; details?: string | null } | null | undefined): ScrabbleError {
  const m = /scrabble:([a-z_]+)/.exec(err?.message || '');
  let bad: string[] = [];
  if (m && m[1] === 'unknown_word' && err?.details) {
    try {
      const parsed = JSON.parse(err.details);
      if (Array.isArray(parsed)) bad = parsed.filter((x) => typeof x === 'string');
    } catch { /* abaikan */ }
  }
  if (m) return new ScrabbleError(m[1], bad);
  if (/failed to fetch|network|timeout/i.test(err?.message || '')) {
    return Object.assign(new ScrabbleError('network'), { message: 'Koneksi bermasalah. Coba lagi sebentar.' });
  }
  return new ScrabbleError('unknown');
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw toScrabbleError(error);
  return data as T;
}

export const createScrabbleGame = (name: string) => rpc<ScrabbleView>('scrabble_create_game', { p_name: name });
export const joinScrabbleGame = (code: string, name: string) => rpc<ScrabbleView>('scrabble_join_game', { p_code: code, p_name: name });
export const getScrabbleGame = (id: string) => rpc<ScrabbleView>('scrabble_get_game', { p_game: id });
export const playScrabbleMove = (id: string, placements: Placement[]) =>
  rpc<ScrabbleView>('scrabble_play', { p_game: id, p_placements: placements });
export const passScrabbleTurn = (id: string) => rpc<ScrabbleView>('scrabble_pass', { p_game: id });
export const exchangeScrabbleTiles = (id: string, chars: string) =>
  rpc<ScrabbleView>('scrabble_exchange', { p_game: id, p_chars: chars });
export const resignScrabbleGame = (id: string) => rpc<ScrabbleView | { deleted: true }>('scrabble_resign', { p_game: id });

/** Cari lawan. Panggil berulang selama mencari; `start` true hanya pada panggilan pertama. */
export const findScrabbleMatch = (name: string, start: boolean) =>
  rpc<ScrabbleView | { searching: true }>('scrabble_find_match', { p_name: name, p_start: start });
/** Berhenti mencari; mengembalikan permainan bila ternyata sudah dipasangkan. */
export const cancelScrabbleMatch = () => rpc<ScrabbleView | { searching: false }>('scrabble_cancel_match', {});

/** Daftar permainanku (RLS: hanya yang aku ikuti), terbaru dulu. */
export async function listMyScrabbleGames(): Promise<ScrabbleGame[]> {
  const { data, error } = await supabase
    .from('scrabble_games')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(30);
  if (error) throw toScrabbleError(error);
  return (data || []) as ScrabbleGame[];
}

export async function listScrabbleMoves(id: string): Promise<ScrabbleMove[]> {
  const { data, error } = await supabase
    .from('scrabble_moves')
    .select('move_no, player, kind, words, score, created_at')
    .eq('game_id', id)
    .order('move_no', { ascending: false })
    .limit(40);
  if (error) throw toScrabbleError(error);
  return (data || []) as ScrabbleMove[];
}

/**
 * Berlangganan perubahan satu permainan lewat Realtime. Mengembalikan fungsi berhenti.
 * Realtime bisa tidak tersedia (mis. lewat proxy); karena itu pemanggil juga polling berkala.
 */
export function subscribeScrabbleGame(id: string, onChange: () => void): () => void {
  try {
    const channel = supabase
      .channel(`scrabble:${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'scrabble_games', filter: `id=eq.${id}` }, () => onChange())
      .subscribe();
    return () => { try { supabase.removeChannel(channel); } catch { /* abaikan */ } };
  } catch {
    return () => {};
  }
}

let wordSetPromise: Promise<Set<string>> | null = null;
/** Kamus untuk pratinjau di klien (server tetap memeriksa ulang). Dimuat sekali, malas. */
export function loadScrabbleWords(): Promise<Set<string>> {
  if (!wordSetPromise) {
    wordSetPromise = import('../data/db/scrabble_words.json').then((m) => new Set<string>((m.default || m) as string[]));
  }
  return wordSetPromise;
}
