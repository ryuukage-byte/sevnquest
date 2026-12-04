/**
 * Ruang fokus Ijin Kompe: satu pack milik pemain dengan semua mode latihan yang sudah ada, dibatasi ke materi pack:
 * kartu & menulis (bab Buku Saku), Tebak Kotoba, Kanji Speed Rush, dan Latihan Soal (Bank Soal).
 */
import React, { Suspense, lazy, useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, Gamepad2, Layers, ListChecks, Timer, Zap } from 'lucide-react';
import type { OfficialBook } from '../../types/books';
import type { UserDeck } from '../../types/rpg';
import type { RewardHandler } from '../../engine/reward/types';
import type { StudyCompleteHandler } from '../classroom/ShelfContext';
import { bookToFullUserDeck } from '../../data/officialBooks';
import { KOTOBA_DATABASE } from '../../data/kotoba';
import { getQuestionLibrary, getQuestionTargetWord, type UnifiedQuestionItem } from '../../data/questionLibrary';
import { getKanjiPoolForDeck, getKotobaPoolForDeck } from '../../utils/arcadeSourceUtils';
import { packWordSet, questionMatchesWords } from '../../lib/packRoom';
import { playSound } from '../../utils/audio';

const KotobaGuessModal = lazy(() => import('../arcade/KotobaGuessModal').then(m => ({ default: m.KotobaGuessModal })));
const KanjiSpeedRushModal = lazy(() => import('../arcade/KanjiSpeedRushModal').then(m => ({ default: m.KanjiSpeedRushModal })));
const QuestionLibraryView = lazy(() => import('../library/QuestionLibraryView').then(m => ({ default: m.QuestionLibraryView })));

type QuestionLibraryProps = React.ComponentProps<typeof import('../library/QuestionLibraryView').QuestionLibraryView>;

export interface PackRoomViewProps {
  book: OfficialBook;
  onBack: () => void;
  /** Buka daftar bab pack (flashcard & menulis per bab, salin ke deck). */
  onOpenChapters: () => void;
  soundEnabled?: boolean;
  playerLevel?: number;
  playerTierIndex?: number;
  onRewardPlayer?: RewardHandler;
  onCompleteStudyItem?: StudyCompleteHandler;
  userDecks?: UserDeck[];
  onUpdateDecks?: (decks: UserDeck[]) => void;
  onRecordInteraction?: QuestionLibraryProps['onRecordInteraction'];
  onRecordStudy?: QuestionLibraryProps['onRecordStudy'];
}

/** Wadah washi berjahit. */
const Washi: React.FC<{ children: React.ReactNode; tone?: 'gold' | 'plain'; className?: string }> = ({ children, tone = 'plain', className = '' }) => (
  <div className={`relative rounded-3xl border bg-surface-card overflow-hidden ${tone === 'gold' ? 'border-gold/50' : 'border-border-subtle'} ${className}`}>
    <div className="skeuo-grain" />
    <span aria-hidden className={`pointer-events-none absolute inset-1.5 rounded-[20px] border border-dashed ${tone === 'gold' ? 'border-gold/35' : 'border-[color:var(--thread)]'}`} />
    <div className="relative z-[2]">{children}</div>
  </div>
);

export function packQuestionFilter(book: OfficialBook): (q: UnifiedQuestionItem) => boolean {
  const words = packWordSet(book, id => KOTOBA_DATABASE[id]);
  return q => questionMatchesWords(q, words, x => getQuestionTargetWord(x as UnifiedQuestionItem));
}

