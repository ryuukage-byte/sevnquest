// Sumber item untuk pembuat tugas: cari & pilih kosakata, kanji, atau kana dari kamus lokal.
import * as wanakana from 'wanakana';
import { KANA_STROKE_DICT } from '../../data/kanaStrokeDict';
import type { AssignmentKind, ContentType, KanjiPayload, KotobaPayload } from '../../lib/classroomCore';
import { normKana, writeCharsOfWord } from '../../lib/classroomCore';
import { KANJI_DATABASE } from '../../data/kanji';
import { getDistractorPool } from './pool';
import { searchJapanese } from '../search/universalSearch';
import { type SnapshotItem, kanaSnapshot } from './snapshot';

export type ItemSourceId = 'kotoba' | 'kanji' | 'hiragana' | 'katakana';

export interface PickItem {
  ref_id: string;
  payload: KotobaPayload | KanjiPayload;
  /** Teks utama (kata / karakter). */
  label: string;
  /** Bacaan + arti. */
  sub: string;
  level: string;
}

export const SOURCE_LABEL: Record<ItemSourceId, string> = {
  kotoba: 'Kosakata',
  kanji: 'Kanji',
  hiragana: 'Hiragana',
  katakana: 'Katakana',
};

/** Perkiraan goresan kanji yang tidak ada di kamus lokal. */
const UNKNOWN_KANJI_STROKES = 8;

/** Jumlah goresan seluruh huruf yang ditulis untuk sebuah kata (dipakai server untuk menilai menulis kata). */
export function wordWriteStrokes(word: string): number {
  let total = 0;
  for (const ch of writeCharsOfWord(word)) {
    const kana = KANA_STROKE_DICT[ch];
    if (kana?.strokes?.length) { total += kana.strokes.length; continue; }
    const k = (KANJI_DATABASE as Record<string, { strokeCount?: number } | undefined>)[ch];
    total += k?.strokeCount && k.strokeCount > 0 ? k.strokeCount : UNKNOWN_KANJI_STROKES;
  }
  return Math.min(300, Math.max(1, total));
}

/** Pastikan payload kosakata membawa writeStrokes (wajib bila ada langkah menulis). */
export function withWriteStrokes<P extends KotobaPayload | KanjiPayload>(payload: P): P {
  if (!('word' in payload) || typeof (payload as KotobaPayload).word !== 'string') return payload;
  const p = payload as KotobaPayload & { writeStrokes?: number };
  return (typeof p.writeStrokes === 'number' ? payload : { ...payload, writeStrokes: wordWriteStrokes(p.word) }) as P;
}

export function sourcesForContent(content: ContentType): ItemSourceId[] {
  return content === 'kotoba' ? ['kotoba'] : ['kanji', 'hiragana', 'katakana'];
}

export function sourcesFor(kind: AssignmentKind): ItemSourceId[] {
  if (kind === 'kotoba_quiz') return ['kotoba'];
  if (kind === 'kanji_quiz') return ['kanji'];
  return ['kanji', 'hiragana', 'katakana'];
}

export const SOURCE_LEVELS: Record<ItemSourceId, string[]> = {
  kotoba: ['N5', 'N4', 'N3', 'N2', 'N1', 'Kaigo', 'SSW'],
  kanji: ['N5', 'N4', 'N3', 'N2', 'N1'],
  hiragana: [],
  katakana: [],
};

// Kana kecil dan kana usang tidak dijadikan item tugas menulis.
const KANA_EXCLUDED = new Set([...'ぁぃぅぇぉっゃゅょゎゐゑゕゖァィゥェォッャュョヮヰヱヵヶヴー・ゝゞヽヾ']);

function toPick(item: SnapshotItem<KotobaPayload | KanjiPayload>): PickItem {
  const p = item.payload;
  if ('word' in p) {
    return { ref_id: item.ref_id, payload: p, label: p.word, sub: `${p.reading !== p.word ? `${p.reading} · ` : ''}${p.meaningId}`, level: p.jlpt ?? '' };
  }
  const readings = [...(p.onyomi ?? []), ...(p.kunyomi ?? [])].slice(0, 3).join('、');
  return { ref_id: item.ref_id, payload: p, label: p.character, sub: `${readings ? `${readings} · ` : ''}${p.meaningId}`, level: p.jlpt ?? '' };
}

