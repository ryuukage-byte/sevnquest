// ==============================================================================
// ISI RUMPANG DOKKAI (穴埋め) — dipakai Arena Arcade (varian 'arcade') dan Dungeon (varian 'dungeon').
//  - Kalimat Rumpang: 1 kalimat utuh dari bacaan, 4 kata di tengah hilang, seret 4 kata ke tempatnya.
//  - Dokkai Rumpang : 1 bacaan dilubangi beberapa kata, seret kata dari bank (ada pengecoh).
// Tanpa batas waktu: yang dinilai ketepatan, bukan kecepatan.
// ==============================================================================

import React, { useMemo, useRef, useState } from 'react';
import {
  X, Check, RotateCcw, ArrowRight, Volume2, Trophy, BookOpenCheck, TextCursorInput, Swords, Layers, Eye, EyeOff,
} from 'lucide-react';
import { ViewportPortal } from '../ui/ViewportPortal';
import { ClozeBoard } from './ClozeBoard';
import { playSound, speakJapanese } from '../../utils/audio';
import { useAccess } from '../../state/entitlement';
import type { RewardHandler, RewardMeta } from '../../engine/reward/types';
import {
  countAvailable, pickDokkaiExercises, pickSentenceExercises, type ClozeLevelFilter,
} from '../../engine/cloze/builder';
import { emptyPlacements, gradePlacements, isComplete } from '../../engine/cloze/board';
import type { ClozeExercise, ClozeGrade, ClozeKind, ClozePlacements } from '../../engine/cloze/types';

export type ClozeVariant = 'arcade' | 'dungeon';

const FURIGANA_KEY = 'sq_cloze_furigana';

