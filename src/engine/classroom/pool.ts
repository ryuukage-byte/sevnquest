// Pool pengecoh (pilihan salah) dari kamus lokal, dikelompokkan per level. Dibuat malas sekali saja.
import { KOTOBA_DATABASE } from '../../data/kotoba';
import { KANJI_DATABASE } from '../../data/kanji';
import type { DistractorPool } from './quizBuilder';
import { kanjiSnapshot, kotobaSnapshot } from './snapshot';

let cached: DistractorPool | null = null;

export function getDistractorPool(): DistractorPool {
  if (cached) return cached;
  const kotoba = Object.values(KOTOBA_DATABASE)
    .filter(k => k && k.word && k.meaningId)
    .map(k => kotobaSnapshot(k));
  const kanji = Object.values(KANJI_DATABASE)
    .filter(k => k && k.character && k.meaningId && k.strokeCount > 0)
    .map(k => kanjiSnapshot(k));
  cached = { kotoba, kanji };
  return cached;
}
