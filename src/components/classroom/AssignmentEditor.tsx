// Editor tugas (guru): isi (kosakata / kanji-kana), judul, item, langkah kustom + saran, jadwal, pratinjau,
// simpan/terbitkan. Layar penuh di z-[100] (dibuka dari layar Kelas z-[80]); pemilih item & konfirmasi di z-[110].
import React, { useEffect, useMemo, useState } from 'react';
import { Bot, Eye, Lock, PenLine, Plus, Send, Trash2, X } from 'lucide-react';
import {
  type AssignmentSummary,
  type ChecklistActivity,
  type ChecklistSettings,
  CLASSROOM_LIMITS,
  checklistProblem,
  suggestActivities,
  type ContentType,
  type CustomSettings,
  type KotobaPayload,
  type ResultVisibility,
  type StepConfig,
  customProblem,
  describeStep,
  draftProblem,
  estimateMinutes,
  fromLocalInput,
  itemFitsContent,
  legacyToCustom,
  suggestSteps,
  toLocalInput,
  writeCharsOfWord,
} from '../../lib/classroomCore';
import { deleteAssignment, getAssignmentItems, saveAssignment, setAssignmentStatus } from '../../lib/classroom';
import { type PickItem, withWriteStrokes } from '../../engine/classroom/itemSource';
import { buildCustomPlan } from '../../engine/classroom/quizBuilder';
import { getDistractorPool } from '../../engine/classroom/pool';
import { useBackButton } from '../../hooks/useBackButton';
import { playSound } from '../../utils/audio';
import {
  type ConfirmState, ConfirmDialog, ErrorNote, INPUT, InfoNote, LABEL, STITCH_CARD, ScreenShell, SecondaryButton, Spinner,
} from './ClassroomUi';
import { ItemPicker } from './ItemPicker';
import { StepsEditor, SuggestionCard } from './StepsEditor';
import { ActivitiesEditor, ActivitySuggestion } from './ActivitiesEditor';
import { AiTaskMaker } from './AiTaskMaker';

const CONTENTS: { id: ContentType; label: string; hint: string }[] = [
  { id: 'kotoba', label: 'Kosakata', hint: 'Kata dari kamus: menulis kata utuh, kuis arti / bahasa Jepang / cara baca' },
  { id: 'kanji', label: 'Kanji & kana', hint: 'Satu huruf per item: menulis huruf, kuis arti / bentuk / bacaan' },
];

/** Item snapshot dari server -> bentuk PickItem untuk ditampilkan di editor. */
function toPick(ref_id: string, payload: PickItem['payload']): PickItem {
  if ('word' in payload) {
    return { ref_id, payload, label: payload.word, sub: `${payload.reading} · ${payload.meaningId}`, level: payload.jlpt ?? '' };
  }
  return { ref_id, payload, label: payload.character, sub: payload.meaningId, level: payload.jlpt ?? '' };
}

function hasKanji(items: readonly PickItem[], content: ContentType): boolean {
  return items.some(i => (content === 'kotoba'
    ? writeCharsOfWord((i.payload as KotobaPayload).word).some(ch => /[\u3400-\u9fff]/.test(ch))
    : !i.ref_id.startsWith('kana:')));
}

const sameSteps = (a: readonly unknown[], b: readonly unknown[]) => JSON.stringify(a) === JSON.stringify(b);

export interface AssignmentEditorProps {
  classId: string;
  classLevel: string | null;
  existing: AssignmentSummary | null;
  soundEnabled?: boolean;
  onClose: () => void;
  /** Dipanggil setelah simpan/terbit/tutup/hapus agar daftar dimuat ulang. */
  onChanged: () => void;
}

