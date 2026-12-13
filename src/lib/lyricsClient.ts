// ==============================================================================
// Client untuk /api/lyrics (LRCLIB) dan /api/translate, dengan cache terjemahan di localStorage
// supaya lagu yang diputar ulang tidak perlu diterjemahkan lagi.
// ==============================================================================

import type { LyricsCandidate, LyricsResult } from '../../api/lyrics';
import { authHeaders } from './billing';

export type { LyricsCandidate, LyricsResult };

const LYRICS_ERRORS: Record<string, string> = {
  not_found: 'Lirik lagu ini belum ada di LRCLIB. Coba cari dengan judul dan nama artis.',
  bad_request: 'Isi judul lagu dulu.',
  upstream_error: 'Layanan lirik sedang tidak bisa dihubungi. Coba lagi nanti.',
  login_required: 'Sesi login habis. Silakan masuk lagi.',
  tier_required: 'Imersi YouTube tersedia di paket Full atau Lifetime.',
  entitlement_unavailable: 'Status paket belum bisa dicek. Coba lagi sebentar lagi.',
};

export class LyricsFetchError extends Error {
  constructor(message: string, public query = '') {
    super(message);
  }
}

export async function fetchLyrics(params: { v?: string; q?: string; id?: number }, signal?: AbortSignal): Promise<LyricsResult> {
  const sp = new URLSearchParams();
  if (params.id) sp.set('id', String(params.id));
  if (params.q) sp.set('q', params.q);
  if (params.v) sp.set('v', params.v);
  const res = await fetch(`/api/lyrics?${sp}`, { signal, headers: await authHeaders() });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new LyricsFetchError(LYRICS_ERRORS[body?.error] ?? 'Lirik gagal diambil.', body?.query ?? '');
  return body as LyricsResult;
}

// ---- terjemahan -------------------------------------------------------------------------------------

const TR_KEY = 'sevnquest.immersion.translations.v1';
const TR_MAX = 3000;

function loadCache(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(TR_KEY) || '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

function saveCache(cache: Record<string, string>) {
  const keys = Object.keys(cache);
  // simpan yang terbaru saja bila terlalu banyak (urutan sisip = urutan waktu)
  const trimmed = keys.length > TR_MAX ? Object.fromEntries(keys.slice(-TR_MAX).map(k => [k, cache[k]])) : cache;
  try {
    localStorage.setItem(TR_KEY, JSON.stringify(trimmed));
  } catch { /* penyimpanan penuh/diblokir: terjemahan berlaku selama sesi */ }
}

/** Terjemahan dari cache saja (tanpa jaringan). */
export function cachedTranslations(lines: string[]): (string | null)[] {
  const cache = loadCache();
  return lines.map(l => cache[l] ?? null);
}

/** Terjemahkan baris yang belum ada di cache. Hasil sejajar dengan `lines`. */
export async function translateLyrics(lines: string[], signal?: AbortSignal): Promise<(string | null)[]> {
  const cache = loadCache();
  const missing = [...new Set(lines.filter(l => l.trim() && cache[l] === undefined))];
  for (let i = 0; i < missing.length; i += 150) {
    const chunk = missing.slice(i, i + 150);
    const res = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify({ lines: chunk, target: 'id' }),
      signal,
    });
    if (!res.ok) throw new Error(res.status === 429 ? 'Terlalu banyak permintaan terjemahan. Tunggu sebentar.' : 'Terjemahan otomatis gagal.');
    const body = (await res.json()) as { translations?: (string | null)[] };
    chunk.forEach((l, k) => {
      const t = body.translations?.[k];
      if (t) cache[l] = t;
    });
  }
  if (missing.length) saveCache(cache);
  return lines.map(l => cache[l] ?? null);
}

// ---- geser waktu per video ----------------------------------------------------------------------------

const OFFSET_KEY = 'sevnquest.immersion.offset.v1';

export function loadOffset(videoId: string): number {
  try {
    const map = JSON.parse(localStorage.getItem(OFFSET_KEY) || '{}') as Record<string, number>;
    return Number.isFinite(map[videoId]) ? map[videoId] : 0;
  } catch {
    return 0;
  }
}

export function saveOffset(videoId: string, ms: number) {
  try {
    const map = JSON.parse(localStorage.getItem(OFFSET_KEY) || '{}') as Record<string, number>;
    if (ms === 0) delete map[videoId];
    else map[videoId] = ms;
    localStorage.setItem(OFFSET_KEY, JSON.stringify(map));
  } catch { /* diblokir: berlaku selama sesi */ }
}
