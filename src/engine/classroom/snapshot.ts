// Snapshot item tugas dari data kamus lokal. Snapshot disimpan server (assignment_items) sehingga
// tugas tidak berubah walau data kamus diperbarui, dan server bisa menilai tanpa memuat kamus.
import * as wanakana from 'wanakana';
import type { KanjiItem, KotobaItem } from '../../types/content';
import type { KanjiPayload, KotobaPayload } from '../../lib/classroomCore';

export interface SnapshotItem<P> {
  ref_id: string;
  payload: P;
}

export function kotobaSnapshot(item: Pick<KotobaItem, 'id' | 'word' | 'reading' | 'meaningId' | 'jlpt' | 'wordType'>): SnapshotItem<KotobaPayload> {
  return {
    ref_id: item.id,
    payload: {
      word: item.word,
      reading: item.reading || item.word,
      meaningId: item.meaningId,
      jlpt: item.jlpt,
      wordType: item.wordType,
    },
  };
}

export function kanjiSnapshot(item: Pick<KanjiItem, 'id' | 'character' | 'meaningId' | 'strokeCount' | 'onyomi' | 'kunyomi' | 'jlpt'>): SnapshotItem<KanjiPayload> {
  return {
    ref_id: item.id,
    payload: {
      character: item.character,
      meaningId: item.meaningId,
      strokeCount: item.strokeCount,
      onyomi: (item.onyomi ?? []).slice(0, 8),
      kunyomi: (item.kunyomi ?? []).slice(0, 8),
      jlpt: item.jlpt,
    },
  };
}

/**
 * Snapshot huruf kana untuk tugas menulis. strokeCount diambil dari data goresan kana
 * (KANA_STROKE_DICT) oleh pemanggil, agar modul ini tidak memuat data goresan yang besar.
 */
export function kanaSnapshot(character: string, strokeCount: number): SnapshotItem<KanjiPayload> {
  const isKatakana = wanakana.isKatakana(character);
  return {
    ref_id: `kana:${character}`,
    payload: {
      character,
      meaningId: `${isKatakana ? 'Katakana' : 'Hiragana'} "${wanakana.toRomaji(character)}"`,
      strokeCount,
      onyomi: [],
      kunyomi: [],
      jlpt: 'KANA',
    },
  };
}
