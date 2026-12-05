/**
 * Ruang fokus Ijin Kompe: satu pack milik pemain dengan semua mode latihan yang sudah ada, dibatasi ke materi pack:
 * kartu & menulis (pilih materi, cara, urutan), Tebak Kotoba, Kanji Speed Rush, dan Latihan Soal (Bank Soal).
 */
import React, { Suspense, lazy, useMemo, useState } from 'react';
import { ArrowLeft, BarChart3, BookOpen, ChevronRight, Gamepad2, Layers, ListChecks, PenTool, Play, Shuffle, Timer, Zap } from 'lucide-react';
import type { OfficialBook } from '../../types/books';
import type { UserDeck } from '../../types/rpg';
import type { RewardHandler } from '../../engine/reward/types';
import type { StudyCompleteHandler } from '../classroom/ShelfContext';
import { bookToFullUserDeck } from '../../data/officialBooks';
import { KOTOBA_DATABASE } from '../../data/kotoba';
import { BUNPOU_DATABASE } from '../../data/bunpou';
import { getQuestionLibrary, getQuestionTargetWord, type UnifiedQuestionItem } from '../../data/questionLibrary';
import { getKanjiPoolForDeck, getKotobaPoolForDeck } from '../../utils/arcadeSourceUtils';
import { CARD_SESSION_SIZE, packWordSet, pickCardSession, questionMatchesWords, triedIn, type CardMaterial, type CardMode, type CardOrder } from '../../lib/packRoom';
import type { DeckItemRef } from '../../types/rpg';
import { fisherYatesShuffle } from '../../utils/smartRandomizer';
import { packProgress, soalAccuracy } from '../../lib/packStats';
import { usePackPractice } from '../../state/packPractice';
import type { ItemMasteryRecord } from '../../types/content';
import { playSound } from '../../utils/audio';

const KotobaGuessModal = lazy(() => import('../arcade/KotobaGuessModal').then(m => ({ default: m.KotobaGuessModal })));
const KanjiSpeedRushModal = lazy(() => import('../arcade/KanjiSpeedRushModal').then(m => ({ default: m.KanjiSpeedRushModal })));
const DeckFlashcardRunner = lazy(() => import('../deck/DeckFlashcardRunner').then(m => ({ default: m.DeckFlashcardRunner })));
const DeckWritingRunner = lazy(() => import('../deck/DeckWritingRunner').then(m => ({ default: m.DeckWritingRunner })));
const QuestionLibraryView = lazy(() => import('../library/QuestionLibraryView').then(m => ({ default: m.QuestionLibraryView })));

type QuestionLibraryProps = React.ComponentProps<typeof import('../library/QuestionLibraryView').QuestionLibraryView>;

export interface PackRoomViewProps {
  book: OfficialBook;
  onBack: () => void;
  /** Buka daftar kata per bab (lihat kata, salin bab ke deck). */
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
  /** Penguasaan materi pemain, untuk statistik pack. */
  itemMastery?: Record<string, ItemMasteryRecord>;
  /** Halaman awal (untuk uji/tautan langsung). */
  initialView?: 'room' | 'soal' | 'kartu';
}

/** Wadah washi berjahit. */
const Washi: React.FC<{ children: React.ReactNode; tone?: 'gold' | 'plain'; className?: string }> = ({ children, tone = 'plain', className = '' }) => (
  <div className={`relative rounded-3xl border bg-surface-card overflow-hidden ${tone === 'gold' ? 'border-gold/50' : 'border-border-subtle'} ${className}`}>
    <div className="skeuo-grain" />
    <span aria-hidden className={`pointer-events-none absolute inset-1.5 rounded-[20px] border border-dashed ${tone === 'gold' ? 'border-gold/35' : 'border-[color:var(--thread)]'}`} />
    <div className="relative z-[2]">{children}</div>
  </div>
);