export const AssignmentEditor: React.FC<AssignmentEditorProps> = ({ classId, classLevel, existing, soundEnabled, onClose, onChanged }) => {
  const locked = Boolean(existing && (existing.hasWork ?? (existing.submittedCount ?? 0) > 0));
  const [id, setId] = useState<string | null>(existing?.id ?? null);
  const [status, setStatus] = useState<AssignmentSummary['status']>(existing?.status ?? 'draft');
  /** Tugas baru = checklist aktivitas. Tugas langkah (kustom/lama) tetap bisa dibuka dan diubah seperti dulu. */
  const isChecklist = !existing || existing.settings.kind === 'checklist';
  const existingChecklist = existing?.settings.kind === 'checklist' ? existing.settings : null;
  const initial = existing ? (existingChecklist ?? legacyToCustom(existing.settings)) : null;
  const [content, setContent] = useState<ContentType>(initial?.content ?? 'kotoba');
  const [steps, setSteps] = useState<StepConfig[]>(existing && !existingChecklist ? legacyToCustom(existing.settings).steps : []);
  const [activities, setActivities] = useState<ChecklistActivity[]>(existingChecklist?.activities ?? []);
  const [aiOpen, setAiOpen] = useState(false);
  /** Guru sudah mengubah langkah sendiri: saran tidak lagi diterapkan otomatis saat item berubah. */
  const [stepsTouched, setStepsTouched] = useState(Boolean(existing));
  const [showResult, setShowResult] = useState<ResultVisibility>(initial?.showResultToStudent ?? 'score_and_answers');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [instructions, setInstructions] = useState(existing?.instructions ?? '');
  const [items, setItems] = useState<PickItem[]>([]);
  const [itemsLoading, setItemsLoading] = useState(Boolean(existing));
  const [opensAt, setOpensAt] = useState(toLocalInput(existing?.opensAt));
  const [dueAt, setDueAt] = useState(toLocalInput(existing?.dueAt));
  const [maxAttempts, setMaxAttempts] = useState(existing?.maxAttempts ?? 1);
  const [picker, setPicker] = useState(false);
  const [preview, setPreview] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  useBackButton(true, () => { onClose(); }, 'classroom_editor');
  useBackButton(picker, () => { setPicker(false); }, 'classroom_picker');
  useBackButton(aiOpen, () => { setAiOpen(false); }, 'classroom_ai_maker');

  useEffect(() => {
    if (!existing) return;
    let alive = true;
    void getAssignmentItems(existing.id).then(res => {
      if (!alive) return;
      setItemsLoading(false);
      if (res.ok) setItems(res.data.map(i => toPick(i.ref_id, i.payload as PickItem['payload'])));
      else setError(res.error);
    });
    return () => { alive = false; };
  }, [existing]);

  const itemsHaveKanji = useMemo(() => hasKanji(items, content), [items, content]);
  const suggestion = useMemo(
    () => suggestSteps({ content, itemCount: items.length, hasKanji: itemsHaveKanji }),
    [content, items.length, itemsHaveKanji],
  );
  const activitySuggestion = useMemo(
    () => suggestActivities({ content, itemCount: items.length, hasKanji: itemsHaveKanji }),
    [content, items.length, itemsHaveKanji],
  );
  // Selama guru belum menyusun sendiri, langkah/aktivitas mengikuti saran (berubah saat item bertambah/berkurang).
  useEffect(() => {
    if (stepsTouched || items.length === 0) return;
    if (isChecklist) setActivities(activitySuggestion); else setSteps(suggestion);
  }, [suggestion, activitySuggestion, stepsTouched, items.length, isChecklist]);

  const changeContent = (c: ContentType) => {
    if (locked || c === content) return;
    setContent(c);
    setItems(prev => prev.filter(i => itemFitsContent(c, i)));
    setStepsTouched(false);
  };

  const settings: CustomSettings = { kind: 'custom', content, steps, showResultToStudent: showResult };
  const checklistSettings: ChecklistSettings = { kind: 'checklist', content, activities, showResultToStudent: showResult };
  const hasQuiz = isChecklist ? activities.some(a => a.type === 'quiz') : true;
  const minutes = estimateMinutes(steps, items);

  const problem = draftProblem({ title, itemCount: items.length, opensAt: fromLocalInput(opensAt), dueAt: fromLocalInput(dueAt) })
    ?? (locked ? null : isChecklist ? checklistProblem(checklistSettings) : customProblem(settings));

  const save = async (publish: boolean): Promise<boolean> => {
    if (problem) { setError(problem); return false; }
    setBusy(true);
    setError(null);
    setSavedNote(null);
    // Menulis di tugas langkah dinilai dari jumlah goresan; checklist memakai papan tulis Library.
    const needsStrokes = !isChecklist && content === 'kotoba' && steps.some(st => st.type === 'write');
    const res = await saveAssignment(classId, {
      // Tugas yang sudah dikerjakan: server hanya memakai judul/instruksi/jadwal/percobaan.
      id, kind: locked && existing ? existing.kind : isChecklist ? 'checklist' : 'custom', title, instructions,
      settings: locked && existing ? existing.settings : isChecklist ? checklistSettings : settings,
      items: items.map(i => ({ ref_id: i.ref_id, payload: needsStrokes ? withWriteStrokes(i.payload) : i.payload })),
      opensAt: fromLocalInput(opensAt), dueAt: fromLocalInput(dueAt), maxAttempts,
    });
    if (!res.ok) { setBusy(false); setError(res.error); playSound('wrong', soundEnabled); return false; }
    setId(res.data);
    if (publish && status !== 'published') {
      const pub = await setAssignmentStatus(res.data, 'published');
      if (!pub.ok) { setBusy(false); setError(pub.error); onChanged(); return false; }
      setStatus('published');
    }
    setBusy(false);
    playSound('correct', soundEnabled);
    onChanged();
    setSavedNote(publish ? 'Tugas diterbitkan. Siswa sudah bisa melihatnya.' : 'Tersimpan.');
    return true;
  };

  const changeStatus = async (next: 'published' | 'closed') => {
    if (!id) return;
    setBusy(true);
    setError(null);
    const res = await setAssignmentStatus(id, next);
    setBusy(false);
    if (!res.ok) { setError(res.error); return; }
    setStatus(next);
    setSavedNote(next === 'closed' ? 'Tugas ditutup. Siswa tidak bisa memulai pengerjaan baru.' : 'Tugas dibuka lagi.');
    onChanged();
  };

  const previewPlan = useMemo(() => {
    if (isChecklist || !preview || items.length === 0 || steps.length === 0) return null;
    const asItems = items.map((i, position) => ({ position, ref_id: i.ref_id, payload: i.payload }));
    return buildCustomPlan(1, settings, asItems, getDistractorPool());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview, items, steps, content]);

  const footer = (
    <div className="flex gap-2">
      {status === 'draft' ? (
        <>
          <SecondaryButton className="flex-1 py-3 text-sm" disabled={busy} onClick={() => void save(false)}>Simpan draf</SecondaryButton>
          <button type="button" disabled={busy || Boolean(problem)} onClick={() => void save(true)}
            className="flex-1 btn-cta py-3 text-sm font-heading font-black flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed">
            <Send className="w-4 h-4" /> Terbitkan
          </button>
        </>
      ) : (
        <>
          <SecondaryButton className="flex-1 py-3 text-sm" disabled={busy}
            onClick={() => void changeStatus(status === 'published' ? 'closed' : 'published')}>
            {status === 'published' ? 'Tutup tugas' : 'Buka lagi'}
          </SecondaryButton>
          <button type="button" disabled={busy || Boolean(problem)} onClick={() => void save(false)}
            className="flex-1 btn-physical-primary rounded-xl py-3 text-sm font-bold disabled:opacity-50">
            Simpan perubahan
          </button>
        </>
      )}
    </div>
  );

  return (
    <>
      <ScreenShell
        title={id ? 'Ubah Tugas' : 'Tugas Baru'}
        subtitle={status === 'draft' ? 'Draf: belum terlihat siswa' : status === 'published' ? 'Terbit' : 'Ditutup'}
        icon={PenLine}
        onClose={onClose}
        titleId="classroom-editor-title"
        footer={footer}
        z="z-[100]"
      >
        <div className="space-y-5">
          {locked && (
            <InfoNote>
              <span className="inline-flex items-center gap-1.5 font-bold text-text-primary"><Lock className="w-3.5 h-3.5" /> Sudah dikerjakan siswa.</span>{' '}
              Isi, item, dan langkah dikunci agar nilai tetap adil. Judul, instruksi, jadwal, dan jumlah percobaan masih bisa diubah.
            </InfoNote>
          )}

          {/* Isi tugas */}
          <fieldset className="space-y-2" disabled={locked}>
            <legend className={LABEL}>Isi tugas</legend>
            <div className="grid sm:grid-cols-2 gap-2">
              {CONTENTS.map(c => (
                <button key={c.id} type="button" onClick={() => changeContent(c.id)} aria-pressed={content === c.id}
                  className={`${STITCH_CARD} p-3 text-left transition-colors disabled:opacity-60 ${content === c.id ? '!border-solid !border-gold/70 bg-surface-elevated' : ''}`}>
                  <span className="block text-sm font-bold text-text-primary">{c.label}</span>
                  <span className="block text-[11px] text-text-secondary leading-snug">{c.hint}</span>
                </button>
              ))}
            </div>
          </fieldset>

          {/* Judul & instruksi */}
          <label className="block space-y-1.5">
            <span className={LABEL}>Judul</span>
            <input value={title} onChange={e => setTitle(e.target.value.slice(0, CLASSROOM_LIMITS.maxTitleLength))}
              placeholder="mis. Menghafal 10 kotoba Bab 3" className={INPUT} />
          </label>
          <label className="block space-y-1.5">
            <span className={LABEL}>Instruksi untuk siswa (opsional)</span>
            <textarea value={instructions} onChange={e => setInstructions(e.target.value.slice(0, CLASSROOM_LIMITS.maxInstructionsLength))}
              rows={2} placeholder="mis. Kerjakan sendiri, tanpa membuka buku." className={`${INPUT} resize-y`} />
          </label>

          {/* Item */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className={LABEL}>Item ({items.length}/{CLASSROOM_LIMITS.maxItems})</span>
              {!locked && (
                <span className="flex gap-1.5">
                  <SecondaryButton onClick={() => setAiOpen(true)}><Bot className="w-3.5 h-3.5" /> AI Task Maker</SecondaryButton>
                  <SecondaryButton onClick={() => setPicker(true)}><Plus className="w-3.5 h-3.5" /> Cari & pilih</SecondaryButton>
                </span>
              )}
            </div>
            {itemsLoading ? <Spinner /> : items.length === 0 ? (
              <InfoNote>Belum ada item. Tekan <b>AI Task Maker</b> lalu ketik topik (mis. "makanan"), atau <b>Cari & pilih</b> untuk mencari satu per satu dari kamus SevnQuest.</InfoNote>
            ) : (
              <ul className="flex flex-wrap gap-1.5" aria-label="Item terpilih">
                {items.map(i => (
                  <li key={i.ref_id} className="inline-flex items-center gap-1 rounded-full bg-surface-inset border border-dashed border-thread pl-3 pr-1 py-1">
                    <span className="text-sm font-bold text-text-primary" lang="ja" title={i.sub}>{i.label}</span>
                    {!locked && (
                      <button type="button" aria-label={`Hapus ${i.label}`} onClick={() => setItems(items.filter(x => x.ref_id !== i.ref_id))}
                        className="w-6 h-6 rounded-full flex items-center justify-center text-text-muted hover:text-text-primary">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Aktivitas (checklist) */}
          {isChecklist && (
            <section className="space-y-2">
              <span className={LABEL}>Yang harus dikerjakan siswa ({activities.length})</span>
              {!locked && (
                <ActivitySuggestion
                  itemCount={items.length}
                  content={content}
                  suggestion={activitySuggestion}
                  applied={sameSteps(activities, activitySuggestion)}
                  onApply={() => { setActivities(activitySuggestion); setStepsTouched(false); }}
                />
              )}
              <ActivitiesEditor content={content} hasKanji={itemsHaveKanji} itemCount={items.length} activities={activities} locked={locked}
                onChange={next => { setActivities(next); setStepsTouched(true); }} />
              {hasQuiz && (
                <label className="block space-y-1.5 pt-1">
                  <span className="text-xs text-text-secondary">Setelah kuis, siswa melihat</span>
                  <select value={showResult} disabled={locked} onChange={e => setShowResult(e.target.value as ResultVisibility)} className={INPUT}>
                    <option value="score_and_answers">Nilai + jawaban benar</option>
                    <option value="score">Nilai saja</option>
                  </select>
                </label>
              )}
              <p className="text-[11px] text-text-muted">
                Siswa melihat checklist ini dan deck tugas tersimpan di Buku Saku mereka. Tiap aktivitas membuka mode yang sudah ada
                dengan deck tugas. Kamu melihat progres tiap siswa dan memberi nilai akhir di laporan.
              </p>
            </section>
          )}

          {/* Langkah */}
          {!isChecklist && <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className={LABEL}>Langkah tugas ({steps.length})</span>
              {steps.length > 0 && items.length > 0 && <span className="text-[11px] text-text-muted">±{minutes} menit</span>}
            </div>
            {!locked && (
              <SuggestionCard
                itemCount={items.length}
                content={content}
                suggestion={suggestion}
                minutes={estimateMinutes(suggestion, items)}
                applied={sameSteps(steps, suggestion)}
                onApply={() => { setSteps(suggestion); setStepsTouched(false); }}
              />
            )}
            <StepsEditor content={content} steps={steps} locked={locked}
              onChange={next => { setSteps(next); setStepsTouched(true); }} />
            <label className="block space-y-1.5 pt-1">
              <span className="text-xs text-text-secondary">Setelah mengumpulkan, siswa melihat</span>
              <select value={showResult} disabled={locked} onChange={e => setShowResult(e.target.value as ResultVisibility)} className={INPUT}>
                <option value="score_and_answers">Nilai + jawaban benar</option>
                <option value="score">Nilai saja</option>
              </select>
            </label>
            <p className="text-[11px] text-text-muted">Nilai akhir = rata-rata langkah menulis dan kuis. Hafalan tidak dinilai.</p>
          </section>}

          {/* Jadwal */}
          <section className="space-y-3">
            <span className={LABEL}>Jadwal & percobaan</span>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="block space-y-1.5">
                <span className="text-xs text-text-secondary">Dibuka (kosong = langsung)</span>
                <input type="datetime-local" value={opensAt} onChange={e => setOpensAt(e.target.value)} className={INPUT} />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs text-text-secondary">Tenggat (kosong = tanpa tenggat)</span>
                <input type="datetime-local" value={dueAt} onChange={e => setDueAt(e.target.value)} className={INPUT} />
              </label>
            </div>
            {hasQuiz && <label className="block space-y-1.5">
              <span className="text-xs text-text-secondary">{isChecklist ? 'Kesempatan mengerjakan kuis' : 'Kesempatan mengerjakan'}</span>
              <select value={maxAttempts} onChange={e => setMaxAttempts(Number(e.target.value))} className={INPUT}>
                {[1, 2, 3, 5, 10].filter(n => !locked || n >= (existing?.maxAttempts ?? 1)).map(n => (
                  <option key={n} value={n}>{n === 1 ? '1 kali' : `${n} kali (nilai terbaik dipakai)`}</option>
                ))}
              </select>
            </label>}
            <p className="text-[11px] text-text-muted">Pengumpulan setelah tenggat tetap diterima dan ditandai terlambat, kecuali tugas ditutup.</p>
          </section>

          {/* Pratinjau */}
          {items.length > 0 && !isChecklist && (
            <section className="space-y-2">
              <SecondaryButton onClick={() => setPreview(p => !p)} aria-expanded={preview}>
                <Eye className="w-3.5 h-3.5" /> {preview ? 'Sembunyikan pratinjau' : 'Pratinjau langkah'}
              </SecondaryButton>
              {previewPlan?.map(run => (
                <div key={run.stepIndex} className={`${STITCH_CARD} p-3 space-y-2`}>
                  <div className="text-[11px] font-bold text-text-secondary">Langkah {run.stepIndex + 1} · {describeStep(steps[run.stepIndex])}</div>
                  {run.type === 'study' && (
                    <div className="text-sm text-text-primary" lang="ja">Kartu: {run.cards.slice(0, 6).map(c => toPick(c.ref_id, c.payload as PickItem['payload']).label).join(' · ')}{run.cards.length > 6 ? ' …' : ''}</div>
                  )}
                  {run.type === 'write' && (
                    <div className="text-sm text-text-primary" lang="ja">
                      Urutan menulis: {run.plan.slice(0, 12).map(w => w.character).join(' ')}{run.plan.length > 12 ? ' …' : ''}
                      <span className="block text-[11px] text-text-muted">{run.plan.length} huruf ditulis seluruhnya</span>
                    </div>
                  )}
                  {run.type === 'quiz' && run.questions[0] && (() => {
                    const q = run.questions[0];
                    return (
                      <>
                        <div className="text-[11px] text-text-secondary">{q.instruction}</div>
                        <div className="text-xl font-bold text-text-primary" lang="ja">{q.prompt}</div>
                        {q.choices ? (
                          <div className="grid grid-cols-2 gap-1.5">
                            {q.choices.map(c => (
                              <span key={c} className={`rounded-xl px-2.5 py-1.5 text-xs border ${c === q.expected ? 'border-gold/70 text-text-primary' : 'border-border-subtle text-text-secondary'}`}>{c}</span>
                            ))}
                          </div>
                        ) : <div className="text-xs text-text-secondary">Jawaban: {q.expected}</div>}
                      </>
                    );
                  })()}
                </div>
              ))}
              {preview && <p className="text-[11px] text-text-muted">Urutan soal dan pilihan jawaban diacak berbeda untuk tiap siswa.</p>}
            </section>
          )}

          <ErrorNote message={error} />
          {savedNote && <InfoNote><b className="text-text-primary">{savedNote}</b></InfoNote>}

          {id && !locked && (
            <div className="pt-2 border-t border-dashed border-thread">
              <SecondaryButton className="w-full py-2.5" onClick={() => setConfirm({
                title: 'Hapus tugas?',
                message: 'Tugas ini dihapus permanen. Tugas yang sudah dikerjakan siswa tidak bisa dihapus, hanya ditutup.',
                confirmLabel: 'Hapus',
                danger: true,
                run: async () => {
                  const r = await deleteAssignment(id);
                  if (!r.ok) return r.error;
                  onChanged();
                  onClose();
                  return null;
                },
              })}>
                <Trash2 className="w-4 h-4" /> Hapus tugas
              </SecondaryButton>
            </div>
          )}
        </div>
      </ScreenShell>

      {picker && (
        <ItemPicker
          content={content}
          defaultLevel={classLevel}
          selected={items}
          onChange={setItems}
          onClose={() => setPicker(false)}
        />
      )}
      {aiOpen && (
        <AiTaskMaker
          content={content}
          defaultLevel={classLevel}
          existingCount={items.length}
          onClose={() => setAiOpen(false)}
          onApply={(r, mode) => {
            setItems(prev => {
              if (mode === 'replace') return r.items;
              const have = new Set(prev.map(p => p.ref_id));
              return [...prev, ...r.items.filter(i => !have.has(i.ref_id))].slice(0, CLASSROOM_LIMITS.maxItems);
            });
            if (!title.trim()) setTitle(r.title);
            setAiOpen(false);
          }}
        />
      )}
      {confirm && <ConfirmDialog state={confirm} onDone={() => setConfirm(null)} z="z-[110]" />}
    </>
  );
};

