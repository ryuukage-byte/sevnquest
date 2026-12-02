// Simpan item tugas kelas ke Buku Saku (rak buku) siswa sebagai deck. Murni: tanpa React/Supabase.
// Item kamus disimpan sebagai referensi ID (materi master), dengan salinan customData sebagai cadangan
// untuk item yang tidak ada di kamus (kana, data lama).
import * as wanakana from 'wanakana';
import type { DeckItemRef, UserDeck } from '../types/rpg';
import type { ContentType, ItemPayload, KanjiPayload, KotobaPayload } from './classroomCore';

export const assignmentDeckId = (assignmentId: string) => `deck_kelas_${assignmentId}`;

export interface AssignmentDeckInput {
  assignmentId: string;
  title: string;
  className: string;
  content: ContentType;
  items: readonly { ref_id: string; payload: ItemPayload }[];
}

function toRef(item: { ref_id: string; payload: ItemPayload }, addedAt: string): DeckItemRef {
  const p = item.payload;
  if (typeof (p as KotobaPayload).word === 'string') {
    const k = p as KotobaPayload;
    return { id: item.ref_id, category: 'kotoba', addedAt, customData: { word: k.word, reading: k.reading, meaning: k.meaningId, level: k.jlpt } };
  }
  const c = p as KanjiPayload;
  if (item.ref_id.startsWith('kana:')) {
    return { id: item.ref_id, category: 'kotoba', addedAt, customData: { word: c.character, reading: wanakana.toRomaji(c.character), meaning: c.meaningId, level: 'Kana' } };
  }
  const reading = [...(c.onyomi ?? []), ...(c.kunyomi ?? [])].join('、');
  return { id: item.ref_id, category: 'kanji', addedAt, customData: { word: c.character, reading, meaning: c.meaningId, level: c.jlpt } };
}

export function buildAssignmentDeck(input: AssignmentDeckInput, now: Date = new Date()): UserDeck {
  const at = now.toISOString();
  const levels = [...new Set(input.items.map(i => i.payload.jlpt).filter((x): x is string => Boolean(x)))].sort();
  return {
    id: assignmentDeckId(input.assignmentId),
    title: input.title.slice(0, 80),
    description: `Tugas kelas ${input.className}`,
    type: input.content === 'kotoba' ? 'kotoba' : 'kanji',
    coverIcon: '🏫',
    level: levels.join(', ') || undefined,
    createdAt: at,
    updatedAt: at,
    items: input.items.map(i => toRef(i, at)),
  };
}

/** Tambah deck tugas ke rak, atau perbarui bila sudah ada (tanggal dibuat & catatan item dipertahankan). */
export function upsertAssignmentDeck(decks: readonly UserDeck[], deck: UserDeck): UserDeck[] {
  const existing = decks.find(d => d.id === deck.id);
  if (!existing) return [deck, ...decks];
  const notes = new Map(existing.items.filter(i => i.notes).map(i => [i.id, i.notes]));
  const merged: UserDeck = {
    ...deck,
    createdAt: existing.createdAt,
    items: deck.items.map(i => (notes.has(i.id) ? { ...i, notes: notes.get(i.id) } : i)),
  };
  return decks.map(d => (d.id === deck.id ? merged : d));
}

export function hasAssignmentDeck(decks: readonly UserDeck[] | undefined, assignmentId: string): boolean {
  return Boolean(decks?.some(d => d.id === assignmentDeckId(assignmentId)));
}
