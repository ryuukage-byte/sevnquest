// Penyusun checklist aktivitas tugas: guru mencentang mode yang sudah ada (Flashcard, Menulis, Tebak Kotoba,
// Kanji Speed Rush, Kuis) dan menentukan targetnya. Plus kartu "Saran aktivitas".
import React from 'react';
import { Check, Gamepad2, Layers, Lightbulb, ListChecks, PenTool, Timer, Zap } from 'lucide-react';
import {
  ACTIVITY_HINT,
  ACTIVITY_LABEL,
  type AnswerMode,
  CHECKLIST_LIMITS,
  type ChecklistActivity,
  type ContentType,
  type QuizActivity,
  type QuizDirection,
  KOTOBA_GUESS_MIN_ITEMS,
  activityAvailable,
  describeActivity,
} from '../../lib/classroomCore';
import { INPUT, STITCH_CARD, SecondaryButton } from './ClassroomUi';

export const ACTIVITY_ORDER: ChecklistActivity['type'][] = ['flashcard', 'writing', 'kotoba_guess', 'kanji_speed', 'quiz'];

const ICON: Record<ChecklistActivity['type'], React.ComponentType<{ className?: string }>> = {
  flashcard: Layers, writing: PenTool, kanji_speed: Zap, kotoba_guess: Gamepad2, quiz: ListChecks,
};
const DIRECTIONS: QuizDirection[] = ['jp_id', 'id_jp', 'kanji_reading'];
const SECONDS = [0, 10, 15, 20, 30, 45, 60, 90];

export function newActivity(type: ChecklistActivity['type']): ChecklistActivity {
  if (type === 'quiz') return { type: 'quiz', directions: ['jp_id'], answerMode: 'choice', secondsPerQuestion: 20 };
  return { type, times: 1 };
}

/** Urutkan aktivitas mengikuti urutan tampilan editor. */
export function sortActivities(list: readonly ChecklistActivity[]): ChecklistActivity[] {
  return list.slice().sort((a, b) => ACTIVITY_ORDER.indexOf(a.type) - ACTIVITY_ORDER.indexOf(b.type));
}

