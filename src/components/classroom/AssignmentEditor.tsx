// Editor tugas (guru): jenis, judul, item, pengaturan, jadwal, pratinjau soal, simpan/terbitkan.
// Layar penuh di z-[100] (dibuka dari layar Kelas z-[80]); pemilih item & konfirmasi di z-[110].
import React, { useEffect, useMemo, useState } from 'react';
import { Eye, Lock, PenLine, Plus, Send, Trash2, X } from 'lucide-react';
import {
  ASSIGNMENT_KIND_LABEL,
  type AssignmentKind,
  type AssignmentSettings,
  type AssignmentSummary,
  CLASSROOM_LIMITS,
  type QuizDirection,
  type QuizSettings,
  type ResultVisibility,
  draftProblem,
  fromLocalInput,
  itemFitsKind,
  normalizeSettings,
  toLocalInput,
} from '../../lib/classroomCore';
import { deleteAssignment, getAssignmentItems, saveAssignment, setAssignmentStatus } from '../../lib/classroom';
import type { PickItem } from '../../engine/classroom/itemSource';
import { buildQuiz, buildWritePlan } from '../../engine/classroom/quizBuilder';
import { getDistractorPool } from '../../engine/classroom/pool';
import { useBackButton } from '../../hooks/useBackButton';
import { playSound } from '../../utils/audio';
import {
  type ConfirmState, ConfirmDialog, ErrorNote, INPUT, InfoNote, LABEL, STITCH_CARD, ScreenShell, SecondaryButton, Spinner,
} from './ClassroomUi';
import { ItemPicker } from './ItemPicker';

const KINDS: { id: AssignmentKind; hint: string }[] = [
  { id: 'kotoba_quiz', hint: 'Arti, bahasa Jepang, atau cara baca kata' },
  { id: 'kanji_quiz', hint: 'Arti, bentuk, atau bacaan kanji' },
  { id: 'kanji_write', hint: 'Tulis di layar, urutan goresan dicek otomatis' },
];

const DIRECTIONS: { id: QuizDirection; label: string }[] = [
  { id: 'jp_id', label: 'Jepang → arti' },
  { id: 'id_jp', label: 'Arti → Jepang' },
  { id: 'kanji_reading', label: 'Cara baca' },
];

const SECONDS = [0, 10, 15, 20, 30, 45, 60, 90];

