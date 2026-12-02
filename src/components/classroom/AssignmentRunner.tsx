// Runner pengerjaan tugas kelas (siswa): intro -> kuis / menulis -> kumpulkan -> hasil.
// Layar penuh z-[100] (dibuka dari layar Kelas z-[80]); konfirmasi di z-[110].
// Progres disimpan di perangkat tiap jawaban sehingga pengerjaan bisa dilanjutkan; seed dari server
// membuat urutan soal & pilihan sama persis saat dilanjutkan.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as wanakana from 'wanakana';
import { AlertTriangle, ArrowRight, Check, ClipboardList, CloudOff, Play, RefreshCw, Timer, X } from 'lucide-react';
import {
  ASSIGNMENT_KIND_LABEL,
  type AssignmentSummary,
  type QuizSettings,
  type StartedAttempt,
  type SubmitResult,
  type SubmittedAnswer,
  type WriteSettings,
  classroomRewardInputs,
  displayReading,
  expectedAnswerText,
} from '../../lib/classroomCore';
import { startAttempt, submitAttempt } from '../../lib/classroom';
import { type AttemptProgress, loadProgress, saveProgress } from '../../lib/classroomAttemptStore';
import { type QuizQuestion, type WriteStep, aggregateWriteResults, buildQuiz, buildWritePlan } from '../../engine/classroom/quizBuilder';
import { getDistractorPool } from '../../engine/classroom/pool';
import { calculateQuizReward } from '../../utils/rewards';
import type { RewardHandler } from '../../engine/reward/types';
import { useBackButton } from '../../hooks/useBackButton';
import { playSound } from '../../utils/audio';
import {
  type ConfirmState, ConfirmDialog, ErrorNote, INPUT, InfoNote, PrimaryButton, STITCH_CARD, ScreenShell, SecondaryButton, Spinner, formatDate,
} from './ClassroomUi';
import { ExamWritingPad } from './ExamWritingPad';

type Phase = 'intro' | 'loading' | 'working' | 'submitting' | 'result' | 'queued' | 'failed';

export interface AssignmentRunnerProps {
  summary: AssignmentSummary;
  classLevel: string | null;
  soundEnabled?: boolean;
  onReward?: RewardHandler;
  onClose: () => void;
  /** Dipanggil setelah dikumpulkan (atau diantre) agar daftar tugas dimuat ulang. */
  onFinished: () => void;
}

