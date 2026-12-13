// Editor tugas "Isi Rumpang Dokkai" (guru): pilih kalimat / bacaan dokkai, app melubangi kata-katanya,
// guru bisa mengacak ulang rumpang per soal, lalu simpan/terbitkan. Soal disimpan sebagai snapshot
// (assignment_items.payload) sehingga tidak berubah walau data dokkai diperbarui.
// Layar penuh z-[100] (dibuka dari layar Kelas z-[80]); konfirmasi z-[110].
import React, { useEffect, useMemo, useState } from 'react';
import { Check, Lock, Plus, RefreshCw, Search, Send, TextCursorInput, Trash2, X } from 'lucide-react';
import {
  type AssignmentSummary,
  type ClozePayload,
  type ClozeSettings,
  CLASSROOM_LIMITS,
  type ResultVisibility,
  draftProblem,
  fromLocalInput,
  toLocalInput,
  validateItems,
} from '../../lib/classroomCore';
import { deleteAssignment, getAssignmentItems, saveAssignment, setAssignmentStatus } from '../../lib/classroom';
import { buildForTeacher, exerciseToPayload, searchCloze } from '../../engine/cloze/assignment';
import type { ClozeLevelFilter } from '../../engine/cloze/builder';
import type { ClozeKind } from '../../engine/cloze/types';
import { useBackButton } from '../../hooks/useBackButton';
import { playSound } from '../../utils/audio';
import {
  type ConfirmState, ConfirmDialog, ErrorNote, INPUT, InfoNote, LABEL, STITCH_CARD, ScreenShell, SecondaryButton, Spinner,
} from './ClassroomUi';

interface Picked { ref_id: string; payload: ClozePayload }

const LEVELS: { id: ClozeLevelFilter; label: string }[] = [
  { id: 'ALL', label: 'Semua level' },
  { id: 'N5_N4', label: 'N5 & N4' },
  { id: 'N3', label: 'N3' },
  { id: 'N2', label: 'N2' },
  { id: 'N1', label: 'N1' },
];

/** Teks soal dengan jawaban disorot (pratinjau guru). */
function Preview({ payload }: { payload: ClozePayload }) {
  return (
    <p className="text-sm leading-loose text-text-primary" lang="ja">
      {payload.parts.map((part, i) => (
        <React.Fragment key={i}>
          {part}
          {i < payload.answers.length && (
            <span className="inline-block mx-0.5 px-1.5 rounded-md border border-dashed border-gold/70 text-gold font-bold">{payload.answers[i]}</span>
          )}
        </React.Fragment>
      ))}
    </p>
  );
}

export interface ClozeAssignmentEditorProps {
  classId: string;
  existing: AssignmentSummary | null;
  soundEnabled?: boolean;
  onClose: () => void;
  /** Dipanggil setelah simpan/terbit/tutup/hapus agar daftar dimuat ulang. */
  onChanged: () => void;
}

