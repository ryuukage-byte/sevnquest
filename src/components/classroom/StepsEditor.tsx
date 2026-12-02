// Penyusun langkah tugas kustom: Hafalan / Menulis N kali / Kuis, urutan bebas, plus kartu "Saran tugas".
import React from 'react';
import { ArrowDown, ArrowUp, BookOpen, Lightbulb, ListChecks, PenLine, Plus, Timer, X } from 'lucide-react';
import {
  type AnswerMode,
  CUSTOM_LIMITS,
  type ContentType,
  type QuizDirection,
  type StepConfig,
  STEP_LABEL,
  describeStep,
} from '../../lib/classroomCore';
import { INPUT, STITCH_CARD, SecondaryButton } from './ClassroomUi';

const STEP_ICON: Record<StepConfig['type'], React.ComponentType<{ className?: string }>> = {
  study: BookOpen,
  write: PenLine,
  quiz: ListChecks,
};

const STEP_HINT: Record<StepConfig['type'], string> = {
  study: 'Kartu hafalan: kata, bacaan, dan arti. Tidak dinilai.',
  write: 'Tulis di layar tanpa contoh garis, urutan goresan dicek otomatis.',
  quiz: 'Soal acak dengan arah yang dipilih, dinilai otomatis.',
};

const DIRECTIONS: QuizDirection[] = ['jp_id', 'id_jp', 'kanji_reading'];
const SECONDS = [0, 10, 15, 20, 30, 45, 60, 90];

export function newStep(type: StepConfig['type']): StepConfig {
  if (type === 'study') return { type: 'study' };
  if (type === 'write') return { type: 'write', repetitions: 3 };
  return { type: 'quiz', directions: ['jp_id'], answerMode: 'choice', secondsPerQuestion: 20 };
}

