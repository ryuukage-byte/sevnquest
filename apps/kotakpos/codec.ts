/**
 * Kotak Pos standalone: surat disimpan di dalam tautan (fragment #), tanpa server & tanpa akun.
 * Isi surat dikompres (deflate-raw) lalu base64url, jadi tidak pernah dikirim ke server mana pun.
 */
export type PaperId = 'classic' | 'sakura' | 'night' | 'take';

export interface Letter {
  to: string;
  from: string;
  date: string;
  body: string;
  paper: PaperId;
  vertical: boolean;
}

export const BODY_MAX = 20000;
const VERSION = 1;

export const PAPERS: { id: PaperId; label: string; paper: string; ink: string; muted: string; accent: string }[] = [
  { id: 'classic', label: 'Klasik', paper: '#f3ead6', ink: '#3b2f22', muted: '#7a6a55', accent: '#a23b2a' },
  { id: 'sakura', label: 'Sakura', paper: '#f9e8ec', ink: '#4f2232', muted: '#8f5a6a', accent: '#c4506f' },
  { id: 'night', label: 'Malam', paper: '#1f2742', ink: '#e7eaf6', muted: '#9aa3c4', accent: '#e3b866' },
  { id: 'take', label: 'Take', paper: '#ecf4e6', ink: '#24391b', muted: '#5d7a4c', accent: '#4f7a3a' },
];

export function paperStyle(id: string) {
  return PAPERS.find((p) => p.id === id) ?? PAPERS[0];
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

export async function encodeLetter(letter: Letter): Promise<string> {
  const json = JSON.stringify([VERSION, letter.to, letter.from, letter.date, letter.body, letter.paper, letter.vertical ? 1 : 0]);
  return toBase64Url(await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw')));
}

/** Mengembalikan null bila data rusak / bukan surat Kotak Pos. */
export async function decodeLetter(data: string): Promise<Letter | null> {
  try {
    const raw = await pipe(fromBase64Url(data), new DecompressionStream('deflate-raw'));
    const a = JSON.parse(new TextDecoder().decode(raw));
    if (!Array.isArray(a) || a[0] !== VERSION) return null;
    const [, to, from, date, body, paper, vertical] = a;
    if ([to, from, date, body, paper].some((v) => typeof v !== 'string')) return null;
    return {
      to, from, date, body: body.slice(0, BODY_MAX),
      paper: paperStyle(paper).id, vertical: vertical === 1,
    };
  } catch {
    return null;
  }
}

export function letterUrl(base: string, data: string): string {
  return `${base.split('#')[0]}#s=${data}`;
}

export function readHash(hash: string): string | null {
  const m = /^#s=([A-Za-z0-9_-]+)$/.exec(hash);
  return m ? m[1] : null;
}
