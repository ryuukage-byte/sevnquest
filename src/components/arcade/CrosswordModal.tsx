import type { RewardHandler, RewardMeta } from '../../engine/reward/types';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  X,
  Clock,
  RotateCcw,
  Trophy,
  ChevronRight,
  ChevronLeft,
  Layers,
  Delete,
  Lightbulb,
  Flag,
  Grid2x2,
  CheckCircle2,
  Volume2,
  ArrowRight,
  ArrowDown,
} from 'lucide-react';
import { KOTOBA_DATABASE as kotobaDb } from '../../data/kotoba';
import { playSound, speakJapanese } from '../../utils/audio';
import type { UserDeck } from '../../types/rpg';
import { OFFICIAL_BOOKS } from '../../data/officialBooks';
import { getKotobaPoolForBook, getKotobaPoolForDeck } from '../../utils/arcadeSourceUtils';
import { ArcadeSourceSelector, type ArcadeSourceType } from './ArcadeSourceSelector';
import { calcEngineExp, getKotobaBaseExp } from '../../utils/rewards';
import { useArcadeGuard } from './useArcadeGuard';
import { ViewportPortal } from '../ui/ViewportPortal';
import {
  buildCrosswordCandidates,
  generateCrossword,
  entryCells,
  isEntrySolved,
  isEntryFilled,
  buildKanaBank,
  cellKey,
  type Crossword,
  type CrosswordEntry,
} from '../../engine/crossword/crossword';

interface CrosswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  soundEnabled?: boolean;
  userDecks?: UserDeck[];
  onRewardPlayer?: RewardHandler;
  onCompleteStudyItem?: (
    moduleId: 'bunpou' | 'kotoba' | 'kanji' | 'dokkai' | 'choukai' | 'boss' | 'questions' | 'tryOuts',
    expGained: number,
    goldGained: number,
    itemId?: string,
    score?: number,
    total?: number,
    interactionType?: 'writing' | 'flashcard' | 'quiz',
    rewardMeta?: RewardMeta
  ) => void;
}

type LevelFilter = 'ALL' | 'N5' | 'N4' | 'N3' | 'N2' | 'N1';
type SizeId = 'S' | 'M' | 'L';

const LEVEL_OPTIONS: { id: LevelFilter; label: string; desc: string }[] = [
  { id: 'ALL', label: 'Semua Level', desc: 'Campuran N5 hingga N1' },
  { id: 'N5', label: 'JLPT N5', desc: 'Kosakata dasar' },
  { id: 'N4', label: 'JLPT N4', desc: 'Kosakata pra-menengah' },
  { id: 'N3', label: 'JLPT N3', desc: 'Kosakata menengah' },
  { id: 'N2', label: 'JLPT N2', desc: 'Kosakata mahir' },
  { id: 'N1', label: 'JLPT N1', desc: 'Kosakata ahli' },
];

const SIZE_OPTIONS: { id: SizeId; label: string; words: number; maxSize: number }[] = [
  { id: 'S', label: 'Kecil', words: 6, maxSize: 9 },
  { id: 'M', label: 'Sedang', words: 8, maxSize: 11 },
  { id: 'L', label: 'Besar', words: 10, maxSize: 13 },
];

const MAX_HINTS = 3;
const MIN_CANDIDATES = 12;
const WRONG_PENALTY = 30;
const HINT_PENALTY = 40;

const rawKotobaList = Object.values(kotobaDb as Record<string, any>);
const entryKey = (e: CrosswordEntry) => `${e.dir}-${e.number}`;
const wordPoints = (e: CrosswordEntry) => 50 + e.chars.length * 20;

