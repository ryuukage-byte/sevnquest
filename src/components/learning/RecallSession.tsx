import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Flame, CheckCircle2, XCircle, Volume2, ArrowRight, Award, BookOpen, Check } from 'lucide-react';
import confetti from 'canvas-confetti';
import type { ItemMasteryRecord, RecallQueueItem } from '../../types/content';
import { playSound, speakJapanese } from '../../utils/audio';
import { calcEngineExp, getEntityBaseExp } from '../../utils/rewards';
import { RubyText } from './RubyText';
import { resolveDokkai } from '../../engine/dokkaiStudy/resolve';
import { CHOUKAI_DATABASE } from '../../data/choukai';
import { KanjiWritingCanvas } from './KanjiWritingCanvas';
import { KotobaWritingPractice } from './KotobaWritingPractice';
import { ChoukaiSentenceRecall } from './ChoukaiSentenceRecall';
import { isChoukaiSentenceId } from '../../engine/choukaiSentence/choukaiSentence';
import { KOTOBA_DATABASE } from '../../data/kotoba';
import { KANJI_DATABASE } from '../../data/kanji';
import { materializePlanQuestion, POOL_LABEL, SKILL_LABEL } from '../../engine/recall/skillQuestions';
import type { RecallPlanKind, RecallPlanQuestion } from '../../engine/recall/plan';

export type RecallSessionKind = RecallPlanKind | 'extra';

export interface RecallSessionProps {
  kind: RecallSessionKind;
  /** Soal yang BELUM dijawab, dibekukan saat sesi dibuka. */
  questions: RecallPlanQuestion[];
  /** Posisi & ukuran di rencana penuh (untuk penomoran "soal 12 / 40"). */
  answeredBefore: number;
  planTotal: number;
  itemMastery: Record<string, ItemMasteryRecord>;
  playerInt: number;
  onUseMp?: (amount: number) => boolean;
  onAnswer: (kind: RecallSessionKind, question: RecallPlanQuestion, isCorrect: boolean) => void;
  onCompleteRecallSession: (
    totalReviewed: number, correctCount: number, expGained: number, goldGained: number,
    opts?: { sessionKey?: string; partial?: boolean; extra?: boolean; weeklyBonus?: { periodKey: string; exp: number; gold: number } }
  ) => void;
  /** Recall Mingguan: periode untuk bonus penyelesaian. */
  weeklyPeriodKey?: string;
  onExit: () => void;
  soundEnabled?: boolean;
  furiganaEnabled?: boolean;
}