interface Props {
  variant: ClozeVariant;
  initialKind?: ClozeKind;
  onClose: () => void;
  soundEnabled?: boolean;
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

const LEVELS: { id: ClozeLevelFilter; label: string }[] = [
  { id: 'ALL', label: 'Semua level' },
  { id: 'N5_N4', label: 'N5 & N4' },
  { id: 'N3', label: 'N3' },
  { id: 'N2', label: 'N2' },
  { id: 'N1', label: 'N1' },
];

const KINDS: Record<ClozeKind, { label: string; jp: string; desc: string; rounds: number; icon: React.ComponentType<{ className?: string }> }> = {
  sentence: {
    label: 'Kalimat Rumpang',
    jp: '文の穴埋め',
    desc: 'Satu kalimat utuh, 4 kata di tengahnya hilang. Seret 4 kata yang tersedia ke tempat yang benar.',
    rounds: 5,
    icon: TextCursorInput,
  },
  dokkai: {
    label: 'Dokkai Rumpang',
    jp: '読解の穴埋め',
    desc: 'Satu bacaan dokkai dilubangi beberapa kata. Isi dari bank kata, awas ada pengecoh.',
    rounds: 3,
    icon: BookOpenCheck,
  },
};

/** Hadiah: per rumpang benar + bonus ronde sempurna; dungeon sedikit lebih besar. */
export function clozeReward(variant: ClozeVariant, correct: number, perfectRounds: number): { exp: number; gold: number } {
  const mult = variant === 'dungeon' ? 1.5 : 1;
  const exp = Math.round((correct * 5 + perfectRounds * 10) * mult);
  return { exp, gold: Math.round(exp / 2) };
}

function rankOf(ratio: number): { rank: string; title: string; jp: string } {
  if (ratio >= 0.95) return { rank: 'SS', title: 'Pengisi Sempurna', jp: '穴埋めの達人' };
  if (ratio >= 0.8) return { rank: 'S', title: 'Penyusun Cermat', jp: '読み解く人' };
  if (ratio >= 0.6) return { rank: 'A', title: 'Pembaca Tekun', jp: '努力家' };
  if (ratio >= 0.4) return { rank: 'B', title: 'Murid Rajin', jp: '修行中' };
  return { rank: 'C', title: 'Langkah Awal', jp: '初めの一歩' };
}

const plainText = (ex: ClozeExercise) => ex.segments.map(s => s.text).join('');

interface RoundRecord { exercise: ClozeExercise; grade: ClozeGrade }

export const ClozeSessionModal: React.FC<Props> = ({
  variant, initialKind = 'sentence', onClose, soundEnabled = true, onRewardPlayer, onCompleteStudyItem,
}) => {
  const { guardLevel } = useAccess();
  const [phase, setPhase] = useState<'setup' | 'playing' | 'finished'>('setup');
  const [kind, setKind] = useState<ClozeKind>(initialKind);
  const [level, setLevel] = useState<ClozeLevelFilter>('ALL');
  const [rounds, setRounds] = useState<ClozeExercise[]>([]);
  const [roundIdx, setRoundIdx] = useState(0);
  const [placements, setPlacements] = useState<ClozePlacements>([]);
  const [grade, setGrade] = useState<ClozeGrade | null>(null);
  const [records, setRecords] = useState<RoundRecord[]>([]);
  const [claimed, setClaimed] = useState(false);
  const runKey = useRef('');
  // Furigana: pilihan pemain disimpan; bawaan aktif supaya pemula tidak terhambat.
  const [furigana, setFurigana] = useState<boolean>(() => {
    try { return window.localStorage.getItem(FURIGANA_KEY) !== '0'; } catch { return true; }
  });
  const toggleFurigana = () => {
    tick();
    setFurigana(v => {
      try { window.localStorage.setItem(FURIGANA_KEY, v ? '0' : '1'); } catch { /* abaikan */ }
      return !v;
    });
  };
  const tick = () => playSound('click', soundEnabled);

  const available = useMemo(() => countAvailable(kind), [kind]);
  const noContent = available[level] === 0;

  const start = () => {
    if (!guardLevel(level, variant === 'dungeon' ? 'Dungeon Isi Rumpang' : 'Isi Rumpang Dokkai')) return;
    const seed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
    const count = KINDS[kind].rounds;
    const picked = kind === 'sentence' ? pickSentenceExercises({ count, seed, level }) : pickDokkaiExercises({ count, seed, level });
    if (picked.length === 0) return;
    runKey.current = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    playSound('start_game', soundEnabled);
    setRounds(picked);
    setRoundIdx(0);
    setPlacements(emptyPlacements(picked[0]));
    setGrade(null);
    setRecords([]);
    setClaimed(false);
    setPhase('playing');
  };

  const current = rounds[roundIdx];

  const check = () => {
    if (!current || grade || !isComplete(placements)) return;
    const g = gradePlacements(current, placements);
    setGrade(g);
    setRecords(prev => [...prev, { exercise: current, grade: g }]);
    playSound(g.perfect ? 'correct' : 'wrong', soundEnabled);
  };

  const next = () => {
    if (roundIdx + 1 >= rounds.length) { setPhase('finished'); playSound('level_up', soundEnabled); return; }
    const n = roundIdx + 1;
    setRoundIdx(n);
    setPlacements(emptyPlacements(rounds[n]));
    setGrade(null);
  };

  const totals = useMemo(() => {
    const correct = records.reduce((a, r) => a + r.grade.correct, 0);
    const total = records.reduce((a, r) => a + r.grade.total, 0);
    const perfectRounds = records.filter(r => r.grade.perfect).length;
    return { correct, total, perfectRounds, ...clozeReward(variant, correct, perfectRounds) };
  }, [records, variant]);

  const claim = () => {
    if (claimed) return;
    setClaimed(true);
    const meta: RewardMeta = {
      source: variant === 'dungeon' ? 'dungeon_cloze' : 'arcade_cloze',
      ref: `cloze_${kind}`,
      eventKey: `cloze:${runKey.current}`,
    };
    if (onCompleteStudyItem) {
      // 'tryOuts' = agregat sesi (seperti Star Rush): tidak membuat catatan mastery untuk ID sesi.
      onCompleteStudyItem('tryOuts', totals.exp, totals.gold, `cloze_${kind}`, totals.correct, totals.total, 'quiz', meta);
    } else {
      onRewardPlayer?.(totals.exp, totals.gold, meta);
    }
  };

  const TitleIcon = variant === 'dungeon' ? Swords : Layers;
  const heading = variant === 'dungeon' ? 'Dungeon Gua Rumpang' : 'Isi Rumpang Dokkai';

  return (
    <ViewportPortal>
      <div className="fixed inset-0 z-[100] overflow-y-auto overscroll-contain bg-black/80 animate-fade-in p-3 sm:p-4 flex" role="dialog" aria-modal="true" aria-label={heading}>
        <div className="relative my-auto mx-auto w-full max-w-3xl max-h-[94dvh] flex flex-col overflow-hidden rounded-3xl bg-surface-card border border-border-primary shadow-2xl">
          <div className="skeuo-grain" />
          {/* HEADER */}
          <div className="relative z-[2] p-4 sm:px-6 border-b border-border-subtle flex items-center justify-between gap-3 bg-surface-elevated/70">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-2xl bg-surface-inset border border-border-subtle flex items-center justify-center text-gold shadow-inner shrink-0">
                <TitleIcon className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-heading font-bold text-base sm:text-lg text-text-primary leading-tight truncate">{heading}</h3>
                {phase === 'playing' && current ? (
                  <div className="flex items-center gap-2 mt-1.5">
                    <div className="flex items-center gap-1 flex-1 max-w-[180px]" aria-label={`Soal ${roundIdx + 1} dari ${rounds.length}`}>
                      {rounds.map((_, i) => (
                        <span key={i} className={`cloze-stitch ${i < records.length ? 'is-done' : i === roundIdx ? 'is-now' : ''}`} />
                      ))}
                    </div>
                    <span className="text-[11px] font-mono font-bold text-text-muted whitespace-nowrap">{roundIdx + 1}/{rounds.length}</span>
                  </div>
                ) : (
                  <p className="text-xs text-text-secondary truncate">穴埋め · seret kata ke tempatnya</p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={toggleFurigana}
              aria-pressed={furigana}
              title="Tampilkan / sembunyikan furigana"
              aria-label="Furigana"
              className={`ui-chip px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold font-heading flex items-center gap-1.5 cursor-pointer shrink-0 ${furigana ? 'is-active' : ''}`}
            >
              {furigana ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
              <span className="hidden sm:inline">Furigana</span>
            </button>
            <button type="button" onClick={onClose} aria-label="Tutup" className="btn-physical-secondary w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer p-0 shrink-0">
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* ISI (digulir di dalam modal) */}
          <div className={`relative z-[2] flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 ${phase === 'playing' ? 'pb-0 sm:pb-0' : ''}`}>
            {phase === 'setup' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(Object.keys(KINDS) as ClozeKind[]).map(k => {
                    const Icon = KINDS[k].icon;
                    const on = kind === k;
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => { tick(); setKind(k); }}
                        className={`text-left p-4 rounded-2xl border transition-colors cursor-pointer panel ${on ? 'border-gold bg-surface-elevated' : 'border-border-subtle bg-surface-inset hover:border-border-primary'}`}
                      >
                        <div className="flex items-center gap-2 mb-1.5">
                          <Icon className={`w-5 h-5 ${on ? 'text-gold' : 'text-text-muted'}`} />
                          <span className="font-heading font-bold text-text-primary">{KINDS[k].label}</span>
                          <span className="text-[10px] font-mono font-bold text-text-muted" lang="ja">{KINDS[k].jp}</span>
                        </div>
                        <p className="text-xs text-text-secondary leading-relaxed">{KINDS[k].desc}</p>
                        <p className="text-[11px] font-mono font-bold text-gold mt-2">{KINDS[k].rounds} soal per sesi</p>
                      </button>
                    );
                  })}
                </div>

                <div>
                  <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-text-muted mb-2">Level</div>
                  <div className="flex flex-wrap gap-2">
                    {LEVELS.map(l => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => { tick(); setLevel(l.id); }}
                        className={`ui-chip px-3 py-1.5 rounded-xl border text-xs font-bold font-heading cursor-pointer ${level === l.id ? 'border-gold text-gold bg-surface-elevated' : 'border-border-subtle text-text-secondary bg-surface-inset'}`}
                      >
                        {l.label} <span className="font-mono text-text-muted">({available[l.id]})</span>
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={start}
                  disabled={noContent}
                  className="w-full btn-physical-primary py-3 rounded-2xl font-bold font-heading text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {noContent ? 'Belum ada soal untuk level ini' : 'Mulai'}
                </button>
              </div>
            )}

            {phase === 'playing' && current && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="rpg-badge-reward shrink-0">{current.level}</span>
                    <span className="text-[11px] font-mono font-bold text-text-muted truncate">{current.kind === 'dokkai' ? current.title : current.sourceLabel}</span>
                  </div>
                  <span className="rpg-badge shrink-0">{placements.filter(Boolean).length}/{current.answers.length} terisi</span>
                </div>

                <ClozeBoard exercise={current} placements={placements} onChange={setPlacements} grade={grade} onTick={tick} furigana={furigana} />

              </div>
            )}