export function StepsEditor({
  content, steps, locked, onChange,
}: {
  content: ContentType;
  steps: StepConfig[];
  locked: boolean;
  onChange: (next: StepConfig[]) => void;
}) {
  const update = (i: number, st: StepConfig) => onChange(steps.map((x, j) => (j === i ? st : x)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= steps.length) return;
    const next = steps.slice();
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const full = steps.length >= CUSTOM_LIMITS.maxSteps;

  return (
    <div className="space-y-2">
      {steps.length === 0 && (
        <p className="text-xs text-text-secondary">Belum ada langkah. Pakai saran di atas atau tambah langkah sendiri.</p>
      )}
      <ol className="space-y-2" aria-label="Langkah tugas">
        {steps.map((st, i) => {
          const Icon = STEP_ICON[st.type];
          return (
            <li key={i} className={`${STITCH_CARD} p-3 space-y-2.5`}>
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-surface-card border border-border-subtle flex items-center justify-center text-[11px] font-black text-gold shrink-0">{i + 1}</span>
                <Icon className="w-4 h-4 text-gold shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-text-primary truncate">{describeStep(st)}</span>
                  <span className="block text-[11px] text-text-secondary leading-snug">{STEP_HINT[st.type]}</span>
                </span>
                {!locked && (
                  <span className="flex items-center gap-1 shrink-0">
                    <IconBtn label="Naikkan" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="w-3.5 h-3.5" /></IconBtn>
                    <IconBtn label="Turunkan" disabled={i === steps.length - 1} onClick={() => move(i, 1)}><ArrowDown className="w-3.5 h-3.5" /></IconBtn>
                    <IconBtn label="Hapus langkah" onClick={() => onChange(steps.filter((_, j) => j !== i))}><X className="w-3.5 h-3.5" /></IconBtn>
                  </span>
                )}
              </div>

              {st.type === 'write' && (
                <label className="flex items-center gap-2 text-xs text-text-secondary">
                  Tiap {content === 'kotoba' ? 'kata' : 'huruf'} ditulis
                  <select value={st.repetitions} disabled={locked} aria-label="Jumlah pengulangan menulis"
                    onChange={e => update(i, { ...st, repetitions: Number(e.target.value) })} className={`${INPUT} !w-auto !py-1.5`}>
                    {Array.from({ length: CUSTOM_LIMITS.maxWriteRepetitions }, (_, n) => n + 1).map(n => <option key={n} value={n}>{n} kali</option>)}
                  </select>
                </label>
              )}

              {st.type === 'quiz' && (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Arah soal">
                    {DIRECTIONS.map(d => {
                      const on = st.directions.includes(d);
                      return (
                        <button key={d} type="button" disabled={locked} aria-pressed={on}
                          onClick={() => {
                            if (on && st.directions.length === 1) return;
                            update(i, { ...st, directions: on ? st.directions.filter(x => x !== d) : [...st.directions, d].sort() as QuizDirection[] });
                          }}
                          className={`ui-chip px-3 py-1 rounded-full text-xs font-bold ${on ? 'is-active' : ''}`}>
                          {d === 'jp_id' ? 'Jepang → arti' : d === 'id_jp' ? 'Arti → Jepang' : 'Cara baca'}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select value={st.answerMode} disabled={locked} aria-label="Cara menjawab"
                      onChange={e => update(i, { ...st, answerMode: e.target.value as AnswerMode })} className={`${INPUT} !py-1.5 text-xs`}>
                      <option value="choice">Pilihan ganda</option>
                      <option value="typed">Ketik jawaban</option>
                    </select>
                    <label className="flex items-center gap-1.5">
                      <Timer className="w-3.5 h-3.5 text-text-muted shrink-0" />
                      <select value={st.secondsPerQuestion} disabled={locked} aria-label="Waktu per soal"
                        onChange={e => update(i, { ...st, secondsPerQuestion: Number(e.target.value) })} className={`${INPUT} !py-1.5 text-xs`}>
                        {SECONDS.map(s => <option key={s} value={s}>{s === 0 ? 'Tanpa batas' : `${s} dtk/soal`}</option>)}
                      </select>
                    </label>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {!locked && (
        <div className="flex flex-wrap gap-2 pt-1">
          {(['study', 'write', 'quiz'] as const).map(t => (
            <SecondaryButton key={t} disabled={full} onClick={() => onChange([...steps, newStep(t)])}>
              <Plus className="w-3.5 h-3.5" /> {STEP_LABEL[t]}
            </SecondaryButton>
          ))}
          {full && <span className="text-[11px] text-text-muted self-center">Maksimal {CUSTOM_LIMITS.maxSteps} langkah.</span>}
        </div>
      )}
    </div>
  );
}

function IconBtn({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick}
      className="btn-physical-secondary w-7 h-7 rounded-lg flex items-center justify-center p-0 disabled:opacity-30">
      {children}
    </button>
  );
}

/** Kartu saran: susunan langkah yang disarankan + perkiraan waktu, dengan tombol "Pakai saran". */
export function SuggestionCard({
  itemCount, content, suggestion, minutes, applied, onApply,
}: {
  itemCount: number;
  content: ContentType;
  suggestion: StepConfig[];
  minutes: number;
  applied: boolean;
  onApply: () => void;
}) {
  if (itemCount === 0) return null;
  const write = suggestion.find((st): st is Extract<StepConfig, { type: 'write' }> => st.type === 'write');
  const writeReps = write ? write.repetitions : null;
  return (
    <div className="relative rounded-2xl bg-surface-inset border border-dashed border-gold/50 p-3 space-y-2">
      <div className="flex items-start gap-2">
        <Lightbulb className="w-4 h-4 text-gold shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1 text-xs text-text-secondary leading-relaxed">
          <b className="text-text-primary">Saran tugas untuk {itemCount} {content === 'kotoba' ? 'kosakata' : 'huruf'}:</b>{' '}
          {suggestion.map(describeStep).join(' → ')}
          <span className="block text-[11px] text-text-muted">
            Sekitar {minutes} menit.{writeReps != null && <> Menulis ±{CUSTOM_LIMITS.writesPerAssignment} tulisan per tugas
            ({itemCount} {content === 'kotoba' ? 'kata' : 'huruf'} × {writeReps}).</>}
          </span>
        </div>
      </div>
      <SecondaryButton className="w-full py-2" disabled={applied} onClick={onApply}>
        {applied ? 'Saran sedang dipakai' : 'Pakai saran'}
      </SecondaryButton>
    </div>
  );
}