const KIND_TITLE: Record<RecallSessionKind, string> = { daily: 'RECALL HARIAN', weekly: 'RECALL MINGGUAN', extra: 'LATIHAN EKSTRA' };
const newSessionKey = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Menjalankan daftar soal Recall satu per satu. Setiap jawaban langsung dicatat lewat `onAnswer`. */
export const RecallSession: React.FC<RecallSessionProps> = ({
  kind, questions, answeredBefore, planTotal, itemMastery, playerInt, onUseMp, onAnswer, onCompleteRecallSession,
  weeklyPeriodKey, onExit, soundEnabled = true, furiganaEnabled = true,
}) => {
  const [index, setIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [isAnswered, setIsAnswered] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [sessionExp, setSessionExp] = useState(0);
  const [hiddenOptions, setHiddenOptions] = useState<number[]>([]);
  const [isFinished, setIsFinished] = useState(false);
  const [reward, setReward] = useState<{ exp: number; gold: number; bonus?: number } | null>(null);

  // Kartu soal dibuat SEKALI per soal (pilihan diacak sekali); mastery yang berubah saat menjawab tidak mengocok ulang.
  const cards = useRef(new Map<string, RecallQueueItem>());
  const cardFor = (q: RecallPlanQuestion): RecallQueueItem => {
    let c = cards.current.get(q.key);
    if (!c) {
      c = materializePlanQuestion(q, q.itemId ? itemMastery[q.itemId] : undefined);
      cards.current.set(q.key, c);
    }
    return c;
  };

  // Sesi yang ditinggalkan di tengah: jawaban sudah tercatat, jadi EXP-nya juga dibayar (tanpa bonus INT).
  const sessionKeyRef = useRef(newSessionKey());
  const progressRef = useRef({ answered: 0, correct: 0, exp: 0, finished: false });
  const onCompleteRef = useRef(onCompleteRecallSession);
  onCompleteRef.current = onCompleteRecallSession;
  useEffect(() => () => {
    const p = progressRef.current;
    if (!p.finished && p.answered > 0 && p.exp > 0) {
      onCompleteRef.current(p.answered, p.correct, p.exp, p.correct * 15, { sessionKey: sessionKeyRef.current, partial: true, extra: kind === 'extra' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const q = questions[index];
  const item = q ? cardFor(q) : undefined;
  const currentQ = item?.sampleQuestion;

  // Susun kalimat: bank kata berurutan tetap (diacak sekali per soal); kata terpakai ditandai lewat id-nya.
  const [selectedWords, setSelectedWords] = useState<{ id: string; word: string }[]>([]);
  const isSentenceBuilder = !!currentQ?.scrambleWords?.length && currentQ.difficultyLevel === 5;
  const wordBank = isSentenceBuilder ? currentQ!.scrambleWords!.map((w, i) => ({ id: `${w}_${i}`, word: w })) : [];
  useEffect(() => { setSelectedWords([]); }, [q?.key]);

  // Engine audio (listening / choukai): putar otomatis saat soal tampil.
  const audioFormat = item?.exerciseFormat === 'listening' || item?.exerciseFormat === 'choukai';
  useEffect(() => {
    if (!audioFormat || !currentQ?.audioPrompt) return;
    const rate = item?.exerciseFormat === 'choukai' ? CHOUKAI_DATABASE[item.itemId]?.speechRate : undefined;
    speakJapanese(currentQ.audioPrompt, rate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q?.key, audioFormat]);

  if (!q || !item) return null;
  const total = questions.length;
  const isLast = index >= total - 1;

  const kotobaForCanvas = item.category === 'kotoba' ? KOTOBA_DATABASE[item.itemId] : undefined;
  const kanjiForCanvas = item.category === 'kanji' ? KANJI_DATABASE[item.itemId] : undefined;
  const engine = isChoukaiSentenceId(item.itemId) ? 'sentence'
    : item.exerciseFormat === 'canvas' && (kotobaForCanvas || kanjiForCanvas) ? 'canvas' : null;

  const submitResult = (isCorrect: boolean) => {
    if (isAnswered) return;
    setIsAnswered(true);
    progressRef.current.answered += 1;
    if (isCorrect) {
      const kindExp = q.skill === 'sentence' || engine === 'sentence' ? 'sentence' : 'recall';
      const gain = item.itemId ? calcEngineExp(getEntityBaseExp(item.category, item.itemId) ?? 25, kindExp) : calcEngineExp(25, 'recall');
      progressRef.current.correct += 1;
      progressRef.current.exp += gain;
      setCorrectCount(c => c + 1);
      setSessionExp(e => e + gain);
      playSound('correct', soundEnabled);
    } else {
      playSound('wrong', soundEnabled);
    }
    onAnswer(kind, q, isCorrect);
  };

  const handleNext = () => {
    if (!isLast) {
      setIndex(i => i + 1);
      setSelectedOption(null);
      setIsAnswered(false);
      setHiddenOptions([]);
      return;
    }
    setIsFinished(true);
    // Bonus INT hanya saat rencana tuntas (bukan Latihan Ekstra).
    const planDone = kind !== 'extra' && answeredBefore + total >= planTotal;
    const expGained = sessionExp + (planDone ? Math.round(playerInt * 2) : 0);
    const goldGained = correctCount * 15;
    const weeklyBonus = kind === 'weekly' && planDone && weeklyPeriodKey
      ? { periodKey: weeklyPeriodKey, exp: planTotal * 2, gold: planTotal }
      : undefined;
    if (correctCount >= Math.ceil(total * 0.7)) {
      playSound('fanfare', soundEnabled);
      try { confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } }); } catch { /* efek opsional */ }
    }
    setReward({ exp: expGained, gold: goldGained, bonus: weeklyBonus?.exp });
    progressRef.current.finished = true;
    onCompleteRecallSession(total, correctCount, expGained, goldGained, {
      sessionKey: sessionKeyRef.current, extra: kind === 'extra', ...(weeklyBonus ? { weeklyBonus } : {}),
    });
  };

  const handleUse5050 = () => {
    if (!currentQ || hiddenOptions.length > 0 || isAnswered || isSentenceBuilder) return;
    if (onUseMp && !onUseMp(10)) {
      alert('MP tidak cukup untuk Mantra 50/50!');
      return;
    }
    playSound('coin', soundEnabled);
    setHiddenOptions(currentQ.options.map((_, i) => i).filter(i => i !== currentQ.correctIndex).slice(0, 2));
  };

  if (isFinished) {
    const accuracy = total > 0 ? Math.round((correctCount / total) * 100) : 100;
    return (
      <div className="relative overflow-hidden w-full max-w-lg mx-auto p-6 sm:p-8 rounded-3xl panel panel-stitched border border-border-subtle text-center space-y-6 shadow-2xl">
        <div className="skeuo-grain" />
        <div className="relative z-[2] space-y-6">
          <div className="p-4 inline-flex rounded-full bg-gold/15 border border-border-subtle text-gold shadow-xl">
            <Award className="w-12 h-12" />
          </div>
          <div className="space-y-1">
            <span className="text-xs font-bold text-gold uppercase tracking-widest font-mono">{KIND_TITLE[kind]} SELESAI</span>
            <h2 className="text-2xl sm:text-3xl font-bold text-text-primary font-heading">DAYA INGAT DIPERKUAT!</h2>
            <p className="text-xs sm:text-sm text-text-secondary">
              {correctCount} dari {total} soal benar ({accuracy}%).
            </p>
          </div>
          <div className="p-4 rounded-2xl bg-surface-inset border border-dashed border-border-subtle">
            <span className="text-[11px] text-text-muted">Hadiah Sesi</span>
            <p className="text-lg font-bold text-gold font-mono">+{reward?.exp ?? 0} EXP · +{reward?.gold ?? 0} Gold</p>
            {reward?.bonus ? <p className="text-[11px] text-text-secondary mt-1">Bonus Recall Mingguan tuntas: +{reward.bonus} EXP</p> : null}
          </div>
          <button onClick={onExit} className="rpg-btn rpg-btn-primary w-full py-3.5 text-sm">Selesai</button>
        </div>
      </div>
    );
  }

  const position = answeredBefore + index + 1;
  const progressTotal = kind === 'extra' ? total : planTotal;
  const progressPos = kind === 'extra' ? index + 1 : position;

  return (
    <div className="w-full max-w-2xl mx-auto space-y-4 pb-6">
      {/* Kepala sesi */}
      <div className="relative overflow-hidden panel panel-stitched p-4 sm:p-5 rounded-3xl border border-border-subtle shadow-xl">
        <div className="skeuo-grain" />
        <div className="relative z-[2] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="p-1.5 rounded-lg bg-gold/15 text-gold border border-border-subtle shrink-0">
                <Flame className="w-4 h-4" />
              </span>
              <span className="text-xs font-bold text-text-primary font-heading truncate">
                {KIND_TITLE[kind]} • {progressPos} / {progressTotal}
              </span>
            </div>
            <span className="text-xs font-mono font-bold text-text-secondary shrink-0">Skor: {correctCount}/{index}</span>
          </div>
          <div className="h-1.5 w-full bg-surface-inset rounded-full overflow-hidden border border-border-subtle">
            <div className="h-full bg-gold transition-all duration-300 rounded-full" style={{ width: `${(progressPos / Math.max(1, progressTotal)) * 100}%` }} />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rpg-badge-status">{POOL_LABEL[q.pool]}</span>
            <span className="rpg-badge">{SKILL_LABEL[q.skill]}</span>
            <span className="rpg-badge uppercase">{item.category}</span>
          </div>
        </div>
      </div>

      {/* Kartu soal */}
      <div className="relative overflow-hidden panel panel-stitched p-5 sm:p-6 rounded-3xl border border-border-subtle shadow-xl">
        <div className="skeuo-grain" />
        <div className="relative z-[2] space-y-4">
          <div className="flex items-center justify-between text-xs text-text-secondary border-b border-dashed border-border-subtle pb-3">
            <div className="flex items-center gap-1.5 min-w-0">
              <BookOpen className="w-3.5 h-3.5 text-gold shrink-0" />
              {/* Judul materi disembunyikan di soal yang jawabannya ada di judul. */}
              <span className="font-bold text-text-primary font-heading truncate">
                {q.pool === 'grammar' && !q.itemId ? item.title : item.category === 'bunpou' ? item.title : SKILL_LABEL[q.skill]}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {!isSentenceBuilder && !engine && currentQ && (
                <button
                  onClick={handleUse5050}
                  disabled={isAnswered || hiddenOptions.length > 0}
                  className="px-2.5 py-1 rounded-lg bg-surface-inset hover:bg-surface-elevated disabled:opacity-40 text-gold border border-border-subtle text-[11px] font-bold flex items-center gap-1 transition-colors"
                >
                  <span>50/50 (10 MP)</span>
                </button>
              )}
              {engine !== 'sentence' && currentQ && audioFormat && (
                <button
                  onClick={() => speakJapanese(currentQ.audioPrompt ?? currentQ.prompt, item.exerciseFormat === 'choukai' ? CHOUKAI_DATABASE[item.itemId]?.speechRate : undefined)}
                  className="btn-physical-secondary p-1.5 rounded-lg transition-colors"
                  aria-label="Putar ulang audio"
                >
                  <Volume2 className="w-3.5 h-3.5 text-gold" />
                </button>
              )}
            </div>
          </div>

          {!engine && currentQ && (
            <p className="text-sm sm:text-base text-text-primary font-medium whitespace-pre-line leading-relaxed">
              {currentQ.ruby
                ? <RubyText japanese={currentQ.prompt} reading={currentQ.ruby} showFurigana={furiganaEnabled} />
                : currentQ.prompt}
            </p>
          )}

          {item.exerciseFormat === 'dokkai' && resolveDokkai(item.itemId) && (
            <div className="p-4 rounded-2xl bg-surface-inset border border-border-subtle max-h-64 overflow-y-auto text-xs sm:text-sm text-text-primary leading-relaxed whitespace-pre-line font-jp">
              {resolveDokkai(item.itemId)!.text}
            </div>
          )}
          {item.exerciseFormat === 'choukai' && (
            <div className="p-3 rounded-2xl bg-surface-inset border border-border-subtle text-center text-xs text-text-secondary">
              Dengarkan percakapan, lalu jawab. Tekan ikon speaker untuk memutar ulang.
            </div>
          )}

          {engine === 'sentence' ? (
            <ChoukaiSentenceRecall
              key={`sentence_${q.key}`}
              itemId={item.itemId}
              seed={item.masteryRecord?.attemptsCount || 0}
              isLast={isLast}
              onResult={ok => submitResult(ok)}
              onNext={handleNext}
            />
          ) : engine === 'canvas' ? (
            <div className="space-y-3 pt-2" key={`canvas_${q.key}`}>
              <p className="text-xs text-text-secondary text-center">
                {kotobaForCanvas
                  ? <>Tulis kosakata <strong className="text-text-primary">{kotobaForCanvas.reading}</strong> ({kotobaForCanvas.meaningId}) dari ingatan.</>
                  : <>Tulis kanji <strong className="text-text-primary">{kanjiForCanvas?.meaningId}</strong> dari ingatan.</>}
              </p>
              {kotobaForCanvas ? (
                <KotobaWritingPractice
                  kotoba={kotobaForCanvas}
                  soundEnabled={soundEnabled}
                  nextButtonLabel={isLast ? 'Selesai' : 'Soal Berikutnya'}
                  onCompleteWord={(score) => submitResult(score >= 60)}
                  onFinishWord={handleNext}
                />
              ) : (
                <KanjiWritingCanvas
                  kanjiChar={kanjiForCanvas!.character}
                  level={kanjiForCanvas!.jlpt}
                  totalSheets={1}
                  soundEnabled={soundEnabled}
                  autoAdvance={true}
                  showPromptHeader={false}
                  onCompleteSheet={(_sheet, score) => submitResult(score >= 60)}
                  onFinish={handleNext}
                />
              )}
            </div>
          ) : !currentQ ? (
            <div className="space-y-3">
              <p className="text-xs text-text-secondary text-center">Soal untuk materi ini tidak tersedia. Lewati saja.</p>
              <button onClick={() => { submitResult(false); }} disabled={isAnswered} className="rpg-btn rpg-btn-secondary w-full py-3 text-xs">Lewati</button>
            </div>
          ) : isSentenceBuilder ? (
            <div className="space-y-4 pt-2">
              <div className="p-4 rounded-2xl bg-surface-inset border-2 border-dashed border-border-primary min-h-[64px] flex flex-wrap items-center gap-2">
                {selectedWords.length === 0 ? (
                  <span className="text-xs text-text-muted italic">Ketuk kata-kata di bawah untuk menyusun kalimat bahasa Jepang...</span>
                ) : selectedWords.map((w, i) => (
                  <motion.button
                    key={`${w.id}_${i}`}
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    onClick={() => !isAnswered && setSelectedWords(prev => prev.filter((_, j) => j !== i))}
                    disabled={isAnswered}
                    className="btn-physical-secondary px-3 py-1.5 rounded-xl text-gold text-xs sm:text-sm font-bold flex items-center gap-1 transition-all"
                  >
                    <span>{w.word}</span>
                    <span className="text-[10px] opacity-60">×</span>
                  </motion.button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {wordBank.map(w => {
                  const used = selectedWords.some(s => s.id === w.id);
                  return (
                    <button
                      key={w.id}
                      onClick={() => !isAnswered && !used && setSelectedWords(prev => [...prev, w])}
                      disabled={isAnswered || used}
                      className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all ${used ? 'border border-dashed border-border-subtle text-transparent' : 'btn-physical-secondary'}`}
                    >
                      {w.word}
                    </button>
                  );
                })}
              </div>
              {!isAnswered && (
                <button
                  onClick={() => {
                    const built = selectedWords.map(w => w.word).join('').replace(/\s+/g, '');
                    const target = (currentQ.orderedTarget ? currentQ.orderedTarget.join('') : currentQ.options[0] || '').replace(/\s+/g, '');
                    submitResult(built === target);
                  }}
                  disabled={selectedWords.length === 0}
                  className="rpg-btn rpg-btn-primary w-full py-3 text-xs sm:text-sm gap-2"
                >
                  <Check className="w-4 h-4" />
                  <span>Periksa Susunan Kalimat</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 pt-2">
              {currentQ.options.map((opt, idx) => {
                if (hiddenOptions.includes(idx)) {
                  return (
                    <div key={idx} className="p-3 rounded-2xl bg-surface-inset/30 border border-border-subtle/30 opacity-30 text-center text-xs italic text-text-muted pointer-events-none">
                      (Pilihan tereliminasi)
                    </div>
                  );
                }
                const isSelected = selectedOption === idx;
                const isCorrect = idx === currentQ.correctIndex;
                let style = 'bg-surface-card border-border-subtle hover:border-border-primary hover:bg-surface-elevated text-text-primary shadow-sm';
                if (isAnswered) {
                  if (isCorrect) style = 'bg-gold/15 border-border-subtle text-gold font-bold shadow-md';
                  else if (isSelected) style = 'bg-surface-inset border-border-primary text-text-muted font-medium opacity-70';
                  else style = 'bg-surface-inset/40 border-border-subtle/40 text-text-muted opacity-40';
                }
                return (
                  <button
                    key={idx}
                    onClick={() => { if (!isAnswered) { setSelectedOption(idx); submitResult(idx === currentQ.correctIndex); } }}
                    disabled={isAnswered}
                    className={`p-3.5 sm:p-4 rounded-2xl border text-left text-xs sm:text-sm font-medium transition-all flex items-center justify-between gap-3 ${style}`}
                  >
                    <span className="font-jp">{opt}</span>
                    {isAnswered && isCorrect && <CheckCircle2 className="w-4 h-4 text-gold flex-shrink-0" />}
                    {isAnswered && isSelected && !isCorrect && <XCircle className="w-4 h-4 text-text-muted flex-shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}

          {isAnswered && !engine && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-4 rounded-2xl bg-surface-inset border border-dashed border-border-subtle space-y-3 pt-3"
            >
              {currentQ && (
                <div className="text-xs text-text-secondary leading-relaxed">
                  <strong className="text-gold block mb-1 font-heading">Pengingat Memori:</strong>
                  {currentQ.explanation}
                  {item.exerciseFormat === 'choukai' && CHOUKAI_DATABASE[item.itemId] && (
                    <span className="block mt-2 whitespace-pre-line font-jp text-text-primary">{CHOUKAI_DATABASE[item.itemId].transcript}</span>
                  )}
                </div>
              )}
              <button onClick={handleNext} className="rpg-btn rpg-btn-primary w-full py-3 text-xs sm:text-sm gap-2">
                <span>{isLast ? 'Selesai' : 'Soal Berikutnya'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
};
