// ==============================================================================
// POST /api/translate : terjemahkan baris-baris lirik Jepang ke bahasa Indonesia.
//
// Body: { "lines": ["君の名前を呼ぶ", ...], "target"?: "id" | "en" }
// Hasil: { "translations": ["memanggil namamu", ...] }   (null untuk baris yang gagal)
//
// Memakai endpoint web Google Translate (client=gtx) yang TIDAK resmi dan tanpa API key: bisa dibatasi
// atau berubah kapan saja. Hanya teks lirik yang dikirim. Baris digabung per kelompok supaya hemat
// permintaan; bila jumlah baris hasilnya tidak cocok, kelompok itu diterjemahkan baris per baris.
// ==============================================================================

import type { IncomingMessage, ServerResponse } from 'http';
import { checkAccess, type GateEnv } from './_entitlement';

export const MAX_LINES = 150;
export const MAX_CHARS = 300;
const GROUP_CHARS = 1500;
const TIMEOUT_MS = 10000;
const JAPANESE_RE = /[ぁ-ゟァ-ヺ㐀-䶿一-鿿]/;
const TARGETS = new Set(['id', 'en']);

export class TranslateError extends Error {
  constructor(public code: 'bad_request' | 'blocked' | 'upstream_error', detail = '') {
    super(detail ? `${code}: ${detail}` : code);
  }
}

/** Jawaban gtx: [[["terjemahan","asal",...], ...], null, "ja", ...] -> teks terjemahan utuh. */
export function parseGtx(raw: unknown): string {
  const parts = Array.isArray(raw) && Array.isArray(raw[0]) ? (raw[0] as unknown[]) : [];
  return parts.map(p => (Array.isArray(p) && typeof p[0] === 'string' ? p[0] : '')).join('');
}

async function gtx(text: string, target: string): Promise<string> {
  const res = await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=ja&dt=t&tl=' + target, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', 'User-Agent': 'Mozilla/5.0' },
    body: 'q=' + encodeURIComponent(text),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 429 || res.status === 403) throw new TranslateError('blocked', `HTTP ${res.status}`);
  if (!res.ok) throw new TranslateError('upstream_error', `HTTP ${res.status}`);
  return parseGtx(await res.json());
}

/** Bagi baris menjadi kelompok yang panjang gabungannya di bawah batas. */
export function groupLines(lines: string[], maxChars = GROUP_CHARS): number[][] {
  const groups: number[][] = [];
  let cur: number[] = [];
  let size = 0;
  lines.forEach((l, i) => {
    if (cur.length && size + l.length + 1 > maxChars) {
      groups.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(i);
    size += l.length + 1;
  });
  if (cur.length) groups.push(cur);
  return groups;
}

export async function translateLines(input: unknown, targetInput: unknown = 'id'): Promise<(string | null)[]> {
  if (!Array.isArray(input) || input.length === 0 || input.length > MAX_LINES) throw new TranslateError('bad_request');
  const target = typeof targetInput === 'string' && TARGETS.has(targetInput) ? targetInput : 'id';
  const lines = input.map(l => (typeof l === 'string' ? l.replace(/\s+/g, ' ').trim().slice(0, MAX_CHARS) : ''));
  const out: (string | null)[] = lines.map(() => null);
  // hanya baris berhuruf Jepang yang dikirim: endpoint ini bukan penerjemah umum
  const todo = lines.map((l, i) => i).filter(i => JAPANESE_RE.test(lines[i]));

  for (const group of groupLines(todo.map(i => lines[i]))) {
    const idx = group.map(g => todo[g]);
    const joined = idx.map(i => lines[i]).join('\n');
    const pieces = (await gtx(joined, target)).split('\n').map(s => s.trim());
    if (pieces.length === idx.length) {
      idx.forEach((i, k) => (out[i] = pieces[k] || null));
      continue;
    }
    for (const i of idx) out[i] = (await gtx(lines[i], target)).trim() || null;
  }
  return out;
}

export function translateErrorStatus(err: TranslateError): number {
  return err.code === 'bad_request' ? 400 : 502;
}

const RATE_LIMIT = 20; // permintaan per menit per IP (satu lagu = 1 permintaan)
const hits = new Map<string, number[]>();
export function rateLimited(key: string, now = Date.now()): boolean {
  const recent = (hits.get(key) || []).filter(t => now - t < 60_000);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > RATE_LIMIT;
}

/** Bentuk jawaban yang sama untuk Vercel, Cloudflare, dan dev server. */
export async function handleTranslate(body: unknown): Promise<{ status: number; body: unknown }> {
  const b = (body && typeof body === 'object' ? body : {}) as { lines?: unknown; target?: unknown };
  try {
    return { status: 200, body: { translations: await translateLines(b.lines, b.target) } };
  } catch (err) {
    if (err instanceof TranslateError) return { status: translateErrorStatus(err), body: { error: err.code } };
    return { status: 500, body: { error: 'internal' } };
  }
}

export default async function handler(req: IncomingMessage & { body?: unknown }, res: ServerResponse): Promise<void> {
  const send = (status: number, body: unknown) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(body));
  };
  if (req.method !== 'POST') return send(405, { error: 'method_not_allowed' });
  const fwd = req.headers['x-forwarded-for'];
  const ip = (Array.isArray(fwd) ? fwd[0] : fwd || '').split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';
  if (rateLimited(ip)) return send(429, { error: 'rate_limited' });
  const gate = await checkAccess(req.headers.authorization, 'immersion', process.env as GateEnv);
  if (!gate.ok) return send(gate.status, { error: gate.error });
  let body = req.body;
  if (body === undefined) {
    // dev server (Vite) tidak mengurai body: baca sendiri
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 100_000) return send(413, { error: 'too_large' });
    }
    try {
      body = JSON.parse(raw || 'null');
    } catch {
      body = null;
    }
  }
  const out = await handleTranslate(body);
  send(out.status, out.body);
}