/** Satu pilihan pada pengaturan sesi Kartu & Menulis. */
const Choice: React.FC<{ active: boolean; onPick: () => void; sound: boolean; disabled?: boolean; Icon: React.ComponentType<{ className?: string }>; title: string; sub: string }> = ({ active, onPick, sound, disabled, Icon, title, sub }) => (
  <button
    type="button"
    disabled={disabled}
    aria-pressed={active}
    onClick={() => { playSound('click', sound); onPick(); }}
    className={`text-left rounded-2xl border px-3 py-3 flex items-center gap-3 min-w-0 transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${active ? 'border-gold bg-surface-elevated' : 'border-dashed border-[color:var(--thread)] bg-surface-inset hover:border-gold/60'}`}
  >
    <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-gold' : 'text-text-muted'}`} />
    <span className="min-w-0">
      <span className={`block text-sm font-heading font-black leading-tight ${active ? 'text-text-primary' : 'text-text-secondary'}`}>{title}</span>
      <span className="block text-[10px] text-text-muted truncate">{sub}</span>
    </span>
  </button>
);

const MATERIAL_LABEL: Record<CardMaterial, string> = { kotoba: 'Kotoba', kanji: 'Kanji', bunpou: 'Bunpou' };

export function packQuestionFilter(book: OfficialBook): (q: UnifiedQuestionItem) => boolean {
  const words = packWordSet(book, id => KOTOBA_DATABASE[id]);
  return q => questionMatchesWords(q, words, x => getQuestionTargetWord(x as UnifiedQuestionItem));
}