export const CrosswordModal: React.FC<CrosswordModalProps> = ({
  isOpen,
  onClose,
  soundEnabled = true,
  userDecks = [],
  onRewardPlayer,
  onCompleteStudyItem,
}) => {
  const guardArcade = useArcadeGuard();
  const [sourceType, setSourceType] = useState<ArcadeSourceType>('LEVEL');
  const [selectedLevel, setSelectedLevel] = useState<LevelFilter>('N5');
  const [selectedBookId, setSelectedBookId] = useState<string>('book_theme_body');
  const [selectedDeckId, setSelectedDeckId] = useState<string>('');
  const [sizeId, setSizeId] = useState<SizeId>('M');
  const [gameState, setGameState] = useState<'ready' | 'playing' | 'finished'>('ready');
  const [genError, setGenError] = useState<string | null>(null);

  const [puzzle, setPuzzle] = useState<Crossword | null>(null);
  const [filled, setFilled] = useState<Record<string, string>>({});
  const [solved, setSolved] = useState<Set<string>>(new Set());
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [activeIdx, setActiveIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [wrongFlash, setWrongFlash] = useState<string | null>(null);
  const [gaveUp, setGaveUp] = useState(false);
  const [finishBonus, setFinishBonus] = useState(0);
  const rawById = useRef<Map<string, any>>(new Map());

  const activeDeck = useMemo(
    () => userDecks.find(d => d.id === selectedDeckId) || userDecks.find(d => getKotobaPoolForDeck(d).length > 0),
    [userDecks, selectedDeckId]
  );

  const activeSourceLabel = useMemo(() => {
    if (sourceType === 'USER_DECK') return activeDeck?.title || 'Buku Saku Saya';
    if (sourceType === 'TEMPLATE_BOOK') return OFFICIAL_BOOKS.find(b => b.id === selectedBookId)?.title || 'Rak Buku Template';
    return LEVEL_OPTIONS.find(o => o.id === selectedLevel)?.label || 'JLPT N5';
  }, [sourceType, selectedBookId, selectedLevel, activeDeck]);

  const sourcePool = useMemo(() => {
    if (sourceType === 'USER_DECK') return getKotobaPoolForDeck(activeDeck);
    if (sourceType === 'TEMPLATE_BOOK') {
      const pool = getKotobaPoolForBook(selectedBookId);
      return pool.length > 0 ? pool : rawKotobaList.filter(k => k.jlpt === 'N5');
    }
    if (selectedLevel === 'ALL') return rawKotobaList;
    return rawKotobaList.filter(k => k.jlpt === selectedLevel || k.level === selectedLevel);
  }, [sourceType, selectedBookId, selectedLevel, activeDeck]);

  const candidates = useMemo(() => buildCrosswordCandidates(sourcePool), [sourcePool]);
  const canStart = candidates.length >= MIN_CANDIDATES;
  const size = SIZE_OPTIONS.find(s => s.id === sizeId) || SIZE_OPTIONS[1];

  const resetRun = useCallback(() => {
    setFilled({});
    setSolved(new Set());
    setRevealed(new Set());
    setActiveIdx(0);
    setScore(0);
    setMistakes(0);
    setHintsUsed(0);
    setElapsed(0);
    setWrongFlash(null);
    setGaveUp(false);
    setFinishBonus(0);
    setGenError(null);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setGameState('ready');
      setPuzzle(null);
      resetRun();
    }
  }, [isOpen, resetRun]);

  const handleClose = useCallback(() => {
    playSound('click', soundEnabled);
    setGameState('ready');
    setPuzzle(null);
    onClose();
  }, [soundEnabled, onClose]);

  const handleStart = () => {
    if (!canStart) return;
    if (!guardArcade(sourceType, selectedLevel, selectedBookId)) return;
    const p = generateCrossword(candidates, { maxWords: size.words, maxSize: size.maxSize });
    if (!p || p.entries.length < 4) {
      setGenError('Kata di sumber ini sulit disilangkan. Coba sumber lain atau ukuran lebih kecil.');
      return;
    }
    rawById.current = new Map(sourcePool.map((k: any) => [String(k.id), k]));
    playSound('attack', soundEnabled);
    resetRun();
    setPuzzle(p);
    setGameState('playing');
  };

  // Stopwatch
  useEffect(() => {
    if (gameState !== 'playing') return;
    const t = setInterval(() => setElapsed(s => s + 1), 1000);
    return () => clearInterval(t);
  }, [gameState]);

  // Sel terkunci: bagian kata yang sudah terjawab, atau dibuka lewat petunjuk.
  const locked = useMemo(() => {
    const set = new Set<string>(revealed);
    if (puzzle) for (const e of puzzle.entries) if (solved.has(entryKey(e))) entryCells(e).forEach(k => set.add(k));
    return set;
  }, [puzzle, solved, revealed]);

  const active = puzzle?.entries[activeIdx] ?? null;
  const activeCells = useMemo(() => new Set(active ? entryCells(active) : []), [active]);

  const bank = useMemo(() => (active && puzzle ? buildKanaBank(active, puzzle) : []),
    // Papan diacak ulang hanya saat kata aktif berganti.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [puzzle, activeIdx]);

  const finish = useCallback((p: Crossword, opts: { gaveUp: boolean }) => {
    setGameState('finished');
    if (opts.gaveUp) {
      setGaveUp(true);
      setFilled({ ...p.solution });
      playSound('wrong', soundEnabled);
      return;
    }
    const bonus = Math.max(0, 300 - elapsed) + (mistakes === 0 ? 100 : 0);
    setFinishBonus(bonus);
    setScore(s => s + bonus);
    playSound('fanfare', soundEnabled);
  }, [soundEnabled, elapsed, mistakes]);

  const rewardEntry = useCallback((e: CrosswordEntry) => {
    const raw = rawById.current.get(e.id);
    const exp = Math.max(1, calcEngineExp(getKotobaBaseExp(raw || { word: e.word }), 'arcade'));
    const gold = 5;
    if (onCompleteStudyItem) {
      onCompleteStudyItem('kotoba', exp, gold, e.id, 1, 1, undefined, { source: 'arcade_crossword', ref: e.id });
    } else {
      onRewardPlayer?.(exp, gold, { source: 'arcade_crossword', ref: e.id });
    }
  }, [onCompleteStudyItem, onRewardPlayer]);

  /** Periksa papan setelah perubahan: kata baru yang benar, atau kata aktif yang salah. */
  const applyFilled = useCallback((next: Record<string, string>, nextRevealed: Set<string>) => {
    if (!puzzle || !active) return;
    setFilled(next);
    const newly = puzzle.entries.filter(e => !solved.has(entryKey(e)) && isEntrySolved(e, next));
    if (newly.length > 0) {
      const nextSolved = new Set(solved);
      newly.forEach(e => nextSolved.add(entryKey(e)));
      setSolved(nextSolved);
      setScore(s => s + newly.reduce((sum, e) => sum + wordPoints(e), 0));
      newly.forEach(rewardEntry);
      playSound('correct', soundEnabled);
      if (nextSolved.size === puzzle.entries.length) {
        finish(puzzle, { gaveUp: false });
        return;
      }
      if (nextSolved.has(entryKey(active))) {
        // Lompat ke kata berikutnya yang belum terjawab.
        const n = puzzle.entries.length;
        for (let i = 1; i <= n; i++) {
          const idx = (activeIdx + i) % n;
          if (!nextSolved.has(entryKey(puzzle.entries[idx]))) { setActiveIdx(idx); break; }
        }
      }
      return;
    }
    if (isEntryFilled(active, next) && !isEntrySolved(active, next)) {
      playSound('wrong', soundEnabled);
      setMistakes(m => m + 1);
      setScore(s => Math.max(0, s - WRONG_PENALTY));
      const key = entryKey(active);
      setWrongFlash(key);
      const lockedNow = new Set(locked);
      nextRevealed.forEach(k => lockedNow.add(k));
      setTimeout(() => {
        setFilled(prev => {
          const copy = { ...prev };
          for (const k of entryCells(active)) if (!lockedNow.has(k)) delete copy[k];
          return copy;
        });
        setWrongFlash(w => (w === key ? null : w));
      }, 500);
    }
  }, [puzzle, active, activeIdx, solved, locked, rewardEntry, finish, soundEnabled]);

  const handleKana = (ch: string) => {
    if (!active || wrongFlash || gameState !== 'playing') return;
    const target = entryCells(active).find(k => !locked.has(k) && !filled[k]);
    if (!target) return;
    playSound('click', soundEnabled);
    applyFilled({ ...filled, [target]: ch }, revealed);
  };

  const handleBackspace = useCallback(() => {
    if (!active || wrongFlash) return;
    const cells = entryCells(active);
    for (let i = cells.length - 1; i >= 0; i--) {
      const k = cells[i];
      if (!locked.has(k) && filled[k]) {
        const copy = { ...filled };
        delete copy[k];
        setFilled(copy);
        return;
      }
    }
  }, [active, wrongFlash, locked, filled]);

  const handleHint = () => {
    if (!active || !puzzle || wrongFlash || hintsUsed >= MAX_HINTS) return;
    const cells = entryCells(active);
    const idx = cells.findIndex((k, i) => !locked.has(k) && filled[k] !== active.chars[i]);
    if (idx < 0) return;
    const k = cells[idx];
    playSound('click', soundEnabled);
    setHintsUsed(h => h + 1);
    setScore(s => Math.max(0, s - HINT_PENALTY));
    const nextRevealed = new Set(revealed).add(k);
    setRevealed(nextRevealed);
    // Sel kosong lain yang terisi salah tidak disentuh; hanya sel petunjuk yang dipasang.
    applyFilled({ ...filled, [k]: active.chars[idx] }, nextRevealed);
  };

  const handleGiveUp = () => {
    if (!puzzle) return;
    finish(puzzle, { gaveUp: true });
  };

  const handleCellTap = (r: number, c: number) => {
    if (!puzzle) return;
    const k = cellKey(r, c);
    const owners = puzzle.entries.map((e, i) => ({ e, i })).filter(({ e }) => entryCells(e).includes(k));
    if (owners.length === 0) return;
    playSound('click', soundEnabled);
    if (owners.length > 1 && owners.some(o => o.i === activeIdx)) {
      setActiveIdx(owners.find(o => o.i !== activeIdx)!.i);
    } else {
      const sameDir = owners.find(o => o.e.dir === active?.dir);
      setActiveIdx((sameDir ?? owners[0]).i);
    }
  };

  const stepEntry = (delta: number) => {
    if (!puzzle) return;
    const n = puzzle.entries.length;
    playSound('click', soundEnabled);
    setActiveIdx(i => (i + delta + n) % n);
  };

  // Keyboard: Escape menutup, Backspace menghapus.
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
      else if (e.key === 'Backspace' && gameState === 'playing') { e.preventDefault(); handleBackspace(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, handleClose, handleBackspace, gameState]);

  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  const maxScore = puzzle ? puzzle.entries.reduce((sum, e) => sum + wordPoints(e), 0) + 400 : 1;
  const rankInfo = useMemo(() => {
    if (gaveUp) return { rank: '-', title: 'Menyerah', color: 'text-text-muted border-border-subtle bg-surface-inset' };
    const ratio = score / maxScore;
    if (ratio >= 0.95) return { rank: 'S', title: 'Master TTS', color: 'text-gold border-border-subtle bg-gold/10' };
    if (ratio >= 0.8) return { rank: 'A', title: 'Penyilang Ulung', color: 'text-emerald-800 dark:text-emerald-400 border-border-subtle bg-emerald-500/10' };
    if (ratio >= 0.6) return { rank: 'B', title: 'Pemecah Teka-teki', color: 'text-blue-700 dark:text-blue-400 border-border-subtle bg-blue-500/10' };
    return { rank: 'C', title: 'Pemanasan', color: 'text-text-muted border-border-subtle bg-surface-inset' };
  }, [score, maxScore, gaveUp]);

  if (!isOpen) return null;

  const across = puzzle?.entries.map((e, i) => ({ e, i })).filter(x => x.e.dir === 'across') ?? [];
  const down = puzzle?.entries.map((e, i) => ({ e, i })).filter(x => x.e.dir === 'down') ?? [];

  const renderGrid = () => {
    if (!puzzle) return null;
    const rows = [];
    for (let r = 0; r < puzzle.rows; r++) {
      for (let c = 0; c < puzzle.cols; c++) {
        const k = cellKey(r, c);
        const sol = puzzle.solution[k];
        if (!sol) {
          rows.push(<div key={k} aria-hidden="true" />);
          continue;
        }
        const num = puzzle.numbers[k];
        const isActive = activeCells.has(k);
        const isLocked = locked.has(k);
        const isWrong = wrongFlash && active && entryKey(active) === wrongFlash && isActive && !isLocked;
        const value = filled[k];
        let tone = 'bg-surface-elevated border-border-subtle text-text-primary';
        if (isLocked) tone = 'bg-emerald-500/15 border-emerald-600/50 text-emerald-800 dark:text-emerald-300';
        if (isActive) tone = isLocked ? 'bg-emerald-500/25 border-gold text-emerald-800 dark:text-emerald-300' : 'bg-gold/15 border-gold text-text-primary';
        if (isWrong) tone = 'bg-crimson/20 border-crimson text-crimson animate-pulse';
        if (gaveUp && !isLocked) tone = 'bg-surface-inset border-border-subtle text-text-secondary';
        rows.push(
          <button
            key={k}
            type="button"
            onClick={() => handleCellTap(r, c)}
            disabled={gameState !== 'playing'}
            aria-label={`Sel ${r + 1},${c + 1}${value ? ` berisi ${value}` : ''}`}
            className={`relative aspect-square rounded-md border font-japanese font-bold flex items-center justify-center leading-none transition-colors ${tone}`}
            style={{ fontSize: `min(1.25rem, ${(55 / puzzle.cols).toFixed(2)}cqw)` }}
          >
            {num !== undefined && (
              <span className="absolute top-0 left-0.5 text-[8px] sm:text-[9px] font-mono font-bold text-text-muted leading-none pt-0.5">
                {num}
              </span>
            )}
            <span>{value ?? ''}</span>
          </button>
        );
      }
    }
    return (
      <div
        className="grid gap-[3px] mx-auto w-full"
        style={{
          gridTemplateColumns: `repeat(${puzzle.cols}, minmax(0, 1fr))`,
          maxWidth: `${Math.min(40 * puzzle.cols, 460)}px`,
          containerType: 'inline-size',
        }}
      >
        {rows}
      </div>
    );
  };

  const renderClues = (title: string, icon: React.ReactNode, items: { e: CrosswordEntry; i: number }[]) => (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-text-muted font-bold">
        {icon}
        <span>{title}</span>
      </div>
      {items.map(({ e, i }) => {
        const isSolved = solved.has(entryKey(e));
        return (
          <button
            key={entryKey(e)}
            type="button"
            onClick={() => { playSound('click', soundEnabled); setActiveIdx(i); }}
            disabled={gameState !== 'playing'}
            className={`w-full text-left px-2.5 py-1.5 rounded-xl border text-xs flex items-start gap-2 transition-colors ${
              i === activeIdx && gameState === 'playing'
                ? 'border-gold bg-gold/10 text-text-primary'
                : 'border-border-subtle bg-surface-card text-text-secondary hover:text-text-primary'
            }`}
          >
            <span className="font-mono font-bold text-gold shrink-0 w-5">{e.number}</span>
            <span className={`flex-1 ${isSolved ? 'line-through opacity-60' : ''}`}>
              {e.clue} <span className="font-mono text-text-muted">({e.chars.length})</span>
            </span>
            {(isSolved || gameState === 'finished') && (
              <span className="font-japanese text-text-primary shrink-0">{e.word}</span>
            )}
          </button>
        );
      })}
    </div>
  );

  return (
    <ViewportPortal>
      <div className="fixed inset-0 z-[100] flex flex-col justify-end sm:justify-center items-center p-0 sm:p-4 bg-black/85 animate-fade-in overflow-y-auto overscroll-contain">
        <div className="fixed inset-0" onClick={handleClose} aria-hidden="true" />

        <div
          role="dialog"
          aria-modal="true"
          aria-label="TTS Kana"
          className="relative z-10 w-full h-[100dvh] sm:h-auto sm:max-h-[92dvh] sm:my-auto sm:max-w-2xl bg-surface-card border-0 sm:border border-border-subtle rounded-none sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col"
          onClick={e => e.stopPropagation()}
        >
          <div className="skeuo-grain" />

          {/* TOP BAR */}
          <div className="relative z-[2] flex items-center justify-between p-4 sm:p-5 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-5 border-b border-border-subtle bg-surface-inset shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-surface-inset border border-border-subtle flex items-center justify-center shadow-inner">
                <Grid2x2 className="w-5 h-5 text-gold" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-text-muted font-bold">Teka-Teki Silang</span>
                  <span className="text-[10px] text-text-muted font-mono">• Kana</span>
                </div>
                <h2 className="text-base sm:text-lg font-bold text-text-primary font-heading">TTS Kana</h2>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Tutup"
              className="btn-physical-secondary w-8 h-8 rounded-full flex items-center justify-center transition-all p-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 1. LOBBY */}
          {gameState === 'ready' && (
            <div className="relative z-[2] flex-1 flex flex-col overflow-hidden min-h-0">
              <div className="flex-1 p-5 sm:p-6 space-y-6 overflow-y-auto overscroll-contain custom-scrollbar">
                <div className="text-center space-y-2 py-3">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-text-muted font-semibold block">
                    Mendatar & Menurun · Bacaan Kana
                  </span>
                  <h3 className="text-xl sm:text-2xl font-bold font-heading text-text-primary">
                    Isi Kotak dengan Bacaan Katanya!
                  </h3>
                  <p className="text-xs sm:text-sm text-text-secondary max-w-md mx-auto leading-relaxed">
                    Setiap petunjuk adalah arti kata dalam bahasa Indonesia. Pilih kotak, lalu ketuk kana untuk mengisi bacaannya
                    (katakana ditulis dengan hiragana). Huruf yang bersilangan dipakai bersama oleh dua kata.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <span className="rpg-badge">+{50}–{190} poin/kata</span>
                    <span className="rpg-badge">Salah −{WRONG_PENALTY}</span>
                    <span className="rpg-badge">Petunjuk −{HINT_PENALTY} (maks {MAX_HINTS})</span>
                  </div>
                </div>

                {/* Ukuran */}
                <div className="space-y-2">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-text-muted font-bold block">Ukuran Teka-teki</span>
                  <div className="grid grid-cols-3 gap-2">
                    {SIZE_OPTIONS.map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => { playSound('click', soundEnabled); setSizeId(opt.id); setGenError(null); }}
                        className={`p-3 rounded-2xl border text-center transition-all ${
                          sizeId === opt.id
                            ? 'border-gold bg-gold/10 text-text-primary'
                            : 'border-border-subtle bg-surface-inset text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        <span className="text-sm font-bold font-heading block">{opt.label}</span>
                        <span className="text-[10px] font-mono text-text-muted">{opt.words} kata</span>
                      </button>
                    ))}
                  </div>
                </div>

                <ArcadeSourceSelector<LevelFilter>
                  sourceType={sourceType}
                  onSourceTypeChange={t => { setSourceType(t); setGenError(null); }}
                  selectedLevel={selectedLevel}
                  onSelectLevel={l => { setSelectedLevel(l); setGenError(null); }}
                  selectedBookId={selectedBookId}
                  onSelectBookId={b => { setSelectedBookId(b); setGenError(null); }}
                  userDecks={userDecks}
                  selectedDeckId={activeDeck?.id}
                  onSelectDeckId={setSelectedDeckId}
                  levelOptions={LEVEL_OPTIONS}
                  mode="kotoba"
                  challengeDurationText="Tanpa Batas Waktu"
                  soundEnabled={soundEnabled}
                />

                {!canStart && (
                  <p className="text-xs text-crimson text-center">
                    Sumber ini hanya punya {candidates.length} kata yang cocok untuk TTS (minimal {MIN_CANDIDATES}).
                  </p>
                )}
                {genError && <p className="text-xs text-crimson text-center">{genError}</p>}
              </div>

              <div className="p-4 sm:p-5 border-t border-border-subtle bg-surface-inset shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-5">
                <button
                  type="button"
                  onClick={handleStart}
                  disabled={!canStart}
                  className="w-full btn-physical-primary disabled:opacity-50 disabled:cursor-not-allowed py-3.5 rounded-2xl text-sm font-bold font-heading flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Grid2x2 className="w-4 h-4" />
                  <span>Mulai TTS ({size.label})</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* 2. PLAYING */}
          {gameState === 'playing' && puzzle && active && (
            // Layar pendek (landscape): seluruh area main digulir sebagai satu kolom agar kisi tidak terjepit.
            <div className="relative z-[2] flex-1 flex flex-col overflow-hidden min-h-0 [@media(max-height:560px)]:block [@media(max-height:560px)]:overflow-y-auto [@media(max-height:560px)]:overscroll-contain">
              <div className="flex-1 p-3 sm:p-5 space-y-3 overflow-y-auto overscroll-contain custom-scrollbar min-h-0 [@media(max-height:560px)]:overflow-visible">
                {/* STATUS */}
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-surface-inset border border-border-subtle shadow-inner text-xs font-mono">
                  <span className="flex items-center gap-1.5 text-text-primary font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    {solved.size}/{puzzle.entries.length}
                  </span>
                  <span className="text-gold font-bold">{score} PTS</span>
                  <span className="text-text-muted">Salah {mistakes}</span>
                  <span className="flex items-center gap-1 text-text-primary font-bold">
                    <Clock className="w-3.5 h-3.5" />
                    {mmss(elapsed)}
                  </span>
                </div>

                {/* GRID */}
                <div className="p-2 sm:p-3 rounded-2xl bg-surface-inset border border-dashed border-border-subtle">
                  {renderGrid()}
                </div>

                {/* CLUE LIST */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {renderClues('Mendatar', <ArrowRight className="w-3 h-3" />, across)}
                  {renderClues('Menurun', <ArrowDown className="w-3 h-3" />, down)}
                </div>
              </div>

              {/* INPUT DOCK */}
              <div className="p-3 sm:p-4 border-t border-border-subtle bg-surface-inset shrink-0 space-y-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-4">
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => stepEntry(-1)} aria-label="Petunjuk sebelumnya" className="btn-physical-secondary w-8 h-8 rounded-xl flex items-center justify-center p-0 shrink-0">
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="flex-1 min-w-0 text-center">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-text-muted font-bold">
                      {active.number} {active.dir === 'across' ? 'Mendatar' : 'Menurun'} · {active.chars.length} kana
                    </div>
                    <div className="text-sm font-bold font-heading text-text-primary truncate">{active.clue}</div>
                  </div>
                  <button type="button" onClick={() => stepEntry(1)} aria-label="Petunjuk berikutnya" className="btn-physical-secondary w-8 h-8 rounded-xl flex items-center justify-center p-0 shrink-0">
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                  {bank.map(ch => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => handleKana(ch)}
                      disabled={Boolean(wrongFlash) || solved.has(entryKey(active))}
                      className="btn-physical-secondary py-2 rounded-xl text-lg font-japanese font-bold text-text-primary disabled:opacity-40"
                    >
                      {ch}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <button type="button" onClick={handleBackspace} className="flex-1 btn-physical-secondary py-2 rounded-xl text-xs font-bold font-heading flex items-center justify-center gap-1.5">
                    <Delete className="w-4 h-4" />
                    <span>Hapus</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleHint}
                    disabled={hintsUsed >= MAX_HINTS || solved.has(entryKey(active))}
                    className="flex-1 btn-physical-secondary py-2 rounded-xl text-xs font-bold font-heading flex items-center justify-center gap-1.5 disabled:opacity-40"
                  >
                    <Lightbulb className="w-4 h-4 text-gold" />
                    <span>Petunjuk ({MAX_HINTS - hintsUsed})</span>
                  </button>
                  <button type="button" onClick={handleGiveUp} className="btn-physical-secondary px-3 py-2 rounded-xl text-xs font-bold font-heading flex items-center justify-center gap-1.5 text-crimson">
                    <Flag className="w-4 h-4" />
                    <span>Menyerah</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 3. FINISHED */}
          {gameState === 'finished' && puzzle && (
            <div className="relative z-[2] flex-1 p-4 sm:p-6 space-y-4 overflow-y-auto overscroll-contain custom-scrollbar min-h-0 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:pb-6">
              <div className="p-5 rounded-3xl bg-surface-card panel-stitched border border-border-subtle shadow-md space-y-4 relative overflow-hidden">
                <div className="skeuo-grain" />
                <div className="relative z-[2] flex items-center justify-between gap-4">
                  <div className="space-y-1">
                    <span className="text-xs text-text-secondary font-mono flex items-center gap-1.5">
                      <Trophy className="w-3.5 h-3.5 text-gold" />
                      {gaveUp ? 'Teka-teki dibuka' : 'Teka-teki selesai!'}
                    </span>
                    <div className="flex items-baseline gap-2">
                      <span className="text-4xl sm:text-5xl font-black font-mono text-gold">{score}</span>
                      <span className="text-sm font-bold text-text-secondary font-heading">PTS</span>
                    </div>
                    <div className="text-xs text-text-muted font-mono flex flex-wrap gap-x-2">
                      <span>{solved.size}/{puzzle.entries.length} kata</span>
                      <span>• Waktu {mmss(elapsed)}</span>
                      <span>• Salah {mistakes}</span>
                      <span>• Petunjuk {hintsUsed}</span>
                    </div>
                    {finishBonus > 0 && <div className="text-xs font-mono text-emerald-700 dark:text-emerald-400">Bonus selesai +{finishBonus}</div>}
                  </div>
                  <div className={`px-4 py-3 rounded-2xl border text-center ${rankInfo.color} shadow-sm shrink-0`}>
                    <div className="text-2xl font-black font-mono tracking-wider">{rankInfo.rank}</div>
                    <div className="text-[11px] font-bold font-heading whitespace-nowrap mt-0.5">{rankInfo.title}</div>
                  </div>
                </div>
                <div className="relative z-[2] p-3 rounded-2xl bg-surface-inset border border-dashed border-border-subtle flex items-center justify-between text-xs font-mono">
                  <span className="text-text-muted">Sumber:</span>
                  <span className="text-text-primary font-bold">{activeSourceLabel}</span>
                </div>
              </div>

              <div className="p-2 sm:p-3 rounded-2xl bg-surface-inset border border-dashed border-border-subtle">
                {renderGrid()}
              </div>

              {/* Kosakata yang dipakai */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-mono uppercase tracking-wider text-text-muted font-bold block">Kosakata Teka-teki</span>
                {puzzle.entries.map(e => (
                  <div key={entryKey(e)} className="flex items-center gap-2 px-3 py-2 rounded-xl border border-border-subtle bg-surface-card text-xs">
                    <span className="font-mono font-bold text-gold w-10 shrink-0">{e.number}{e.dir === 'across' ? '→' : '↓'}</span>
                    <span className="font-japanese font-bold text-text-primary">{e.word}</span>
                    <span className="font-japanese text-text-muted">{e.answer}</span>
                    <span className="flex-1 text-text-secondary truncate">{e.clue}</span>
                    <button type="button" onClick={() => speakJapanese(e.word)} aria-label={`Dengarkan ${e.word}`} className="btn-physical-secondary p-1.5 rounded-lg shrink-0">
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="space-y-2.5 pt-1">
                <div className="flex items-center gap-2.5">
                  <button type="button" onClick={handleStart} className="flex-1 btn-physical-primary py-3 rounded-2xl text-xs sm:text-sm font-bold font-heading flex items-center justify-center gap-2 cursor-pointer">
                    <RotateCcw className="w-4 h-4" />
                    <span>TTS Baru</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { playSound('click', soundEnabled); setGameState('ready'); }}
                    className="flex-1 btn-physical-secondary py-3 rounded-2xl text-xs sm:text-sm font-bold font-heading flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Layers className="w-4 h-4" />
                    <span>Ganti Sumber</span>
                  </button>
                </div>
                <button type="button" onClick={handleClose} className="w-full btn btn-secondary py-2.5 rounded-xl text-xs font-heading cursor-pointer text-text-secondary hover:text-text-primary">
                  Kembali ke Arena
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </ViewportPortal>
  );
};