export const AssignmentRunner: React.FC<AssignmentRunnerProps> = ({ summary, classLevel, soundEnabled, onReward, onClose, onFinished }) => {
  const [phase, setPhase] = useState<Phase>('intro');
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<StartedAttempt | null>(null);
  const [progress, setProgress] = useState<AttemptProgress | null>(null);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [reward, setReward] = useState<{ exp: number; gold: number } | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const progressRef = useRef<AttemptProgress | null>(null);
  progressRef.current = progress;

  const working = phase === 'working';

  const update = useCallback((next: AttemptProgress) => {
    setProgress(next);
    saveProgress(next);
  }, []);

  // Keluar dari aplikasi saat mengerjakan dicatat (dilihat guru, tidak mengurangi nilai).
  useEffect(() => {
    if (!working) return;
    const onVis = () => {
      const p = progressRef.current;
      if (document.visibilityState === 'hidden' && p) update({ ...p, focusLost: p.focusLost + 1 });
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [working, update]);

  const askClose = () => {
    if (!working) { onClose(); return; }
    setConfirm({
      title: 'Tinggalkan pengerjaan?',
      message: 'Jawabanmu tersimpan di perangkat ini dan bisa dilanjutkan sebelum batas waktu. Waktu tetap berjalan.',
      confirmLabel: 'Tinggalkan',
      run: async () => { onFinished(); onClose(); return null; },
    });
  };

  useBackButton(true, () => { askClose(); return working ? false : undefined; }, 'classroom_runner');

  const questions = useMemo<QuizQuestion[] | null>(() => {
    if (!attempt || attempt.assignment.settings.kind === 'kanji_write') return null;
    return buildQuiz({ seed: attempt.seed, settings: attempt.assignment.settings as QuizSettings, items: attempt.items, pool: getDistractorPool() });
  }, [attempt]);

  const plan = useMemo<WriteStep[] | null>(() => {
    if (!attempt || attempt.assignment.settings.kind !== 'kanji_write') return null;
    return buildWritePlan(attempt.seed, attempt.assignment.settings as WriteSettings, attempt.items);
  }, [attempt]);

  const begin = async () => {
    playSound('start_game', soundEnabled);
    setPhase('loading');
    setError(null);
    const res = await startAttempt(summary.id);
    if (!res.ok) { setError(res.error); setPhase('intro'); return; }
    const a = res.data;
    setAttempt(a);
    const saved = loadProgress(a.submissionId);
    const p: AttemptProgress = saved ?? { submissionId: a.submissionId, answers: [], index: 0, questionStartedAt: Date.now(), focusLost: 0, writeSteps: [] };
    update(p);
    setPhase('working');
  };

  const submit = useCallback(async (answers: SubmittedAnswer[], focusLost: number) => {
    if (!attempt) return;
    setPhase('submitting');
    const out = await submitAttempt({
      submissionId: attempt.submissionId,
      assignmentId: attempt.assignment.id,
      title: attempt.assignment.title,
      itemCount: attempt.items.length,
      level: classLevel,
      answers,
      focusLost,
      savedAt: new Date().toISOString(),
    });
    onFinished();
    if (!out.ok) {
      setError(out.error);
      setPhase(out.queued ? 'queued' : 'failed');
      playSound('wrong', soundEnabled);
      return;
    }
    setResult(out.data);
    setPhase('result');
    playSound(out.data.score >= 60 ? 'victory' : 'correct', soundEnabled);
    if (out.data.firstCompletion && onReward) {
      const { totalQuestions, correctCount } = classroomRewardInputs(attempt.items.length, out.data.score);
      const r = calculateQuizReward({ level: classLevel ?? 'N5', totalQuestions, correctCount });
      const decision = onReward(r.totalExpGained, r.goldGained, {
        source: 'classroom_assignment', ref: attempt.assignment.id, eventKey: attempt.submissionId, note: attempt.assignment.title,
      });
      if (decision && decision.granted) setReward({ exp: decision.exp, gold: decision.gold });
    }
  }, [attempt, classLevel, onFinished, onReward, soundEnabled]);

  // --------------------------------------------------------------- isi per fase
  let body: React.ReactNode = null;
  let footer: React.ReactNode;

  if (phase === 'intro' || phase === 'loading') {
    const s = summary.settings;
    const resume = Boolean(summary.inProgressId);
    body = (
      <div className="space-y-4">
        <div className={`${STITCH_CARD} p-4 space-y-2`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-text-secondary font-heading">{ASSIGNMENT_KIND_LABEL[summary.kind]}</div>
          <div className="text-lg font-bold text-text-primary">{summary.title}</div>
          {summary.instructions && <p className="text-sm text-text-secondary whitespace-pre-line">{summary.instructions}</p>}
          <ul className="text-xs text-text-secondary space-y-1 pt-1">
            <li>{summary.itemCount} {summary.kind === 'kanji_write' ? 'karakter' : 'soal'}
              {s.kind === 'kanji_write' && s.repetitions > 1 ? `, masing-masing ditulis ${s.repetitions} kali` : ''}</li>
            {s.kind !== 'kanji_write' && (
              <li>{s.secondsPerQuestion > 0 ? `${s.secondsPerQuestion} detik per soal` : 'Tanpa batas waktu per soal'} · {s.answerMode === 'typed' ? 'ketik jawaban' : 'pilihan ganda'}</li>
            )}
            {s.kind === 'kanji_write' && <li>Tanpa contoh garis. Tulis dari ingatan sesuai arti dan bacaannya.</li>}
            {summary.dueAt && <li>Tenggat {formatDate(summary.dueAt, true)}</li>}
            <li>Kesempatan: {summary.attemptsUsed ?? 0}/{summary.maxAttempts} terpakai</li>
          </ul>
        </div>
        <InfoNote>
          <span className="inline-flex items-center gap-1.5 font-bold text-text-primary"><AlertTriangle className="w-3.5 h-3.5" /> Kerjakan sampai selesai.</span>{' '}
          Soal tidak bisa diulang. Bila kamu keluar dari aplikasi saat mengerjakan, gurumu bisa melihatnya.
        </InfoNote>
        <ErrorNote message={error} />
      </div>
    );
    footer = (
      <PrimaryButton type="button" busy={phase === 'loading'} onClick={() => void begin()}>
        <Play className="w-4 h-4" /> {resume ? 'Lanjutkan' : 'Mulai'}
      </PrimaryButton>
    );
  } else if (phase === 'working' && attempt && progress && questions) {
    body = (
      <QuizStage
        questions={questions}
        settings={attempt.assignment.settings as QuizSettings}
        progress={progress}
        soundEnabled={soundEnabled}
        onAnswer={(q, answer) => {
          const p = progressRef.current!;
          const now = Date.now();
          const next: AttemptProgress = {
            ...p,
            answers: [...p.answers, { position: q.position, dir: q.dir, answer, ms: now - p.questionStartedAt }],
            index: p.index + 1,
            questionStartedAt: now,
          };
          update(next);
          if (next.index >= questions.length) void submit(next.answers, next.focusLost);
        }}
      />
    );
  } else if (phase === 'working' && attempt && progress && plan) {
    body = (
      <WriteStage
        plan={plan}
        progress={progress}
        onStep={(step, r) => {
          const p = progressRef.current!;
          const writeSteps = [...(p.writeSteps ?? []), { position: step.position, mistakes: r.mistakes, completed: r.completed, ms: r.ms }];
          const next: AttemptProgress = { ...p, writeSteps, index: p.index + 1, questionStartedAt: Date.now() };
          update(next);
          playSound(r.completed ? 'correct' : 'click', soundEnabled);
          if (next.index >= plan.length) void submit(aggregateWriteResults(plan, writeSteps), next.focusLost);
        }}
      />
    );
  } else if (phase === 'submitting') {
    body = <Spinner label="Mengirim jawaban…" />;
  } else if (phase === 'queued' && attempt && progress) {
    body = (
      <div className="space-y-4 text-center py-4">
        <CloudOff className="w-10 h-10 mx-auto text-gold" />
        <p className="text-sm font-bold text-text-primary">Jawaban tersimpan di perangkat</p>
        <p className="text-xs text-text-secondary leading-relaxed">
          Belum terkirim karena koneksi terputus. Jawaban akan dikirim otomatis saat kamu membuka layar Kelas lagi dengan internet
          (sebaiknya dalam 30 menit setelah batas waktu).
        </p>
      </div>
    );
    footer = (
      <SecondaryButton className="w-full py-3 text-sm" onClick={() => {
        const p = progressRef.current!;
        const answers = plan ? aggregateWriteResults(plan, p.writeSteps ?? []) : p.answers;
        void submit(answers, p.focusLost);
      }}>
        <RefreshCw className="w-4 h-4" /> Coba kirim lagi
      </SecondaryButton>
    );
  } else if (phase === 'failed') {
    body = (
      <div className="space-y-3">
        <ErrorNote message={error} />
        <p className="text-xs text-text-secondary">Hubungi gurumu bila menurutmu ini keliru.</p>
      </div>
    );
    footer = <SecondaryButton className="w-full py-3 text-sm" onClick={onClose}>Tutup</SecondaryButton>;
  } else if (phase === 'result' && result && attempt) {
    body = <ResultView attempt={attempt} result={result} questions={questions} reward={reward} />;
    footer = <PrimaryButton type="button" onClick={onClose}>Selesai</PrimaryButton>;
  } else {
    body = <Spinner />;
  }

  const total = questions?.length ?? plan?.length ?? 0;
  const subtitle = working && progress
    ? `${Math.min(progress.index + 1, total)} dari ${total}`
    : ASSIGNMENT_KIND_LABEL[summary.kind];

  return (
    <>
      <ScreenShell title={summary.title} subtitle={subtitle} icon={ClipboardList} onClose={askClose}
        titleId="classroom-runner-title" footer={footer} z="z-[100]">
        {working && total > 0 && progress && (
          <div className="h-1.5 rounded-full bg-surface-inset overflow-hidden mb-4" role="progressbar"
            aria-valuemin={0} aria-valuemax={total} aria-valuenow={progress.index}>
            <div className="h-full bg-gold transition-all" style={{ width: `${(progress.index / total) * 100}%` }} />
          </div>
        )}
        {body}
      </ScreenShell>
      {confirm && <ConfirmDialog state={confirm} onDone={() => setConfirm(null)} z="z-[110]" />}
    </>
  );
};

// --------------------------------------------------------------------------- Kuis

function QuizStage({
  questions, settings, progress, soundEnabled, onAnswer,
}: {
  questions: QuizQuestion[];
  settings: QuizSettings;
  progress: AttemptProgress;
  soundEnabled?: boolean;
  onAnswer: (q: QuizQuestion, answer: string | null) => void;
}) {
  const q = questions[progress.index];
  const limit = settings.secondsPerQuestion;
  const [now, setNow] = useState(Date.now());
  const [typed, setTyped] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const answeredRef = useRef(false);

  useEffect(() => { setTyped(''); setPicked(null); answeredRef.current = false; }, [progress.index]);

  useEffect(() => {
    if (!limit) return;
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [limit]);

  // Romaji langsung diubah ke kana saat mengetik (tanpa keyboard Jepang). Konversi dilakukan di onChange,
  // bukan wanakana.bind, karena bind mengubah DOM di luar React sehingga state tertinggal satu huruf.
  const kanaInput = q?.answerMode === 'typed' && q.dir !== 'jp_id';
  useEffect(() => { inputRef.current?.focus(); }, [progress.index]);

  const answer = useCallback((value: string | null) => {
    if (answeredRef.current || !q) return;
    answeredRef.current = true;
    if (value === null) playSound('wrong', soundEnabled);
    onAnswer(q, value);
  }, [q, onAnswer, soundEnabled]);

  const left = limit ? Math.max(0, limit - (now - progress.questionStartedAt) / 1000) : null;
  useEffect(() => {
    if (left !== null && left <= 0) answer(null);
  }, [left, answer]);

  if (!q) return <Spinner label="Mengirim jawaban…" />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-text-secondary">{q.instruction}</span>
        {left !== null && (
          <span className={`inline-flex items-center gap-1 text-xs font-bold font-mono ${left <= 5 ? 'text-rose-400' : 'text-gold'}`} aria-live="off">
            <Timer className="w-3.5 h-3.5" /> {Math.ceil(left)}s
          </span>
        )}
      </div>
      <div className={`${STITCH_CARD} px-4 py-8 text-center`}>
        <div className={`font-bold text-text-primary ${q.dir === 'id_jp' ? 'text-xl' : 'text-4xl'}`} lang={q.dir === 'id_jp' ? 'id' : 'ja'}>
          {q.prompt}
        </div>
      </div>
      {q.choices ? (
        <div className="grid sm:grid-cols-2 gap-2">
          {q.choices.map(c => (
            <button key={c} type="button" disabled={picked !== null}
              onClick={() => { setPicked(c); playSound('click', soundEnabled); window.setTimeout(() => answer(c), 180); }}
              className={`${STITCH_CARD} px-4 py-3 text-left text-sm font-bold text-text-primary transition-colors ${
                picked === c ? '!border-solid !border-gold bg-surface-elevated' : 'hover:bg-surface-elevated/60'}`}
              lang={q.dir === 'jp_id' ? 'id' : 'ja'}>
              {c}
            </button>
          ))}
        </div>
      ) : (
        <form onSubmit={e => { e.preventDefault(); if (typed.trim()) answer(kanaInput ? wanakana.toKana(typed.trim()) : typed.trim()); }} className="space-y-2">
          <input ref={inputRef} value={typed}
            onChange={e => setTyped(kanaInput ? wanakana.toKana(e.target.value, { IMEMode: true }) : e.target.value)} className={`${INPUT} text-lg text-center`}
            placeholder={kanaInput ? 'ketik romaji, mis. taberu' : 'jawaban dalam bahasa Indonesia'}
            autoComplete="off" autoCapitalize="none" spellCheck={false} aria-label="Jawaban" lang={kanaInput ? 'ja' : 'id'} />
          <div className="flex gap-2">
            <SecondaryButton className="py-3" onClick={() => answer(null)}>Lewati</SecondaryButton>
            <PrimaryButton type="submit" disabled={!typed.trim()} className="flex-1">
              Jawab <ArrowRight className="w-4 h-4" />
            </PrimaryButton>
          </div>
        </form>
      )}
    </div>
  );
}

// --------------------------------------------------------------------------- Menulis

function WriteStage({ plan, progress, onStep }: {
  plan: WriteStep[];
  progress: AttemptProgress;
  onStep: (step: WriteStep, r: { mistakes: number; completed: boolean; ms: number }) => void;
}) {
  const step = plan[progress.index];
  if (!step) return <Spinner label="Mengirim jawaban…" />;
  return (
    <div className="space-y-3">
      <WritePrompt step={step} />
      <ExamWritingPad key={`${progress.index}-${step.character}`} character={step.character} onDone={r => onStep(step, r)} />
    </div>
  );
}

function WritePrompt({ step }: { step: WriteStep }) {
  const p = step.payload;
  return (
    <div className={`${STITCH_CARD} px-4 py-3 text-center space-y-0.5`}>
      <div className="text-[11px] text-text-secondary">Tulis karakter{step.rep > 1 ? ` (ulangan ke-${step.rep})` : ''}</div>
      <div className="text-lg font-bold text-text-primary">{p.meaningId}</div>
      {[...(p.onyomi ?? []), ...(p.kunyomi ?? [])].length > 0 && (
        <div className="text-sm text-text-secondary" lang="ja">{[...(p.onyomi ?? []), ...(p.kunyomi ?? [])].map(displayReading).join('、')}</div>
      )}
    </div>
  );
}

// --------------------------------------------------------------------------- Hasil

function ResultView({ attempt, result, questions, reward }: {
  attempt: StartedAttempt;
  result: SubmitResult;
  questions: QuizQuestion[] | null;
  reward: { exp: number; gold: number } | null;
}) {
  const kind = attempt.assignment.kind;
  const byPos = new Map(attempt.items.map(i => [i.position, i]));
  const qByPos = new Map((questions ?? []).map(q => [q.position, q]));
  return (
    <div className="space-y-4">
      <div className={`${STITCH_CARD} p-5 text-center space-y-1`}>
        <div className="text-[11px] font-bold uppercase tracking-wider text-text-secondary font-heading">Nilai</div>
        <div className="text-5xl font-black text-gold font-mono" data-testid="classroom-score">{Math.round(result.score * 100) / 100}</div>
        <div className="flex flex-wrap justify-center gap-1.5 pt-1">
          {result.late && <span className="rpg-badge-status">Terlambat</span>}
          {reward && <span className="rpg-badge-reward">+{Math.round(reward.exp)} EXP · +{Math.round(reward.gold)} gold</span>}
          {!result.firstCompletion && <span className="ui-chip text-[10px] px-2 py-0.5">Hadiah hanya untuk pengerjaan pertama</span>}
        </div>
      </div>

      {result.itemResults ? (
        <ul className="space-y-1.5" aria-label="Rincian jawaban">
          {result.itemResults.map(r => {
            const item = byPos.get(r.position);
            if (!item) return null;
            const ok = 'correct' in r ? r.correct : r.completed && r.score >= 0.5;
            const q = qByPos.get(r.position);
            return (
              <li key={r.position} className={`${STITCH_CARD} px-3 py-2.5 flex items-start gap-2.5`}>
                <span className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${ok ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'}`}>
                  {ok ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                </span>
                <span className="min-w-0 flex-1 text-sm">
                  {'correct' in r ? (
                    <>
                      <span className="block font-bold text-text-primary truncate" lang="ja">{q?.prompt ?? item.ref_id}</span>
                      <span className="block text-[11px] text-text-secondary">
                        Jawabanmu: {r.answer ?? '(kosong)'}{!r.correct && <> · Benar: <b className="text-text-primary">{expectedAnswerText(kind, item.payload, r.dir)}</b></>}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="block font-bold text-text-primary" lang="ja">{expectedAnswerText(kind, item.payload, null)}</span>
                      <span className="block text-[11px] text-text-secondary">
                        {r.completed ? `Salah goresan: ${r.mistakes} · skor ${Math.round(r.score * 100)}` : 'Dilewati'}
                      </span>
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <InfoNote>Gurumu memilih hanya menampilkan nilai. Rincian jawaban bisa ditanyakan ke guru.</InfoNote>
      )}
    </div>
  );
}