let kanaCache: Record<'hiragana' | 'katakana', PickItem[]> | null = null;
function kanaItems(script: 'hiragana' | 'katakana'): PickItem[] {
  if (!kanaCache) {
    const hira: PickItem[] = [];
    const kata: PickItem[] = [];
    for (const [ch, data] of Object.entries(KANA_STROKE_DICT)) {
      if ([...ch].length !== 1 || KANA_EXCLUDED.has(ch) || !data?.strokes?.length) continue;
      const pick = toPick(kanaSnapshot(ch, data.strokes.length));
      pick.sub = `${wanakana.toRomaji(ch)} · ${data.strokes.length} goresan`;
      if (wanakana.isHiragana(ch)) hira.push(pick);
      else if (wanakana.isKatakana(ch)) kata.push(pick);
    }
    const byGojuon = (a: PickItem, b: PickItem) => a.label.localeCompare(b.label, 'ja');
    kanaCache = { hiragana: hira.sort(byGojuon), katakana: kata.sort(byGojuon) };
  }
  return kanaCache[script];
}

function matches(pick: PickItem, q: string, qKana: string): boolean {
  if (!q) return true;
  const p = pick.payload;
  if ('word' in p) {
    if (p.word.includes(q) || (qKana && normKana(p.reading).includes(qKana))) return true;
  } else {
    if (p.character === q) return true;
    if (qKana && [...(p.onyomi ?? []), ...(p.kunyomi ?? [])].some(r => normKana(r).startsWith(qKana))) return true;
  }
  return p.meaningId.toLowerCase().includes(q.toLowerCase());
}

export interface ListOptions {
  source: ItemSourceId;
  level?: string | null;
  query?: string;
  limit?: number;
}

/** Cari item. Kueri boleh kanji/kana, romaji (dicocokkan ke bacaan), atau arti Indonesia. */
export function listItems({ source, level, query = '', limit = 60 }: ListOptions): { items: PickItem[]; total: number } {
  const q = query.trim();
  const qKana = q && /^[a-z\s-]+$/i.test(q) ? normKana(wanakana.toHiragana(q)) : normKana(q);
  let base: PickItem[];
  if (source === 'hiragana' || source === 'katakana') {
    base = kanaItems(source);
  } else {
    const pool = getDistractorPool();
    const src = (source === 'kotoba' ? pool.kotoba : pool.kanji) as readonly SnapshotItem<KotobaPayload | KanjiPayload>[];
    base = src.filter(e => !level || e.payload.jlpt === level).map(toPick);
  }
  if (q && (source === 'kotoba' || source === 'kanji')) {
    // Mesin pencarian yang sama dengan pencarian global & Library (romaji, kana, kanji, arti; diurutkan relevansi).
    const byId = new Map(base.map(p => [p.ref_id, p]));
    const found: PickItem[] = [];
    for (const r of searchJapanese(q, { entityTypes: [source], limit: 400 })) {
      const hit = byId.get(r.entityId);
      if (hit && !found.includes(hit)) found.push(hit);
    }
    if (found.length > 0) return { items: found.slice(0, limit), total: found.length };
  }
  const filtered = q ? base.filter(p => matches(p, q, qKana)) : base;
  // Hasil yang persis sama dengan kueri tampil paling atas.
  if (q) {
    filtered.sort((a, b) => Number(b.label === q) - Number(a.label === q));
  }
  return { items: filtered.slice(0, limit), total: filtered.length };
}

/** ID kamus (mis. hasil pembuat deck otomatis) -> item tugas, urutan dipertahankan; yang tidak dikenal dilewati. */
export function picksFromIds(content: ContentType, ids: readonly string[]): PickItem[] {
  const pool = getDistractorPool();
  const src = (content === 'kotoba' ? pool.kotoba : pool.kanji) as readonly SnapshotItem<KotobaPayload | KanjiPayload>[];
  const byId = new Map(src.map(e => [e.ref_id, e]));
  const out: PickItem[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    const e = byId.get(id);
    if (e && !seen.has(id)) { seen.add(id); out.push(toPick(e)); }
  }
  return out;
}