/** Item snapshot dari server -> bentuk PickItem untuk ditampilkan di editor. */
function toPick(ref_id: string, payload: PickItem['payload']): PickItem {
  if ('word' in payload) {
    return { ref_id, payload, label: payload.word, sub: `${payload.reading} · ${payload.meaningId}`, level: payload.jlpt ?? '' };
  }
  return { ref_id, payload, label: payload.character, sub: payload.meaningId, level: payload.jlpt ?? '' };
}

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
  const locked = Boolean(existing && (existing.submittedCount ?? 0) > 0);
  const [id, setId] = useState<string | null>(existing?.id ?? null);
  const [status, setStatus] = useState<AssignmentSummary['status']>(existing?.status ?? 'draft');
  const [kind, setKind] = useState<AssignmentKind>(existing?.kind ?? 'kotoba_quiz');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [instructions, setInstructions] = useState(existing?.instructions ?? '');
  const [items, setItems] = useState<PickItem[]>([]);
  const [itemsLoading, setItemsLoading] = useState(Boolean(existing));
  const [settings, setSettings] = useState<AssignmentSettings>(existing?.settings ?? normalizeSettings('kotoba_quiz', { directions: ['jp_id', 'id_jp'] }));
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

  const changeKind = (k: AssignmentKind) => {
    if (locked || k === kind) return;
    setKind(k);
    setItems(prev => prev.filter(i => itemFitsKind(k, i)));
    setSettings(prev => {
      if (k === 'kanji_write') return normalizeSettings(k, { repetitions: 1, showResultToStudent: prev.showResultToStudent });
      const dirs = prev.kind !== 'kanji_write' ? prev.directions : ['jp_id', 'id_jp'];
      return normalizeSettings(k, { ...(prev.kind !== 'kanji_write' ? prev : {}), directions: dirs });
    });
    if (!title.trim() || KINDS.some(x => title === ASSIGNMENT_KIND_LABEL[x.id])) setTitle(ASSIGNMENT_KIND_LABEL[k]);
  };

  const quiz = settings.kind !== 'kanji_write' ? settings as QuizSettings : null;
  const patch = (p: Partial<Record<string, unknown>>) => setSettings(prev => normalizeSettings(kind, { ...prev, ...p }));

  const toggleDir = (d: QuizDirection) => {
    if (!quiz) return;
    const has = quiz.directions.includes(d);
    if (has && quiz.directions.length === 1) return; // minimal satu arah
    patch({ directions: has ? quiz.directions.filter(x => x !== d) : [...quiz.directions, d] });
  };

  const problem = draftProblem({ title, itemCount: items.length, opensAt: fromLocalInput(opensAt), dueAt: fromLocalInput(dueAt) });

  const save = async (publish: boolean): Promise<boolean> => {
    if (problem) { setError(problem); return false; }
    setBusy(true);
    setError(null);
    setSavedNote(null);
    const res = await saveAssignment(classId, {
      id, kind, title, instructions, settings,
      items: items.map(i => ({ ref_id: i.ref_id, payload: i.payload })),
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

  const previewQuestions = useMemo(() => {
    if (!preview || items.length === 0) return null;
    const asItems = items.map((i, position) => ({ position, ref_id: i.ref_id, payload: i.payload }));
    if (settings.kind === 'kanji_write') return { write: buildWritePlan(1, settings, asItems).slice(0, 10) };
    return { quiz: buildQuiz({ seed: 1, settings, items: asItems, pool: getDistractorPool() }).slice(0, 3) };
  }, [preview, items, settings]);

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
              Jenis, item, dan pengaturan soal dikunci agar nilai tetap adil. Judul, instruksi, jadwal, dan jumlah percobaan masih bisa diubah.
            </InfoNote>
          )}

          {/* Jenis */}
          <fieldset className="space-y-2" disabled={locked}>
            <legend className={LABEL}>Jenis tugas</legend>
            <div className="grid sm:grid-cols-3 gap-2">
              {KINDS.map(k => (
                <button key={k.id} type="button" onClick={() => changeKind(k.id)} aria-pressed={kind === k.id}
                  className={`${STITCH_CARD} p-3 text-left transition-colors disabled:opacity-60 ${kind === k.id ? '!border-solid !border-gold/70 bg-surface-elevated' : ''}`}>
                  <span className="block text-sm font-bold text-text-primary">{ASSIGNMENT_KIND_LABEL[k.id]}</span>
                  <span className="block text-[11px] text-text-secondary leading-snug">{k.hint}</span>
                </button>
              ))}
            </div>
          </fieldset>

          {/* Judul & instruksi */}
          <label className="block space-y-1.5">
            <span className={LABEL}>Judul</span>
            <input value={title} onChange={e => setTitle(e.target.value.slice(0, CLASSROOM_LIMITS.maxTitleLength))}
              placeholder="mis. Kosakata Bab 3: Makanan" className={INPUT} />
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
                <SecondaryButton onClick={() => setPicker(true)}><Plus className="w-3.5 h-3.5" /> Pilih item</SecondaryButton>
              )}
            </div>
            {itemsLoading ? <Spinner /> : items.length === 0 ? (
              <InfoNote>Belum ada item. Tekan <b>Pilih item</b> untuk memilih dari kamus SevnQuest.</InfoNote>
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

          {/* Pengaturan soal */}
          <fieldset className="space-y-3" disabled={locked}>
            <legend className={LABEL}>Pengaturan soal</legend>
            {quiz ? (
              <>
                <div className="space-y-1.5">
                  <span className="text-xs text-text-secondary">Arah soal (diacak per soal)</span>
                  <div className="flex flex-wrap gap-1.5">
                    {DIRECTIONS.map(d => (
                      <button key={d.id} type="button" aria-pressed={quiz.directions.includes(d.id)} onClick={() => toggleDir(d.id)}
                        className={`ui-chip px-3 py-1.5 rounded-full text-xs font-bold ${quiz.directions.includes(d.id) ? 'is-active' : ''}`}>{d.label}</button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1.5">
                    <span className="text-xs text-text-secondary">Cara menjawab</span>
                    <select value={quiz.answerMode} onChange={e => patch({ answerMode: e.target.value })} className={INPUT}>
                      <option value="choice">Pilihan ganda</option>
                      <option value="typed">Ketik jawaban</option>
                    </select>
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs text-text-secondary">Waktu per soal</span>
                    <select value={quiz.secondsPerQuestion} onChange={e => patch({ secondsPerQuestion: Number(e.target.value) })} className={INPUT}>
                      {SECONDS.map(s => <option key={s} value={s}>{s === 0 ? 'Tanpa batas' : `${s} detik`}</option>)}
                    </select>
                  </label>
                </div>
              </>
            ) : (
              <label className="block space-y-1.5">
                <span className="text-xs text-text-secondary">Tiap karakter ditulis</span>
                <select value={settings.kind === 'kanji_write' ? settings.repetitions : 1}
                  onChange={e => patch({ repetitions: Number(e.target.value) })} className={INPUT}>
                  {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} kali</option>)}
                </select>
                <span className="block text-[11px] text-text-muted">Tanpa contoh garis dan tanpa animasi goresan selama tugas.</span>
              </label>
            )}
            <label className="block space-y-1.5">
              <span className="text-xs text-text-secondary">Setelah mengumpulkan, siswa melihat</span>
              <select value={settings.showResultToStudent} onChange={e => patch({ showResultToStudent: e.target.value as ResultVisibility })} className={INPUT}>
                <option value="score_and_answers">Nilai + jawaban benar</option>
                <option value="score">Nilai saja</option>
              </select>
            </label>
          </fieldset>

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
            <label className="block space-y-1.5">
              <span className="text-xs text-text-secondary">Kesempatan mengerjakan</span>
              <select value={maxAttempts} onChange={e => setMaxAttempts(Number(e.target.value))} className={INPUT}>
                {[1, 2, 3, 5, 10].filter(n => !locked || n >= (existing?.maxAttempts ?? 1)).map(n => (
                  <option key={n} value={n}>{n === 1 ? '1 kali' : `${n} kali (nilai terbaik dipakai)`}</option>
                ))}
              </select>
            </label>
            <p className="text-[11px] text-text-muted">Pengumpulan setelah tenggat tetap diterima dan ditandai terlambat, kecuali tugas ditutup.</p>
          </section>

          {/* Pratinjau */}
          {items.length > 0 && (
            <section className="space-y-2">
              <SecondaryButton onClick={() => setPreview(p => !p)} aria-expanded={preview}>
                <Eye className="w-3.5 h-3.5" /> {preview ? 'Sembunyikan pratinjau' : 'Pratinjau soal'}
              </SecondaryButton>
              {previewQuestions?.quiz?.map((q, n) => (
                <div key={q.position} className={`${STITCH_CARD} p-3 space-y-2`}>
                  <div className="text-[11px] text-text-secondary">Soal {n + 1} · {q.instruction}</div>
                  <div className="text-xl font-bold text-text-primary" lang="ja">{q.prompt}</div>
                  {q.choices ? (
                    <div className="grid grid-cols-2 gap-1.5">
                      {q.choices.map(c => (
                        <span key={c} className={`rounded-xl px-2.5 py-1.5 text-xs border ${c === q.expected ? 'border-gold/70 text-text-primary' : 'border-border-subtle text-text-secondary'}`}>{c}</span>
                      ))}
                    </div>
                  ) : <div className="text-xs text-text-secondary">Jawaban: {q.expected}</div>}
                </div>
              ))}
              {previewQuestions?.write && (
                <div className={`${STITCH_CARD} p-3 text-sm text-text-primary`} lang="ja">
                  Urutan menulis: {previewQuestions.write.map(s => s.character).join(' ')}{items.length * (settings.kind === 'kanji_write' ? settings.repetitions : 1) > 10 ? ' …' : ''}
                </div>
              )}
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
          kind={kind}
          defaultLevel={classLevel}
          selected={items}
          onChange={setItems}
          onClose={() => setPicker(false)}
        />
      )}
      {confirm && <ConfirmDialog state={confirm} onDone={() => setConfirm(null)} z="z-[110]" />}
    </>
  );
};

