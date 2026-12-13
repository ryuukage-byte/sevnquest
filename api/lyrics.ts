// ==============================================================================
// GET /api/lyrics : lirik berwaktu dari LRCLIB (lrclib.net), untuk lagu yang tidak punya subtitle YouTube.
//
//   ?v=<videoId>  -> judul video diambil dari oEmbed YouTube, lalu dicari di LRCLIB
//   ?q=<teks>     -> cari langsung dengan teks bebas ("judul artis")
//   ?id=<angka>   -> ambil satu lagu LRCLIB tertentu (pilihan dari daftar kandidat)
//
// LRCLIB gratis dan tanpa API key. Waktu lirik mengikuti versi audio lagunya, bukan videonya:
// MV dengan intro panjang perlu digeser (offset) di pemutar.
// ==============================================================================

import type { IncomingMessage, ServerResponse } from 'http';
import { checkAccess, type GateEnv } from './_entitlement';

export interface LyricsLine {
  startMs: number;
  endMs: number;
  text: string;
}

export interface LyricsCandidate {
  id: number;
  track: string;
  artist: string;
  durationSec: number;
}

export interface LyricsResult {
  source: 'lrclib';
  id: number;
  track: string;
  artist: string;
  durationSec: number;
  /** Teks yang dipakai untuk mencari (biar pengguna bisa memperbaikinya). */
  query: string;
  lines: LyricsLine[];
  /** Lagu lain yang juga cocok, untuk dipilih bila tebakan pertama salah. */
  candidates: LyricsCandidate[];
}

export type LyricsErrorCode = 'bad_request' | 'not_found' | 'upstream_error';

export class LyricsError extends Error {
  constructor(public code: LyricsErrorCode, public query = '', detail = '') {
    super(detail ? `${code}: ${detail}` : code);
  }
}

const ID_RE = /^[A-Za-z0-9_-]{11}$/;
const TIMEOUT_MS = 8000;
const LRCLIB = 'https://lrclib.net/api';
const HEADERS = { 'User-Agent': 'lyrics-study-client/1.0', Accept: 'application/json' };
const LAST_LINE_MS = 4000;
const MAX_QUERY = 120;

interface LrclibTrack {
  id: number;
  trackName?: string;
  artistName?: string;
  duration?: number;
  instrumental?: boolean;
  syncedLyrics?: string | null;
}

async function getJson<T>(url: string): Promise<{ status: number; body: T | null }> {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 404) return { status: 404, body: null };
  if (!res.ok) throw new LyricsError('upstream_error', '', `HTTP ${res.status}`);
  return { status: res.status, body: (await res.json()) as T };
}

// ---- LRC ------------------------------------------------------------------------------------------

const TAG_RE = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

/**
 * Teks LRC -> baris berwaktu. Satu baris boleh punya beberapa tag waktu (reff yang diulang).
 * Baris kosong tidak ikut ditampilkan, tapi waktunya menutup baris sebelumnya (jeda instrumental).
 */
export function parseLrc(lrc: string): LyricsLine[] {
  const stamps: { ms: number; text: string }[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const times: number[] = [];
    let last = 0;
    TAG_RE.lastIndex = 0;
    for (let m = TAG_RE.exec(raw); m; m = TAG_RE.exec(raw)) {
      if (m.index !== last) break; // tag waktu hanya di awal baris
      const frac = m[3] ? Number(m[3].padEnd(3, '0')) : 0;
      times.push(Number(m[1]) * 60_000 + Number(m[2]) * 1000 + frac);
      last = TAG_RE.lastIndex;
    }
    if (times.length === 0) continue; // [ar:...], [ti:...] dan baris lain tanpa waktu
    const text = raw.slice(last).replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '').trim(); // buang waktu per kata versi "enhanced"
    for (const ms of times) stamps.push({ ms, text });
  }
  stamps.sort((a, b) => a.ms - b.ms);

  const lines: LyricsLine[] = [];
  stamps.forEach((s, i) => {
    if (!s.text) return;
    const next = stamps[i + 1];
    lines.push({ startMs: s.ms, endMs: next ? Math.max(s.ms + 1, next.ms) : s.ms + LAST_LINE_MS, text: s.text });
  });
  return lines;
}

// ---- judul video -> teks pencarian ------------------------------------------------------------------

const NOISE = [
  /official\s*(music\s*)?(video|audio|mv|lyric(s)?\s*video)?/gi,
  /\b(music\s*video|lyric(s)?\s*video|lyrics|full\s*ver(sion)?\.?|short\s*ver(sion)?\.?|mv|pv|hd|4k|live)\b/gi,
  /\bfeat\.?\s.*$/gi,
  /\b(ft)\.\s.*$/gi,
];