export const PackRoomView: React.FC<PackRoomViewProps> = ({
  book, onBack, onOpenChapters, soundEnabled = true, playerLevel, playerTierIndex, onRewardPlayer, onCompleteStudyItem,
  userDecks, onUpdateDecks, onRecordInteraction, onRecordStudy,
}) => {
  const [view, setView] = useState<'room' | 'soal'>('room');
  const [arcade, setArcade] = useState<'kotoba' | 'kanji' | null>(null);

  const deck = useMemo(() => bookToFullUserDeck(book), [book]);
  const match = useMemo(() => packQuestionFilter(book), [book]);
  const counts = useMemo(() => ({
    words: deck.items.length,
    kotoba: getKotobaPoolForDeck(deck).length,
    kanji: getKanjiPoolForDeck(deck).length,
    soal: view === 'room' ? getQuestionLibrary().filter(match).length : 0,
  }), [deck, match, view]);

  const click = (fn: () => void) => () => { playSound('click', soundEnabled); fn(); };

  if (view === 'soal') {
    return (
      <div className="space-y-4 pb-16">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={click(() => setView('room'))}
            className="flex items-center gap-2 text-xs sm:text-sm font-heading font-bold text-text-muted hover:text-text-primary transition-colors p-2 rounded-xl hover:bg-surface-inset"
          >
            <ArrowLeft className="w-4 h-4" /> Kembali ke ruang {book.title}
          </button>
          <span className="rpg-badge">Latihan Soal · {book.title}</span>
        </div>
        <Suspense fallback={<div className="h-40 rounded-3xl border border-border-subtle bg-surface-inset animate-pulse" />}>
          <QuestionLibraryView
            focus={{ title: book.title, match }}
            soundEnabled={soundEnabled}
            userDecks={userDecks}
            onUpdateDecks={onUpdateDecks}
            onRecordInteraction={onRecordInteraction}
            onRewardPlayer={onRewardPlayer}
            onRecordStudy={onRecordStudy}
            onCompleteStudyItem={onCompleteStudyItem}
          />
        </Suspense>
      </div>
    );
  }

  const modes: { id: string; title: string; hint: string; count: string; Icon: React.ComponentType<{ className?: string }>; run: () => void; disabled?: boolean }[] = [
    { id: 'kartu', title: 'Kartu & Menulis', hint: 'Flashcard dan latihan menulis per bab', count: `${book.chapters.length} bab · ${counts.words} kata`, Icon: Layers, run: onOpenChapters },
    { id: 'kotoba', title: 'Tebak Kotoba', hint: 'Tebak arti secepatnya, 45 detik', count: `${counts.kotoba} kata`, Icon: Gamepad2, run: () => setArcade('kotoba'), disabled: counts.kotoba < 4 },
    { id: 'kanji', title: 'Kanji Rush', hint: 'Tulis kanji dari kata-kata pack', count: `${counts.kanji} kanji`, Icon: Timer, run: () => setArcade('kanji'), disabled: counts.kanji === 0 },
    { id: 'soal', title: 'Latihan Soal', hint: 'Soal format JLPT yang memakai kata pack', count: `${counts.soal} soal`, Icon: ListChecks, run: () => setView('soal'), disabled: counts.soal === 0 },
  ];

  return (
    <div className="space-y-5 pb-16">
      <button
        type="button"
        onClick={click(onBack)}
        className="flex items-center gap-2 text-xs sm:text-sm font-heading font-bold text-text-muted hover:text-text-primary transition-colors p-2 rounded-xl hover:bg-surface-inset"
      >
        <ArrowLeft className="w-4 h-4" /> Kembali ke Ijin Kompe
      </button>

      <Washi tone="gold">
        <div className="p-5 sm:p-6 flex items-start gap-4">
          <div className="w-14 h-16 rounded-2xl bg-surface-inset border border-border-subtle flex flex-col items-center justify-center shrink-0">
            <Zap className="w-5 h-5 text-gold" />
            <span className="text-[9px] font-mono text-text-muted mt-1 uppercase">{book.level}</span>
          </div>
          <div className="min-w-0 space-y-1">
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-text-muted">Ruang fokus</span>
            <h1 className="text-xl sm:text-2xl font-bold text-text-primary font-heading">{book.title}</h1>
            <p className="text-xs sm:text-sm text-text-secondary">
              Semua mode di ruang ini hanya memakai materi {book.title}. Pilih cara berlatih.
            </p>
          </div>
        </div>
      </Washi>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {modes.map(m => (
          <button
            key={m.id}
            type="button"
            disabled={m.disabled}
            onClick={click(m.run)}
            className="skeuo-card text-left w-full rounded-3xl p-4 sm:p-5 relative overflow-hidden flex items-center gap-4 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <div className="skeuo-grain" />
            <span className="relative z-[2] w-12 h-12 rounded-2xl bg-surface-inset border border-border-subtle flex items-center justify-center text-gold shrink-0">
              <m.Icon className="w-5 h-5" />
            </span>
            <span className="relative z-[2] flex-1 min-w-0">
              <span className="block font-heading font-black text-text-primary">{m.title}</span>
              <span className="block text-[11px] text-text-secondary">{m.hint}</span>
              <span className="mt-1 inline-block ui-chip text-[10px] font-mono">{m.count}</span>
            </span>
            <ChevronRight className="relative z-[2] w-4 h-4 text-gold-soft shrink-0" />
          </button>
        ))}
      </div>

      <Suspense fallback={null}>
        {arcade === 'kotoba' && (
          <KotobaGuessModal
            isOpen
            onClose={() => setArcade(null)}
            soundEnabled={soundEnabled}
            userDecks={[deck]}
            initialDeckId={deck.id}
            lockSource
            playerLevel={playerLevel}
            playerTierIndex={playerTierIndex}
            onRewardPlayer={onRewardPlayer}
            onCompleteStudyItem={onCompleteStudyItem}
          />
        )}
        {arcade === 'kanji' && (
          <KanjiSpeedRushModal
            isOpen
            onClose={() => setArcade(null)}
            soundEnabled={soundEnabled}
            userDecks={[deck]}
            initialDeckId={deck.id}
            lockSource
            playerLevel={playerLevel}
            playerTierIndex={playerTierIndex}
            onRewardPlayer={onRewardPlayer}
            onCompleteStudyItem={onCompleteStudyItem}
          />
        )}
      </Suspense>
    </div>
  );
};
