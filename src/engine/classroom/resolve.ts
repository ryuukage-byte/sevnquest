// Ubah item snapshot tugas menjadi bentuk yang dipakai komponen Library (flashcard, papan tulis).
// Bila item ada di kamus lokal, pakai data lengkapnya (contoh kalimat, kanji penyusun, audio); bila tidak
// (kana, data lama), buat objek setara dari snapshot.
import * as wanakana from 'wanakana';
import { KOTOBA_DATABASE } from '../../data/kotoba';
import { KANJI_DATABASE } from '../../data/kanji';
import type { KanjiItem, KotobaItem } from '../../types/content';
import type { KanjiPayload, KotobaPayload, ItemPayload } from '../../lib/classroomCore';

const isKotoba = (p: ItemPayload): p is KotobaPayload => typeof (p as KotobaPayload).word === 'string';

export function toKotobaItem(refId: string, payload: KotobaPayload): KotobaItem {
  const db = KOTOBA_DATABASE[refId];
  if (db && db.word === payload.word) return db;
  return {
    id: refId,
    word: payload.word,
    reading: payload.reading || payload.word,
    meaningId: payload.meaningId,
    meaningEn: payload.meaningId,
    meaningJa: '',
    jlpt: payload.jlpt || 'N5',
    wordType: (payload.wordType as KotobaItem['wordType']) || 'expression',
    kanjiComponents: [],
  } as KotobaItem;
}

export function toKanjiItem(refId: string, payload: KanjiPayload): KanjiItem | null {
  const db = (KANJI_DATABASE as Record<string, KanjiItem | undefined>)[refId];
  return db && db.character === payload.character ? db : null;
}

/** Item untuk UniversalFlashcard. */
export function toFlashcardItem(refId: string, payload: ItemPayload): KotobaItem | KanjiItem | Record<string, unknown> {
  if (isKotoba(payload)) return toKotobaItem(refId, payload);
  const kanji = toKanjiItem(refId, payload);
  if (kanji) return kanji;
  const isKana = refId.startsWith('kana:');
  return {
    id: refId,
    category: isKana ? 'kotoba' : 'kanji',
    displayTitle: payload.character,
    displayReading: isKana ? wanakana.toRomaji(payload.character) : [...(payload.onyomi ?? []), ...(payload.kunyomi ?? [])].join('、'),
    displayMeaning: payload.meaningId,
    level: payload.jlpt || (isKana ? 'Kana' : 'N5'),
  };
}
