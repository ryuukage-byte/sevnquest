// Tugas "Isi Rumpang Dokkai" untuk siswa: intro -> seret kata ke rumpang tiap soal -> kumpulkan -> hasil.
// Soal & kunci berasal dari snapshot guru (assignment_items.payload); nilai dihitung server saat dikumpulkan.
// Progres (soal yang sudah dijawab) disimpan di perangkat agar bisa dilanjutkan; bank kata diacak dengan
// seed dari server sehingga urutannya sama saat dilanjutkan.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, Check, CloudOff, Eye, EyeOff, Play, RefreshCw, Send, TextCursorInput, X } from 'lucide-react';
import {
  type AssignmentSummary,
  type ClozeAnswer,
  type ClozeItemResult,
  type ClozePayload,
  type StartedAttempt,
  type SubmitResult,
  type SubmittedAnswer,
  classroomRewardInputs,
  describeAssignment,
} from '../../lib/classroomCore';
import { startAttempt, submitAttempt } from '../../lib/classroom';
import { type AttemptProgress, loadProgress, saveProgress } from '../../lib/classroomAttemptStore';
import { payloadToExercise } from '../../engine/cloze/assignment';
import { emptyPlacements } from '../../engine/cloze/board';
import type { ClozeExercise, ClozePlacements } from '../../engine/cloze/types';
import { ClozeBoard } from '../cloze/ClozeBoard';
import { calculateQuizReward } from '../../utils/rewards';
import type { RewardHandler } from '../../engine/reward/types';
import { useBackButton } from '../../hooks/useBackButton';
import { playSound } from '../../utils/audio';
import {
  type ConfirmState, ConfirmDialog, ErrorNote, InfoNote, PrimaryButton, STITCH_CARD, ScreenShell, SecondaryButton, Spinner, formatDate,
} from './ClassroomUi';

type Phase = 'intro' | 'loading' | 'working' | 'submitting' | 'result' | 'queued' | 'failed';

const FURIGANA_KEY = 'sq_cloze_furigana';

export interface ClozeTaskProps {
  summary: AssignmentSummary;
  className?: string;
  classLevel: string | null;
  soundEnabled?: boolean;
  onReward?: RewardHandler;
  onClose: () => void;
  /** Dipanggil setelah dikumpulkan (atau diantre) agar daftar tugas dimuat ulang. */
  onFinished: () => void;
}

/** Jawaban terisi = teks kata dari bank pada tiap rumpang (null = kosong). */
function wordsOf(ex: ClozeExercise, p: ClozePlacements): (string | null)[] {
  return p.map(id => (id ? ex.bank.find(w => w.id === id)?.text ?? null : null));
}