export function ActivitiesEditor({ content, hasKanji, itemCount, activities, locked, onChange }: {
  content: ContentType;
  hasKanji: boolean;
  itemCount: number;
  activities: ChecklistActivity[];
  locked: boolean;
  onChange: (next: ChecklistActivity[]) => void;
}) {
  const unit = content === 'kotoba' ? 'kata' : 'huruf';
  const find = (t: ChecklistActivity['type']) => activities.find(a => a.type === t);
  const set = (t: ChecklistActivity['type'], a: ChecklistActivity | null) => {
    const rest = activities.filter(x => x.type !== t);
    onChange(sortActivities(a ? [...rest, a] : rest));
  };

  return (
    <ul className="space-y-2" aria-label="Aktivitas tugas">
      {ACTIVITY_ORDER.map(t => {
        const a = find(t);
        const on = Boolean(a);
        const available = activityAvailable(t, content, hasKanji, itemCount);
        const Icon = ICON[t];
        return (
          <li key={t} className={`${STITCH_CARD} p-3 space-y-2.5 ${!available && !on ? 'opacity-50' : ''}`} data-testid={`activity-${t}`}>
            <button type="button" disabled={locked || (!available && !on)} aria-pressed={on}
              onClick={() => set(t, on ? null : newActivity(t))}
              className="w-full flex items-center gap-2 text-left">
              <span className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${on ? 'bg-gold border-gold text-slate-900' : 'border-border-subtle'}`}>
                {on && <Check className="w-3.5 h-3.5" />}
              </span>
              <Icon className="w-4 h-4 text-gold shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-text-primary">{a ? describeActivity(a) : ACTIVITY_LABEL[t]}</span>
                <span className="block text-[11px] text-text-secondary leading-snug">
                  {!available ? (t === 'kanji_speed' ? 'Butuh kata/huruf yang berisi kanji.' : content !== 'kotoba' ? 'Hanya untuk tugas kosakata.' : `Butuh minimal ${KOTOBA_GUESS_MIN_ITEMS} kata.`) : ACTIVITY_HINT[t]}
                </span>
              </span>
            </button>

            {a && a.type !== 'quiz' && (
              <label className="flex items-center gap-2 text-xs text-text-secondary pl-7">
                {a.type === 'writing' ? `Tiap ${unit} ditulis` : 'Target'}
                <select value={a.times} disabled={locked} aria-label={`Target ${ACTIVITY_LABEL[t]}`}
                  onChange={e => set(t, { ...a, times: Number(e.target.value) })} className={`${INPUT} !w-auto !py-1.5`}>
                  {Array.from({ length: CHECKLIST_LIMITS.maxTimes }, (_, n) => n + 1).map(n => <option key={n} value={n}>{n} kali</option>)}
                </select>
                {a.type === 'writing' && <span className="text-text-muted">(1 kali = satu sesi menulis semua {unit})</span>}
                {a.type !== 'writing' && <span className="text-text-muted">sesi selesai</span>}
              </label>
            )}

            {a && a.type === 'quiz' && <QuizSettingsRow quiz={a} locked={locked} onChange={q => set('quiz', q)} />}
          </li>
        );
      })}
    </ul>
  );
}

function QuizSettingsRow({ quiz, locked, onChange }: { quiz: QuizActivity; locked: boolean; onChange: (q: QuizActivity) => void }) {
  return (
    <div className="space-y-2 pl-7">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Arah soal">
        {DIRECTIONS.map(d => {
          const on = quiz.directions.includes(d);
          return (
            <button key={d} type="button" disabled={locked} aria-pressed={on}
              onClick={() => {
                if (on && quiz.directions.length === 1) return;
                onChange({ ...quiz, directions: (on ? quiz.directions.filter(x => x !== d) : [...quiz.directions, d]).sort() as QuizDirection[] });
              }}
              className={`ui-chip px-3 py-1 rounded-full text-xs font-bold ${on ? 'is-active' : ''}`}>
              {d === 'jp_id' ? 'Jepang → arti' : d === 'id_jp' ? 'Arti → Jepang' : 'Cara baca'}
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <select value={quiz.answerMode} disabled={locked} aria-label="Cara menjawab"
          onChange={e => onChange({ ...quiz, answerMode: e.target.value as AnswerMode })} className={`${INPUT} !py-1.5 text-xs`}>
          <option value="choice">Pilihan ganda</option>
          <option value="typed">Ketik jawaban</option>
        </select>
        <label className="flex items-center gap-1.5">
          <Timer className="w-3.5 h-3.5 text-text-muted shrink-0" />
          <select value={quiz.secondsPerQuestion} disabled={locked} aria-label="Waktu per soal"
            onChange={e => onChange({ ...quiz, secondsPerQuestion: Number(e.target.value) })} className={`${INPUT} !py-1.5 text-xs`}>
            {SECONDS.map(s => <option key={s} value={s}>{s === 0 ? 'Tanpa batas' : `${s} dtk/soal`}</option>)}
          </select>
        </label>
      </div>
      <p className="text-[11px] text-text-muted">Nilai kuis dihitung server dan terlihat di laporan. Kesempatan mengerjakan kuis diatur di bawah.</p>
    </div>
  );
}

/** Kartu saran aktivitas dengan tombol "Pakai saran". */
export function ActivitySuggestion({ itemCount, content, suggestion, applied, onApply }: {
  itemCount: number;
  content: ContentType;
  suggestion: ChecklistActivity[];
  applied: boolean;
  onApply: () => void;
}) {
  if (itemCount === 0) return null;
  const writing = suggestion.find(a => a.type === 'writing');
  return (
    <div className="relative rounded-2xl bg-surface-inset border border-dashed border-gold/50 p-3 space-y-2">
      <div className="flex items-start gap-2">
        <Lightbulb className="w-4 h-4 text-gold shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1 text-xs text-text-secondary leading-relaxed">
          <b className="text-text-primary">Saran untuk {itemCount} {content === 'kotoba' ? 'kosakata' : 'huruf'}:</b>{' '}
          {suggestion.map(describeActivity).join(' · ')}
          {writing && writing.type === 'writing' && (
            <span className="block text-[11px] text-text-muted">
              Menulis ±70 tulisan per tugas: {itemCount} {content === 'kotoba' ? 'kata' : 'huruf'} × {writing.times}.
            </span>
          )}
        </div>
      </div>
      <SecondaryButton className="w-full py-2" disabled={applied} onClick={onApply}>
        {applied ? 'Saran sedang dipakai' : 'Pakai saran'}
      </SecondaryButton>
    </div>
  );
}