            {phase === 'finished' && (
              <div className="space-y-5">
                {(() => {
                  const r = rankOf(totals.total ? totals.correct / totals.total : 0);
                  return (
                    <div className="panel panel-stitched p-5 rounded-3xl bg-surface-inset border border-border-subtle text-center space-y-1.5 relative overflow-hidden">
                      <Trophy className="w-8 h-8 text-gold mx-auto" />
                      <div className="font-heading font-black text-4xl text-gold">{r.rank}</div>
                      <div className="font-heading font-bold text-text-primary">{r.title} <span className="text-text-muted font-jp text-sm" lang="ja">{r.jp}</span></div>
                      <div className="text-xs text-text-secondary font-mono">{totals.correct}/{totals.total} rumpang tepat · {totals.perfectRounds}/{records.length} soal sempurna</div>
                    </div>
                  );
                })()}

                <ul className="space-y-2">
                  {records.map((r, i) => (
                    <li key={i} className="p-3 rounded-2xl bg-surface-inset border border-border-subtle">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono font-bold">
                        <span className="text-text-muted truncate">{r.exercise.level} · {r.exercise.kind === 'dokkai' ? r.exercise.title : r.exercise.sourceLabel}</span>
                        <span className={r.grade.perfect ? 'text-state-success' : 'text-state-danger'}>{r.grade.correct}/{r.grade.total}</span>
                      </div>
                      <p lang="ja" className="font-jp text-sm text-text-primary mt-1 line-clamp-3">{plainText(r.exercise)}</p>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-surface-inset border border-border-subtle">
                  <span className="text-xs font-mono font-bold text-gold">+{totals.exp} EXP · +{totals.gold} Gold</span>
                  <button type="button" onClick={claim} disabled={claimed || totals.exp === 0} className="btn-physical-primary px-5 py-2.5 rounded-xl text-xs font-bold font-heading cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
                    {claimed ? 'Hadiah diklaim' : 'Klaim hadiah'}
                  </button>
                </div>

                <div className="flex gap-2">
                  <button type="button" onClick={() => setPhase('setup')} className="btn-physical-secondary flex-1 py-2.5 rounded-xl text-xs font-bold font-heading cursor-pointer">Ganti mode</button>
                  <button type="button" onClick={start} className="btn-physical-primary flex-1 py-2.5 rounded-xl text-xs font-bold font-heading cursor-pointer">Main lagi</button>
                </div>
              </div>
            )}
          </div>
          {phase === 'playing' && current && (
            <div className="relative z-[2] p-3 sm:px-6 border-t border-border-subtle bg-surface-elevated/70 space-y-2">
              {grade && (
                <div className={`p-3 rounded-2xl border text-sm font-bold ${grade.perfect ? 'border-state-success bg-state-success/10 text-state-success' : 'border-state-danger bg-state-danger/10 text-state-danger'}`}>
                  {grade.perfect ? 'Sempurna! Semua rumpang tepat.' : `${grade.correct} dari ${grade.total} rumpang tepat. Jawaban benar ditandai di bawah rumpang yang salah.`}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                  {!grade ? (
                    <>
                      <button type="button" onClick={() => { tick(); setPlacements(emptyPlacements(current)); }} className="btn-physical-secondary px-4 py-2.5 rounded-xl text-xs font-bold font-heading flex items-center gap-1.5 cursor-pointer">
                        <RotateCcw className="w-4 h-4" /> Ulangi
                      </button>
                      <button type="button" onClick={check} disabled={!isComplete(placements)} className="btn-physical-primary flex-1 sm:flex-none px-6 py-2.5 rounded-xl text-xs font-bold font-heading flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
                        <Check className="w-4 h-4" /> Periksa
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" onClick={() => void speakJapanese(plainText(current))} className="btn-physical-secondary px-4 py-2.5 rounded-xl text-xs font-bold font-heading flex items-center gap-1.5 cursor-pointer">
                        <Volume2 className="w-4 h-4" /> Dengarkan
                      </button>
                      <button type="button" onClick={next} className="btn-physical-primary flex-1 sm:flex-none px-6 py-2.5 rounded-xl text-xs font-bold font-heading flex items-center justify-center gap-1.5 cursor-pointer">
                        {roundIdx + 1 >= rounds.length ? 'Lihat hasil' : 'Soal berikutnya'} <ArrowRight className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
            </div>
          )}
        </div>
      </div>
    </ViewportPortal>
  );
};