export const PackRoomView: React.FC<PackRoomViewProps> = ({
  book, onBack, onOpenChapters, soundEnabled = true, playerLevel, playerTierIndex, onRewardPlayer, onCompleteStudyItem,
  userDecks, onUpdateDecks, onRecordInteraction, onRecordStudy, itemMastery, initialView = 'room',
}) => {
  const [practice, recordPractice] = usePackPractice(book.id);
  const progress = useMemo(() => packProgress(book, itemMastery), [book, itemMastery]);
  const [view, setView] = useState<'room' | 'soal' | 'kartu'>(initialView);
  const [material, setMaterial] = useState<CardMaterial>('kotoba');
  const [cardMode, setCardMode] = useState<CardMode>('flashcard');
  const [order, setOrder] = useState<CardOrder>('random');
  const [runner, setRunner] = useState<{ mode: CardMode; deck: UserDeck } | null>(null);
  const [arcade, setArcade] = useState<'kotoba' | 'kanji' | null>(null);

  const deck = useMemo(() => bookToFullUserDeck(book), [book]);
  const match = useMemo(() => packQuestionFilter(book), [book]);
  const pools = useMemo<Record<CardMaterial, DeckItemRef[]>>(() => {
    const addedAt = deck.createdAt;
    const seen = new Set<string>();
    // Item kustom (customData) ikut: pack bisa memuat kata/pola yang belum ada di kamus app.
    const kotoba = deck.items.filter(it => it.category === 'kotoba' && (KOTOBA_DATABASE[it.id] || it.customData) && !seen.has(it.id) && seen.add(it.id));
    const kanji = getKanjiPoolForDeck(deck).map(k => ({ id: k.id, category: 'kanji' as const, addedAt }));
    const bunpou = deck.items.filter(it => it.category === 'bunpou' && (BUNPOU_DATABASE[it.id] || it.customData) && !seen.has(`b:${it.id}`) && seen.add(`b:${it.id}`));
    return { kotoba, kanji, bunpou };
  }, [deck]);
  const hasBunpou = pools.bunpou.length > 0;
  const untried = useMemo(() => {
    const m = itemMastery ?? {};
    const count = (mat: CardMaterial, mode: CardMode) => pools[mat].filter(x => !triedIn(mode, m[x.id])).length;
    const both = (mat: CardMaterial) => ({ flashcard: count(mat, 'flashcard'), writing: count(mat, 'writing') });
    return { kotoba: both('kotoba'), kanji: both('kanji'), bunpou: both('bunpou') };
  }, [pools, itemMastery]);
  const counts = useMemo(() => ({
    words: deck.items.length,
    kotoba: getKotobaPoolForDeck(deck).length,
    kanji: getKanjiPoolForDeck(deck).length,
    soal: view === 'room' ? getQuestionLibrary().filter(match).length : 0,
  }), [deck, match, view]);

  const click = (fn: () => void) => () => { playSound('click', soundEnabled); fn(); };

  if (view === 'kartu') {
    const pool = pools[material];
    const available = order === 'untried' ? untried[material][cardMode] : pool.length;
    const sessionSize = Math.min(CARD_SESSION_SIZE[cardMode], available);
    const start = () => {
      const items = pickCardSession(pool, { mode: cardMode, order, mastery: itemMastery }, fisherYatesShuffle);
      if (items.length === 0) return;
      setRunner({ mode: cardMode, deck: { ...deck, id: `${deck.id}_${material}_${cardMode}`, title: `${book.title} · ${MATERIAL_LABEL[material]}`, items } });
    };
    const untriedLabel = cardMode === 'writing' ? 'Belum pernah ditulis' : 'Belum pernah dicoba';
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
          <span className="rpg-badge hidden sm:inline-flex">Kartu & Menulis · {book.title}</span>
        </div>
        <Washi>
          <div className="p-4 sm:p-5 space-y-5">
            <h2 className="text-sm font-bold text-text-primary font-heading flex items-center gap-2">
              <Layers className="w-4 h-4 text-gold" /> Kartu & Menulis
            </h2>
            <section className="space-y-2">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-text-muted">Materi</h3>
              <div className={`grid gap-2 ${hasBunpou ? 'grid-cols-3' : 'grid-cols-2'}`}>
                <Choice sound={soundEnabled} active={material === 'kotoba'} onPick={() => setMaterial('kotoba')} disabled={pools.kotoba.length === 0} Icon={BookOpen} title="Kotoba" sub={`${pools.kotoba.length} kata`} />
                <Choice sound={soundEnabled} active={material === 'kanji'} onPick={() => setMaterial('kanji')} disabled={pools.kanji.length === 0} Icon={Zap} title="Kanji" sub={`${pools.kanji.length} kanji`} />
                {hasBunpou && (
                  <Choice sound={soundEnabled} active={material === 'bunpou'} onPick={() => { setMaterial('bunpou'); setCardMode('flashcard'); }} Icon={ListChecks} title="Bunpou" sub={`${pools.bunpou.length} pola`} />
                )}
              </div>
            </section>
            <section className="space-y-2">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-text-muted">Cara latihan</h3>
              <div className="grid grid-cols-2 gap-2">
                <Choice sound={soundEnabled} active={cardMode === 'flashcard'} onPick={() => setCardMode('flashcard')} Icon={Layers} title="Flashcard" sub="Balik kartu, hafalkan arti" />
                <Choice sound={soundEnabled} active={cardMode === 'writing'} onPick={() => setCardMode('writing')} disabled={material === 'bunpou'} Icon={PenTool} title="Menulis" sub={material === 'bunpou' ? 'Khusus kotoba & kanji' : 'Tulis di kanvas'} />
              </div>
            </section>
            <section className="space-y-2">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-text-muted">Urutan</h3>
              <div className="grid grid-cols-2 gap-2">
                <Choice sound={soundEnabled} active={order === 'random'} onPick={() => setOrder('random')} Icon={Shuffle} title="Acak" sub={`dari ${pool.length} item`} />
                <Choice
                  sound={soundEnabled}
                  active={order === 'untried'}
                  onPick={() => setOrder('untried')}
                  Icon={ListChecks}
                  title={untriedLabel}
                  sub={untried[material][cardMode] ? `${untried[material][cardMode]} item tersisa` : 'semua sudah dicoba'}
                />
              </div>
            </section>
            <button
              type="button"
              disabled={sessionSize === 0}
              onClick={click(start)}
              className="btn-cta w-full flex items-center justify-center gap-2 py-3 rounded-2xl font-heading font-black disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Play className="w-4 h-4" />
              {sessionSize === 0 ? 'Semua sudah dicoba' : `Mulai ${sessionSize} ${cardMode === 'writing' ? 'tulisan' : 'kartu'}`}
            </button>
          </div>
        </Washi>
        <button
          type="button"
          onClick={click(onOpenChapters)}
          className="w-full text-center text-[11px] font-bold text-text-muted hover:text-text-primary underline decoration-dashed underline-offset-4"
        >
          Lihat daftar kata per bab
        </button>
        <Suspense fallback={null}>
          {runner?.mode === 'flashcard' && (
            <DeckFlashcardRunner deck={runner.deck} onClose={() => setRunner(null)} onReward={onRewardPlayer} onCompleteStudyItem={onCompleteStudyItem} soundEnabled={soundEnabled} />
          )}
          {runner?.mode === 'writing' && (
            <DeckWritingRunner deck={runner.deck} onClose={() => setRunner(null)} onReward={onRewardPlayer} onCompleteStudyItem={onCompleteStudyItem} soundEnabled={soundEnabled} />
          )}
        </Suspense>
      </div>
    );
  }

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
            focus={{ title: book.title, match, onDrillFinished: (correct, total) => recordPractice({ type: 'soal', correct, total }) }}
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
    { id: 'kartu', title: 'Kartu & Menulis', hint: hasBunpou ? 'Flashcard atau menulis, kotoba, kanji, atau bunpou' : 'Flashcard atau menulis, kotoba atau kanji', count: `${pools.kotoba.length} kata · ${pools.kanji.length} kanji${hasBunpou ? ` · ${pools.bunpou.length} pola` : ''}`, Icon: Layers, run: () => setView('kartu') },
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

      <Washi>
        <div className="p-4 sm:p-5 space-y-4">
          <h2 className="text-sm font-bold text-text-primary font-heading flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-gold" /> Statistik {book.title}
          </h2>
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs text-text-secondary">Kata dikuasai</span>
              <span className="text-sm font-heading font-black text-text-primary">{progress.mastered}<span className="text-text-muted font-normal">/{progress.total}</span> <span className="text-gold">{progress.pct}%</span></span>
            </div>
            <div className="h-2.5 rounded-full bg-surface-inset border border-border-subtle overflow-hidden flex">
              <div className="h-full bg-gold" style={{ width: `${progress.total ? (progress.mastered / progress.total) * 100 : 0}%` }} />
              <div className="h-full bg-gold/35" style={{ width: `${progress.total ? (progress.learning / progress.total) * 100 : 0}%` }} />
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-text-muted">
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-gold" /> Dikuasai {progress.mastered}</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-gold/35" /> Sedang dipelajari {progress.learning}</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-surface-inset border border-border-subtle" /> Belum {progress.fresh}</span>
            </div>
          </div>
          <div className="space-y-2">
            {progress.chapters.map(ch => (
              <div key={ch.id} className="flex items-center gap-2 text-[11px]">
                <span className="w-20 shrink-0 text-text-secondary truncate">{ch.title}</span>
                <div className="flex-1 h-1.5 rounded-full bg-surface-inset border border-border-subtle overflow-hidden">
                  <div className="h-full bg-gold rounded-full" style={{ width: `${ch.pct}%` }} />
                </div>
                <span className="w-16 shrink-0 text-right font-mono text-text-muted">{ch.mastered}/{ch.total}</span>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: 'Tebak Kotoba', value: practice.kotobaRuns ? `${practice.kotobaBest}` : '-', sub: practice.kotobaRuns ? `rekor · ${practice.kotobaRuns}x main` : 'belum main' },
              { label: 'Kanji Rush', value: practice.kanjiRuns ? `${practice.kanjiBest}` : '-', sub: practice.kanjiRuns ? `rekor kanji · ${practice.kanjiRuns}x` : 'belum main' },
              { label: 'Latihan Soal', value: soalAccuracy(practice) === null ? '-' : `${soalAccuracy(practice)}%`, sub: practice.soalSessions ? `akurasi · ${practice.soalSessions} sesi` : 'belum latihan' },
            ].map(x => (
              <div key={x.label} className="rounded-2xl border border-dashed border-[color:var(--thread)] bg-surface-inset px-2.5 py-2 min-w-0">
                <div className="text-[9px] font-bold uppercase tracking-wider text-text-muted truncate">{x.label}</div>
                <div className="font-heading font-black text-text-primary text-lg leading-tight">{x.value}</div>
                <div className="text-[9px] text-text-muted truncate">{x.sub}</div>
              </div>
            ))}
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
            onRunFinished={({ score }) => recordPractice({ type: 'kotoba', score })}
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
            onRunFinished={({ score }) => recordPractice({ type: 'kanji', score })}
          />
        )}
      </Suspense>
    </div>
  );
};