export const ClozeTask: React.FC<ClozeTaskProps> = ({ summary, classLevel, soundEnabled, onReward, onClose, onFinished }) => {
  const [phase, setPhase] = useState<Phase>('intro');
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<StartedAttempt | null>(null);
  const [progress, setProgress] = useState<AttemptProgress | null>(null);
  const [placements, setPlacements] = useState<ClozePlacements>([]);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [reward, setReward] = useState<{ exp: number; gold: number } | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [furigana, setFurigana] = useState<boolean>(() => {
    try { return window.localStorage.getItem(FURIGANA_KEY) !== '0'; } catch { return true; }
  });
  const progressRef = useRef<AttemptProgress | null>(null);
  progressRef.current = progress;
  const working = phase === 'working';

  const update = useCallback((next: AttemptProgress) => { setProgress(next); saveProgress(next); }, []);

  // Soal siap tampil, urut menurut posisi.
  const exercises = useMemo(() => {
    if (!attempt) return [] as { position: number; payload: ClozePayload; ex: ClozeExercise }[];
    return attempt.items
      .slice()
      .sort((a, b) => a.position - b.position)
      .map(it => {
        const payload = it.payload as unknown as ClozePayload;
        return { position: it.position, payload, ex: payloadToExercise(payload, it.ref_id || `item${it.position}`, attempt.seed) };
      });
  }, [attempt]);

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
      message: 'Soal yang sudah kamu lanjutkan tersimpan di perangkat ini dan bisa dilanjutkan sebelum batas waktu.',
      confirmLabel: 'Tinggalkan',
      run: async () => { onFinished(); onClose(); return null; },
    });
  };
  useBackButton(true, () => { askClose(); return working ? false : undefined; }, 'classroom_runner');

  const toggleFurigana = () => {
    playSound('click', soundEnabled);
    setFurigana(v => {
      try { window.localStorage.setItem(FURIGANA_KEY, v ? '0' : '1'); } catch { /* abaikan */ }
      return !v;
    });
  };

  const begin = async () => {
    playSound('start_game', soundEnabled);
    setPhase('loading');
    setError(null);
    const res = await startAttempt(summary.id);
    if (!res.ok) { setError(res.error); setPhase('intro'); return; }
    const a = res.data;
    setAttempt(a);
    const saved = loadProgress(a.submissionId);
    const p: AttemptProgress = saved ?? { submissionId: a.submissionId, answers: [], index: 0, questionStartedAt: Date.now(), focusLost: 0 };
    update(p);
    setPhase('working');
  };

  const submit = useCallback(async (answers: ClozeAnswer[], focusLost: number) => {
    if (!attempt) return;
    setPhase('submitting');
    const out = await submitAttempt({
      submissionId: attempt.submissionId,
      assignmentId: attempt.assignment.id,
      title: attempt.assignment.title,
      itemCount: attempt.items.length,
      level: classLevel,
      answers: answers as unknown as SubmittedAnswer[],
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

  // Soal yang sedang dikerjakan; papan dikosongkan tiap pindah soal / mulai ulang pengerjaan.
  const idx = progress ? Math.min(progress.index, Math.max(0, exercises.length - 1)) : 0;
  const cur = exercises[idx];
  const curId = cur?.ex.id;
  useEffect(() => {
    if (working && cur) setPlacements(emptyPlacements(cur.ex));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [working, idx, curId]);

  const filled = placements.filter(Boolean).length;
  const isLast = idx >= exercises.length - 1;

  const next = () => {
    if (!cur || !progress) return;
    playSound('click', soundEnabled);
    const now = Date.now();
    const ans: ClozeAnswer = { position: cur.position, words: wordsOf(cur.ex, placements), ms: now - progress.questionStartedAt };
    const done: AttemptProgress = {
      ...progress,
      answers: [...progress.answers, ans as unknown as SubmittedAnswer],
      index: progress.index + 1,
      questionStartedAt: now,
    };
    update(done);
    if (isLast) void submit(done.answers as unknown as ClozeAnswer[], done.focusLost);
  };

  // ------------------------------------------------------------------ isi per fase
  let body: React.ReactNode;
  let footer: React.ReactNode = null;

  if (phase === 'intro' || phase === 'loading') {
    const resume = Boolean(summary.inProgressId);
    body = (
      <div className="space-y-4">
        <div className={`${STITCH_CARD} p-4 space-y-2`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-text-secondary font-heading">Isi Rumpang Dokkai · 穴埋め</div>
          <div className="text-lg font-bold text-text-primary">{summary.title}</div>
          {summary.instructions && <p className="text-sm text-text-secondary whitespace-pre-line">{summary.instructions}</p>}
          <ul className="text-xs text-text-secondary space-y-1 pt-1">
            <li>{summary.itemCount} soal · seret kata dari bank ke tempat yang kosong (atau ketuk kata lalu ketuk rumpang)</li>
            {summary.dueAt && <li>Tenggat {formatDate(summary.dueAt, true)}</li>}
            <li>Kesempatan: {summary.attemptsUsed ?? 0}/{summary.maxAttempts} terpakai</li>
          </ul>
        </div>
        <InfoNote>
          <span className="inline-flex items-center gap-1.5 font-bold text-text-primary"><AlertTriangle className="w-3.5 h-3.5" /> Kerjakan sampai selesai.</span>{' '}
          Soal yang sudah dilanjutkan tidak bisa diubah. Nilai dihitung setelah soal terakhir.
        </InfoNote>
        <ErrorNote message={error} />
      </div>
    );
    footer = (
      <PrimaryButton type="button" busy={phase === 'loading'} onClick={() => void begin()}>
        <Play className="w-4 h-4" /> {resume ? 'Lanjutkan' : 'Mulai'}
      </PrimaryButton>
    );
  } else if (phase === 'working' && cur && progress) {
    body = (
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 flex-1" aria-label={`Soal ${idx + 1} dari ${exercises.length}`}>
            {exercises.map((_, i) => (
              <span key={i} className={`cloze-stitch ${i < idx ? 'is-done' : i === idx ? 'is-now' : ''}`} />
            ))}
          </div>
          <button
            type="button" onClick={toggleFurigana} aria-pressed={furigana}
            className="btn-physical-secondary h-8 px-2.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5"
          >
            {furigana ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />} Furigana
          </button>
        </div>
        <ClozeBoard
          key={cur.ex.id}
          exercise={cur.ex}
          placements={placements}
          onChange={setPlacements}
          onTick={() => playSound('click', soundEnabled)}
          furigana={furigana}
        />
      </div>
    );
    footer = (
      <PrimaryButton type="button" onClick={next}>
        {isLast ? <><Send className="w-4 h-4" /> Kumpulkan</> : <>Lanjut <ArrowRight className="w-4 h-4" /></>}
        <span className="text-[11px] font-mono opacity-80">({filled}/{cur.ex.answers.length})</span>
      </PrimaryButton>
    );
  } else if (phase === 'submitting') {
    body = <Spinner label="Mengirim jawaban…" />;
  } else if (phase === 'queued') {
    body = (
      <div className="space-y-3">
        <InfoNote>
          <span className="inline-flex items-center gap-1.5 font-bold text-text-primary"><CloudOff className="w-3.5 h-3.5" /> Jawaban tersimpan di perangkat.</span>{' '}
          Akan dikirim otomatis saat koneksi kembali. {error}
        </InfoNote>
      </div>
    );
    footer = <SecondaryButton className="w-full py-3 text-sm" onClick={onClose}><RefreshCw className="w-4 h-4" /> Tutup</SecondaryButton>;
  } else if (phase === 'failed') {
    body = (
      <div className="space-y-3">
        <ErrorNote message={error} />
        <p className="text-xs text-text-secondary">Hubungi gurumu bila menurutmu ini keliru.</p>
      </div>
    );
    footer = <SecondaryButton className="w-full py-3 text-sm" onClick={onClose}>Tutup</SecondaryButton>;
  } else if (phase === 'result' && result) {
    body = <ClozeResult exercises={exercises} result={result} reward={reward} />;
    footer = <PrimaryButton type="button" onClick={onClose}>Selesai</PrimaryButton>;
  } else {
    body = <Spinner />;
  }

  const subtitle = working && cur ? `Soal ${idx + 1} dari ${exercises.length}` : describeAssignment(summary.kind, summary.settings);

  return (
    <>
      <ScreenShell z="z-[100]" icon={TextCursorInput} title={summary.title} subtitle={subtitle} titleId="cloze-task-title" onClose={askClose} footer={footer}>
        {body}
      </ScreenShell>
      {confirm && <ConfirmDialog state={confirm} onDone={() => setConfirm(null)} z="z-[110]" />}
    </>
  );
};

// --------------------------------------------------------------------------- Hasil

function ClozeResult({ exercises, result, reward }: {
  exercises: { position: number; payload: ClozePayload; ex: ClozeExercise }[];
  result: SubmitResult;
  reward: { exp: number; gold: number } | null;
}) {
  const results = (result.itemResults as unknown as ClozeItemResult[] | null) ?? null;
  const byPos = new Map((results ?? []).map(r => [r.position, r]));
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
      {results ? (
        <ul className="space-y-2" aria-label="Rincian jawaban">
          {exercises.map(({ position, payload, ex }, n) => {
            const r = byPos.get(position);
            if (!r) return null;
            return (
              <li key={position} className={`${STITCH_CARD} px-3 py-3 space-y-2`}>
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-text-secondary font-heading">
                  <span>Soal {n + 1}</span>
                  <span className="font-mono">{r.hits}/{r.total} benar</span>
                </div>
                <p className="text-sm leading-loose text-text-primary" lang="ja">
                  {payload.parts.map((part, i) => (
                    <React.Fragment key={i}>
                      {part}
                      {i < payload.answers.length && (
                        <span className={`inline-flex items-center gap-0.5 mx-0.5 px-1.5 rounded-md border font-bold ${r.blanks[i] ? 'border-state-success text-state-success' : 'border-state-danger text-state-danger'}`}>
                          {r.blanks[i] ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                          {r.words[i] ?? '—'}
                        </span>
                      )}
                    </React.Fragment>
                  ))}
                </p>
                {r.hits < r.total && (
                  <p className="text-[11px] text-text-secondary">
                    Jawaban benar: {payload.answers.map((a, i) => (r.blanks[i] ? null : <b key={i} className="text-text-primary mr-2" lang="ja">{i + 1}. {a}</b>))}
                  </p>
                )}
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