/** Membersihkan judul YouTube supaya cocok dengan nama lagu di LRCLIB. */
export function cleanTitle(title: string, channel = ''): string {
  let t = title
    .replace(/【[^】]*】|\[[^\]]*\]|\([^)]*\)|（[^）]*）/g, ' ') // 【MV】 [Official] (Lyrics)
    .replace(/[「『]([^」』]+)[」』]/g, ' $1 '); // Artist「曲名」 -> Artist 曲名
  for (const re of NOISE) t = t.replace(re, ' ');
  t = t.replace(/[／/|｜\-–—~〜:：]+/g, ' ').replace(/\s+/g, ' ').trim();
  // judul tanpa nama artis: tambahkan nama channel (tanpa " - Topic" / "Official")
  const ch = channel.replace(/\s*-\s*Topic$/i, '').replace(/official|channel|公式/gi, ' ');
  const have = t.toLowerCase();
  const extra = ch.split(/\s+/).filter(w => w && !have.includes(w.toLowerCase()));
  // channel yang sama sekali tidak disebut di judul = nama artis; yang sudah disebut sebagian tidak diulang
  if (extra.length && extra.length === ch.split(/\s+/).filter(Boolean).length) t = `${t} ${extra.join(' ')}`;
  return t.slice(0, MAX_QUERY).trim();
}

async function titleOf(videoId: string): Promise<string> {
  const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 401 || res.status === 403 || res.status === 404) throw new LyricsError('not_found', '', 'video tidak bisa dibaca');
  if (!res.ok) throw new LyricsError('upstream_error', '', `oembed HTTP ${res.status}`);
  const body = (await res.json()) as { title?: string; author_name?: string };
  return cleanTitle(body.title ?? '', body.author_name ?? '');
}

// ---- pencarian ---------------------------------------------------------------------------------------

const KANA_RE = /[ぁ-ゟァ-ヺ]/;

const NOT_ORIGINAL_RE = /\b(inst|instrumental|off\s*vocal|karaoke|remix|cover|ver\.?)\b|カラオケ|オフボーカル/i;

/**
 * Urutan: punya lirik berwaktu, berbahasa Jepang (ada kana), judulnya ada di teks pencarian,
 * dan bukan versi instrumental / karaoke / remix / cover.
 */
export function score(t: { trackName?: string; syncedLyrics?: string | null }, query = ''): number {
  if (!t.syncedLyrics) return 0;
  let s = KANA_RE.test(t.syncedLyrics) ? 4 : 1;
  const name = (t.trackName ?? '').toLowerCase();
  if (name && query.toLowerCase().includes(name)) s += 2;
  if (NOT_ORIGINAL_RE.test(name)) s -= 3;
  return s;
}

function toResult(t: LrclibTrack, query: string, candidates: LyricsCandidate[]): LyricsResult {
  const lines = parseLrc(t.syncedLyrics ?? '');
  if (lines.length === 0) throw new LyricsError('not_found', query, 'tanpa lirik berwaktu');
  return {
    source: 'lrclib',
    id: t.id,
    track: t.trackName ?? '',
    artist: t.artistName ?? '',
    durationSec: Math.round(t.duration ?? 0),
    query,
    lines,
    candidates: candidates.filter(c => c.id !== t.id),
  };
}

export async function searchLyrics(query: string): Promise<LyricsResult> {
  const q = query.trim().slice(0, MAX_QUERY);
  if (!q) throw new LyricsError('bad_request');
  const { body } = await getJson<LrclibTrack[]>(`${LRCLIB}/search?q=${encodeURIComponent(q)}`);
  const usable = (body ?? []).filter(t => !t.instrumental && t.syncedLyrics);
  if (usable.length === 0) throw new LyricsError('not_found', q);
  const ranked = [...usable].sort((a, b) => score(b, q) - score(a, q));
  const candidates = ranked.slice(0, 8).map(t => ({
    id: t.id,
    track: t.trackName ?? '',
    artist: t.artistName ?? '',
    durationSec: Math.round(t.duration ?? 0),
  }));
  return toResult(ranked[0], q, candidates);
}

export async function lyricsById(id: number, query = ''): Promise<LyricsResult> {
  if (!Number.isInteger(id) || id <= 0) throw new LyricsError('bad_request');
  const { body } = await getJson<LrclibTrack>(`${LRCLIB}/get/${id}`);
  if (!body) throw new LyricsError('not_found', query);
  return toResult(body, query, []);
}

/** Satu pintu untuk semua bentuk permintaan (dipakai fungsi Vercel, Cloudflare, dan dev server). */
export async function getLyrics(params: URLSearchParams): Promise<LyricsResult> {
  const id = params.get('id');
  if (id) return lyricsById(Number(id), params.get('q') ?? '');
  const q = params.get('q');
  if (q) return searchLyrics(q);
  const v = params.get('v') ?? '';
  if (!ID_RE.test(v)) throw new LyricsError('bad_request');
  const query = await titleOf(v);
  if (!query) throw new LyricsError('not_found');
  return searchLyrics(query);
}

export function lyricsErrorStatus(err: LyricsError): number {
  return err.code === 'bad_request' ? 400 : err.code === 'not_found' ? 404 : 502;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const send = (status: number, body: unknown) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(body));
  };
  if (req.method !== 'GET') return send(405, { error: 'method_not_allowed' });
  // bagian dari Imersi YouTube: paket yang sama dengan /api/captions (PRD 6.4)
  const gate = await checkAccess(req.headers.authorization, 'immersion', process.env as GateEnv);
  if (!gate.ok) return send(gate.status, { error: gate.error });
  try {
    send(200, await getLyrics(new URL(req.url ?? '', 'http://x').searchParams));
  } catch (err) {
    if (err instanceof LyricsError) return send(lyricsErrorStatus(err), { error: err.code, query: err.query });
    send(500, { error: 'internal' });
  }
}
