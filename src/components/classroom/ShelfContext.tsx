// Akses rak buku (Buku Saku) dari dalam layar Kelas tanpa meneruskan props ke setiap komponen.
import React, { createContext, useContext, useState } from 'react';
import { BookmarkCheck, BookmarkPlus, Loader2 } from 'lucide-react';
import type { UserDeck } from '../../types/rpg';
import type { RewardHandler } from '../../engine/reward/types';
import type { DeckFlashcardRunner } from '../deck/DeckFlashcardRunner';
import { ensureUserDecks } from '../../utils/decks';
import { buildAssignmentDeck, hasAssignmentDeck, upsertAssignmentDeck } from '../../lib/classroomDeck';
import { getStudentAssignmentItems } from '../../lib/classroom';
import { playSound } from '../../utils/audio';

/** Penanganan selesai belajar milik aplikasi (EXP/emas/Recall), sama dengan yang dipakai Library & Arcade. */
export type StudyCompleteHandler = NonNullable<React.ComponentProps<typeof DeckFlashcardRunner>['onCompleteStudyItem']>;

export interface ShelfApi {
  decks: UserDeck[] | undefined;
  onUpdateDecks?: (decks: UserDeck[]) => void;
  /** Untuk membuka mode yang sudah ada (flashcard, menulis, arcade) dari checklist tugas. */
  onCompleteStudyItem?: StudyCompleteHandler;
  onReward?: RewardHandler;
  playerLevel?: number;
  playerTierIndex?: number;
  soundEnabled?: boolean;
}

const ShelfContext = createContext<ShelfApi>({ decks: undefined });

export const ShelfProvider = ShelfContext.Provider;
export const useShelf = () => useContext(ShelfContext);

/**
 * Tombol "Simpan ke Buku Saku". Mengambil item tugas dari server (setelah dikumpulkan / tugas ditutup) lalu
 * menambah atau memperbarui deck tugas itu di rak siswa.
 */
export function SaveToShelfButton({ assignmentId, className, soundEnabled, full }: {
  assignmentId: string;
  className: string;
  soundEnabled?: boolean;
  full?: boolean;
}) {
  const { decks, onUpdateDecks } = useShelf();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  if (!onUpdateDecks) return null;
  const saved = hasAssignmentDeck(decks, assignmentId);

  const save = async () => {
    setBusy(true);
    setError(null);
    const res = await getStudentAssignmentItems(assignmentId);
    setBusy(false);
    if (!res.ok) { setError(res.error); return; }
    if (res.data.items.length === 0) { setError('Tugas ini tidak punya item.'); return; }
    const deck = buildAssignmentDeck({ assignmentId, title: res.data.title, className, content: res.data.content, items: res.data.items });
    onUpdateDecks(upsertAssignmentDeck(ensureUserDecks(decks), deck));
    playSound('correct', soundEnabled);
    setJustSaved(true);
  };

  return (
    <div className={full ? 'space-y-1' : 'inline-flex flex-col items-end'}>
      <button type="button" onClick={() => void save()} disabled={busy}
        className={`btn-physical-secondary rounded-xl px-3 py-2 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 ${full ? 'w-full py-2.5' : ''}`}
        aria-label={saved ? 'Perbarui di Buku Saku' : 'Simpan ke Buku Saku'}>
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : saved ? <BookmarkCheck className="w-3.5 h-3.5 text-gold" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
        {justSaved ? 'Tersimpan di Buku Saku' : saved ? 'Ada di Buku Saku (perbarui)' : 'Simpan ke Buku Saku'}
      </button>
      {error && <span role="alert" className="text-[11px] text-rose-400">{error}</span>}
    </div>
  );
}