export const ClozeAssignmentEditor: React.FC<ClozeAssignmentEditorProps> = ({ classId, existing, soundEnabled, onClose, onChanged }) => {
  const locked = Boolean(existing && (existing.hasWork ?? (existing.submittedCount ?? 0) > 0));
  const [id, setId] = useState<string | null>(existing?.id ?? null);
  const [status, setStatus] = useState<AssignmentSummary['status']>(existing?.status ?? 'draft');
  const [showResult, setShowResult] = useState<ResultVisibility>(existing?.settings.showResultToStudent ?? 'score_and_answers');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [instructions, setInstructions] = useState(existing?.instructions ?? '');
  const [items, setItems] = useState<Picked[]>([]);
  const [itemsLoading, setItemsLoading] = useState(Boolean(existing));
  const [opensAt, setOpensAt] = useState(toLocalInput(existing?.opensAt));
  const [dueAt, setDueAt] = useState(toLocalInput(existing?.dueAt));
  const [maxAttempts, setMaxAttempts] = useState(existing?.maxAttempts ?? 1);
  const [kind, setKind] = useState<ClozeKind>('sentence');
  const [level, setLevel] = useState<ClozeLevelFilter>('ALL');
  const [query, setQuery] = useState('');
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  useBackButton(true, () => { onClose(); }, 'classroom_editor');

  useEffect(() => {
    if (!existing) return;
    let alive = true;
    void getAssignmentItems(existing.id).then(res => {
      if (!alive) return;
      setItemsLoading(false);
      if (res.ok) setItems(res.data.map(i => ({ ref_id: i.ref_id, payload: i.payload as unknown as ClozePayload })));
      else setError(res.error);
    });
    return () => { alive = false; };
  }, [existing]);

  const found = useMemo(() => searchCloze({ kind, level, query, limit: 30 }), [kind, level, query]);
  const taken = useMemo(() => new Set(items.map(i => i.ref_id)), [items]);
  const full = items.length >= CLASSROOM_LIMITS.maxItems;

  const add = (candidateId: string) => {
    if (locked || full || taken.has(candidateId)) return;
    const ex = buildForTeacher(candidateId, 0);
    if (!ex) return;
    playSound('click', soundEnabled);
    setItems(prev => [...prev, { ref_id: candidateId, payload: exerciseToPayload(ex) }]);
    setSavedNote(null);
  };
  const reshuffle = (n: number) => {
    const it = items[n];
    const ex = buildForTeacher(it.ref_id, Math.floor(Math.random() * 100000) + 1);
    if (!ex) return;
    playSound('click', soundEnabled);
    setItems(prev => prev.map((p, i) => (i === n ? { ref_id: p.ref_id, payload: exerciseToPayload(ex) } : p)));
  };
  const remove = (n: number) => setItems(prev => prev.filter((_, i) => i !== n));

  const settings: ClozeSettings = { kind: 'cloze', showResultToStudent: showResult };
  const problem = draftProblem({ title, itemCount: items.length, opensAt: fromLocalInput(opensAt), dueAt: fromLocalInput(dueAt) })
    ?? (locked ? null : validateItems('cloze', items));
  const totalBlanks = items.reduce((a, i) => a + i.payload.answers.length, 0);

  const save = async (publish: boolean): Promise<boolean> => {
    if (problem) { setError(problem); return false; }
    setBusy(true);
    setError(null);
    setSavedNote(null);
    const res = await saveAssignment(classId, {
      id, kind: 'cloze', title, instructions,
      settings: locked && existing ? existing.settings : settings,
      items, opensAt: fromLocalInput(opensAt), dueAt: fromLocalInput(dueAt), maxAttempts,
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
        title={id ? 'Ubah Tugas Rumpang' : 'Tugas Isi Rumpang'}
        subtitle={status === 'draft' ? 'Draf: belum terlihat siswa' : status === 'published' ? 'Terbit' : 'Ditutup'}
        icon={TextCursorInput}
        onClose={onClose}
        titleId="cloze-editor-title"
        footer={footer}
        z="z-[100]"
      >
        <div className="space-y-5">
          {locked && (
            <InfoNote>
              <span className="inline-flex items-center gap-1.5 font-bold text-text-primary"><Lock className="w-3.5 h-3.5" /> Sudah dikerjakan siswa.</span>{' '}
              Soal dikunci agar nilai tetap adil. Judul, instruksi, jadwal, dan jumlah percobaan masih bisa diubah.
            </InfoNote>
          )}

          <label className="block space-y-1.5">
            <span className={LABEL}>Judul</span>
            <input value={title} onChange={e => setTitle(e.target.value.slice(0, CLASSROOM_LIMITS.maxTitleLength))}
              placeholder="mis. Latihan rumpang bacaan N4" className={INPUT} />
          </label>
          <label className="block space-y-1.5">
            <span className={LABEL}>Instruksi untuk siswa (opsional)</span>
            <textarea value={instructions} onChange={e => setInstructions(e.target.value.slice(0, CLASSROOM_LIMITS.maxInstructionsLength))}
              rows={2} className={INPUT} placeholder="mis. Seret kata ke tempat yang tepat." />
          </label>

          {/* Soal terpilih */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className={LABEL}>Soal terpilih ({items.length}/{CLASSROOM_LIMITS.maxItems})</span>
              {items.length > 0 && <span className="text-[11px] text-text-muted font-mono">{totalBlanks} rumpang</span>}
            </div>
            {itemsLoading ? <Spinner /> : items.length === 0 ? (
              <InfoNote>Belum ada soal. Cari kalimat atau bacaan di bawah lalu tekan Tambah.</InfoNote>
            ) : (
              <ul className="space-y-2">
                {items.map((it, n) => (
                  <li key={it.ref_id} className={`${STITCH_CARD} p-3 space-y-2`}>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-text-secondary">
                      <span className="font-bold uppercase tracking-wider font-heading truncate">
                        {n + 1}. {it.payload.kind === 'dokkai' ? 'Dokkai' : 'Kalimat'}{it.payload.level ? ` · ${it.payload.level}` : ''} · {it.payload.answers.length} rumpang
                      </span>
                      {!locked && (
                        <span className="flex items-center gap-1.5 shrink-0">
                          <button type="button" onClick={() => reshuffle(n)} title="Acak ulang rumpang" aria-label="Acak ulang rumpang"
                            className="btn-physical-secondary w-8 h-8 rounded-lg flex items-center justify-center p-0"><RefreshCw className="w-3.5 h-3.5" /></button>
                          <button type="button" onClick={() => remove(n)} title="Hapus soal" aria-label="Hapus soal"
                            className="btn-physical-secondary w-8 h-8 rounded-lg flex items-center justify-center p-0"><X className="w-3.5 h-3.5" /></button>
                        </span>
                      )}
                    </div>
                    <Preview payload={it.payload} />
                    {(it.payload.decoys?.length ?? 0) > 0 && (
                      <p className="text-[11px] text-text-muted">Pengecoh: {it.payload.decoys!.join('、')}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Cari soal */}
          {!locked && (
            <section className="space-y-2">
              <span className={LABEL}>Tambah soal</span>
              <div className="grid grid-cols-2 gap-2">
                {([['sentence', 'Kalimat Rumpang', '4 kata di tengah kalimat'], ['dokkai', 'Dokkai Rumpang', 'Bacaan dilubangi 4–8 kata']] as const).map(([k, label, hint]) => (
                  <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
                    className={`${STITCH_CARD} p-3 text-left transition-colors ${kind === k ? '!border-solid !border-gold/70 bg-surface-elevated' : ''}`}>
                    <span className="block text-sm font-bold text-text-primary">{label}</span>
                    <span className="block text-[11px] text-text-secondary leading-snug">{hint}</span>
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <select value={level} onChange={e => setLevel(e.target.value as ClozeLevelFilter)} className={`${INPUT} !w-auto`} aria-label="Level">
                  {LEVELS.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
                </select>
                <label className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
                  <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Cari kata / judul…" className={`${INPUT} !pl-9`} />
                </label>
              </div>
              <p className="text-[11px] text-text-muted">{found.total} cocok{found.total > found.items.length ? ` · menampilkan ${found.items.length} pertama, persempit dengan pencarian` : ''}</p>
              <ul className="space-y-1.5 max-h-80 overflow-y-auto overscroll-contain pr-1">
                {found.items.map(c => {
                  const picked = taken.has(c.id);
                  return (
                    <li key={c.id} className={`${STITCH_CARD} px-3 py-2 flex items-center gap-2`}>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-text-secondary font-heading">{c.level} · {c.title}</span>
                        <span className="block text-sm text-text-primary line-clamp-2" lang="ja">{c.text}</span>
                      </span>
                      <button type="button" disabled={picked || full} onClick={() => add(c.id)}
                        aria-label={picked ? 'Sudah dipilih' : 'Tambah soal'}
                        className="btn-physical-secondary h-8 px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 shrink-0 disabled:opacity-50">
                        {picked ? <><Check className="w-3.5 h-3.5" /> Dipilih</> : <><Plus className="w-3.5 h-3.5" /> Tambah</>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <label className="block space-y-1.5">
            <span className="text-xs text-text-secondary">Setelah mengumpulkan, siswa melihat</span>
            <select value={showResult} disabled={locked} onChange={e => setShowResult(e.target.value as ResultVisibility)} className={INPUT}>
              <option value="score_and_answers">Nilai + jawaban benar</option>
              <option value="score">Nilai saja</option>
            </select>
          </label>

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
            <p className="text-[11px] text-text-muted">Nilai = persentase rumpang yang benar. Urutan kata di bank diacak berbeda untuk tiap siswa.</p>
          </section>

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
      {confirm && <ConfirmDialog state={confirm} onDone={() => setConfirm(null)} z="z-[110]" />}
    </>
  );
};
