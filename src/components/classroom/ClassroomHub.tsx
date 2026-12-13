// Layar Kelas: daftar kelas (diikuti / diajar), detail kelas untuk guru dan siswa.
import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive, ArchiveRestore, BarChart3, ChevronRight, ClipboardList, Lock, LogOut, PenLine, Plus, QrCode, RefreshCw,
  School, TextCursorInput, Unlock, UserMinus, UserPlus, Users,
} from 'lucide-react';
import {
  describeAssignment,
  type AssignmentStatusForStudent,
  type AssignmentSummary,
  type ClassMember,
  type MyClasses,
  type StudyingClass,
  type TeachingClass,
  type ChecklistSettings,
  activityTarget,
  canStartAttempt,
  checklistStudentStatus,
  classroomRewardInputs,
  formatGrade,
  progressFor,
  formatJoinCode,
  studentAssignmentStatus,
} from '../../lib/classroomCore';
import {
  archiveClass,
  flushOutbox,
  leaveClass,
  listClassAssignments,
  listMembers,
  listMyClasses,
  regenerateJoinCode,
  removeMember,
  setJoinOpen,
} from '../../lib/classroom';
import { useBackButton } from '../../hooks/useBackButton';
import type { RewardHandler } from '../../engine/reward/types';
import { calculateQuizReward } from '../../utils/rewards';
import { playSound } from '../../utils/audio';
import {
  type ConfirmState, ConfirmDialog, ErrorNote, InfoNote, STITCH_CARD, ScreenShell, SecondaryButton, Spinner, formatDate,
} from './ClassroomUi';
import { CreateClassDialog, JoinClassDialog, ShareCodeDialog } from './ClassDialogs';
import { SaveToShelfButton } from './ShelfContext';

const AssignmentRunner = lazy(() => import('./AssignmentRunner').then(m => ({ default: m.AssignmentRunner })));
const ClassOverviewTable = lazy(() => import('./ClassReports').then(m => ({ default: m.ClassOverviewTable })));
const AssignmentReportScreen = lazy(() => import('./ClassReports').then(m => ({ default: m.AssignmentReportScreen })));
const ChecklistTask = lazy(() => import('./ChecklistTask').then(m => ({ default: m.ChecklistTask })));
const ClozeTask = lazy(() => import('./ClozeTask').then(m => ({ default: m.ClozeTask })));
const ClozeAssignmentEditor = lazy(() => import('./ClozeAssignmentEditor').then(m => ({ default: m.ClozeAssignmentEditor })));
const AssignmentEditor = lazy(() => import('./AssignmentEditor').then(m => ({ default: m.AssignmentEditor })));

type View = { type: 'list' } | { type: 'teach'; id: string } | { type: 'study'; id: string };
type Dialog =
  | { type: 'join'; code?: string }
  | { type: 'create' }
  | { type: 'share'; name: string; code: string; open: boolean }
  | { type: 'confirm'; state: ConfirmState };

export interface ClassroomHubProps {
  playerName: string;
  soundEnabled?: boolean;
  initialJoinCode?: string | null;
  onReward?: RewardHandler;
  onClose: () => void;
}

export const ClassroomHub: React.FC<ClassroomHubProps> = ({ playerName, soundEnabled, initialJoinCode, onReward, onClose }) => {
  const [classes, setClasses] = useState<MyClasses | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<View>({ type: 'list' });
  const [dialog, setDialog] = useState<Dialog | null>(initialJoinCode ? { type: 'join', code: initialJoinCode } : null);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoadError(null);
    const res = await listMyClasses();
    if (res.ok) setClasses(res.data);
    else setLoadError(res.error);
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  // Kirim ulang jawaban yang tertunda (offline) saat layar Kelas dibuka / koneksi kembali.
  const onRewardRef = useRef(onReward);
  onRewardRef.current = onReward;
  useEffect(() => {
    const flush = async () => {
      const done = await flushOutbox();
      if (done.length === 0) return;
      for (const { entry, result } of done) {
        const award = onRewardRef.current;
        if (!result.firstCompletion || !award) continue;
        const { totalQuestions, correctCount } = classroomRewardInputs(entry.itemCount, result.score);
        const r = calculateQuizReward({ level: entry.level ?? 'N5', totalQuestions, correctCount });
        award(r.totalExpGained, r.goldGained, { source: 'classroom_assignment', ref: entry.assignmentId, eventKey: entry.submissionId, note: entry.title });
      }
      setNotice(`${done.length} jawaban yang tertunda berhasil dikirim.`);
      void reload();
    };
    void flush();
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, [reload]);

  useBackButton(true, () => { onClose(); }, 'classroom_hub');
  useBackButton(view.type !== 'list', () => { setView({ type: 'list' }); }, 'classroom_detail');
  useBackButton(dialog !== null, () => { setDialog(null); }, 'classroom_dialog');

  const close = () => {
    playSound('click', soundEnabled);
    onClose();
  };
  const back = () => {
    playSound('click', soundEnabled);
    setView({ type: 'list' });
    setNotice(null);
    void reload();
  };

  const teaching = view.type === 'teach' ? classes?.teaching.find(c => c.id === view.id) : undefined;
  const studying = view.type === 'study' ? classes?.studying.find(c => c.id === view.id) : undefined;

  let body: React.ReactNode;
  let title = 'Kelas';
  let subtitle: React.ReactNode = 'Tugas dari guru, hafalan, dan menulis';
  if (!classes) {
    body = loadError ? (
      <div className="space-y-3">
        <ErrorNote message={loadError} />
        <SecondaryButton onClick={() => void reload()} className="w-full py-2.5"><RefreshCw className="w-4 h-4" /> Coba lagi</SecondaryButton>
      </div>
    ) : <Spinner />;
  } else if (teaching) {
    title = teaching.name;
    subtitle = <>Guru · {teaching.level ?? 'Umum'} · {teaching.memberCount} siswa</>;
    body = (
      <TeacherClassView
        cls={teaching}
        soundEnabled={soundEnabled}
        onShare={() => setDialog({ type: 'share', name: teaching.name, code: teaching.joinCode, open: teaching.joinOpen })}
        onConfirm={state => setDialog({ type: 'confirm', state })}
        onChanged={() => void reload()}
      />
    );
  } else if (studying) {
    title = studying.name;
    subtitle = <>{studying.teacherName ? `Guru: ${studying.teacherName}` : 'Siswa'} · {studying.level ?? 'Umum'}</>;
    body = (
      <StudentClassView
        cls={studying}
        notice={notice}
        soundEnabled={soundEnabled}
        onReward={onReward}
        onLeave={() => setDialog({
          type: 'confirm',
          state: {
            title: 'Keluar dari kelas?',
            message: `Kamu akan keluar dari "${studying.name}". Semua pengerjaan tugasmu di kelas ini ikut dihapus dan tidak bisa dikembalikan.`,
            confirmLabel: 'Keluar',
            danger: true,
            run: async () => {
              const res = await leaveClass(studying.id);
              if (!res.ok) return res.error;
              setView({ type: 'list' });
              setNotice(`Kamu sudah keluar dari "${studying.name}".`);
              await reload();
              return null;
            },
          },
        })}
      />
    );
  } else {
    body = (
      <ClassList
        classes={classes}
        notice={notice}
        onOpenStudy={id => { playSound('click', soundEnabled); setNotice(null); setView({ type: 'study', id }); }}
        onOpenTeach={id => { playSound('click', soundEnabled); setNotice(null); setView({ type: 'teach', id }); }}
      />
    );
  }

  const footer = view.type === 'list' && classes ? (
    <div className="grid grid-cols-2 gap-2">
      <SecondaryButton className="py-3 text-sm" onClick={() => { playSound('open_modal', soundEnabled); setDialog({ type: 'join' }); }}>
        <UserPlus className="w-4 h-4" /> Gabung kelas
      </SecondaryButton>
      <SecondaryButton className="py-3 text-sm" onClick={() => { playSound('open_modal', soundEnabled); setDialog({ type: 'create' }); }}>
        <Plus className="w-4 h-4" /> Buat kelas
      </SecondaryButton>
    </div>
  ) : undefined;

  return (
    <>
      <ScreenShell
        title={title}
        subtitle={subtitle}
        icon={School}
        onClose={close}
        onBack={view.type !== 'list' ? back : undefined}
        titleId="classroom-hub-title"
        footer={footer}
      >
        {body}
      </ScreenShell>

      {dialog?.type === 'join' && (
        <JoinClassDialog
          initialCode={dialog.code}
          defaultName={playerName}
          soundEnabled={soundEnabled}
          onClose={() => setDialog(null)}
          onJoined={async (classId, name) => {
            setDialog(null);
            await reload();
            setNotice(`Berhasil bergabung ke "${name}".`);
            setView({ type: 'study', id: classId });
          }}
        />
      )}
      {dialog?.type === 'create' && (
        <CreateClassDialog
          defaultTeacherName={playerName}
          soundEnabled={soundEnabled}
          onClose={() => setDialog(null)}
          onCreated={async (classId, joinCode, name) => {
            await reload();
            setView({ type: 'teach', id: classId });
            setDialog({ type: 'share', name, code: joinCode, open: true });
          }}
        />
      )}
      {dialog?.type === 'share' && (
        <ShareCodeDialog className={dialog.name} joinCode={dialog.code} joinOpen={dialog.open} onClose={() => setDialog(null)} />
      )}
      {dialog?.type === 'confirm' && <ConfirmDialog state={dialog.state} onDone={() => setDialog(null)} />}
    </>
  );
};

// --------------------------------------------------------------------------- Daftar kelas

function ClassList({
  classes, notice, onOpenStudy, onOpenTeach,
}: {
  classes: MyClasses;
  notice: string | null;
  onOpenStudy: (id: string) => void;
  onOpenTeach: (id: string) => void;
}) {
  const active = classes.teaching.filter(c => !c.archivedAt);
  const archived = classes.teaching.filter(c => c.archivedAt);
  const empty = classes.studying.length === 0 && classes.teaching.length === 0;

  return (
    <div className="space-y-5">
      {notice && <InfoNote>{notice}</InfoNote>}
      {empty && (
        <div className="text-center space-y-2 py-6">
          <School className="w-10 h-10 mx-auto text-gold" />
          <p className="text-sm font-bold text-text-primary font-heading">Belum ada kelas</p>
          <p className="text-xs text-text-secondary leading-relaxed max-w-sm mx-auto">
            <b>Siswa:</b> tekan <b>Gabung kelas</b> dan ketik kode dari gurumu.<br />
            <b>Guru:</b> tekan <b>Buat kelas</b>, bagikan kodenya, lalu beri tugas hafalan dan menulis yang dinilai otomatis.
          </p>
        </div>
      )}

      {classes.studying.length > 0 && (
        <Section title="Kelas yang saya ikuti">
          {classes.studying.map(c => (
            <ClassRow key={c.id} onClick={() => onOpenStudy(c.id)} title={c.name}
              meta={`${c.teacherName ? `Guru: ${c.teacherName} · ` : ''}${c.level ?? 'Umum'}`}
              badge={c.pendingCount > 0 ? <span className="rpg-badge-status">{c.pendingCount} tugas</span> : null} />
          ))}
        </Section>
      )}

      {active.length > 0 && (
        <Section title="Kelas yang saya ajar">
          {active.map(c => (
            <ClassRow key={c.id} onClick={() => onOpenTeach(c.id)} title={c.name}
              meta={`${c.level ?? 'Umum'} · ${c.memberCount} siswa · kode ${formatJoinCode(c.joinCode)}`}
              badge={!c.joinOpen ? <span className="ui-chip text-[10px] px-2 py-0.5"><Lock className="w-3 h-3 inline" /> ditutup</span> : null} />
          ))}
        </Section>
      )}

      {archived.length > 0 && (
        <Section title="Arsip">
          {archived.map(c => (
            <ClassRow key={c.id} onClick={() => onOpenTeach(c.id)} title={c.name} muted
              meta={`Diarsipkan ${formatDate(c.archivedAt)} · ${c.memberCount} siswa`} />
          ))}
        </Section>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-[11px] font-bold uppercase tracking-wider text-text-secondary font-heading">{title}</h3>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

function ClassRow({ title, meta, badge, muted, onClick }: {
  title: string; meta: string; badge?: React.ReactNode; muted?: boolean; onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick}
      className={`${STITCH_CARD} w-full p-3 flex items-center gap-3 text-left hover:bg-surface-elevated/60 transition-colors ${muted ? 'opacity-70' : ''}`}>
      <span className="w-9 h-9 ui-icon-box rounded-xl text-gold shrink-0"><Users className="w-4 h-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-text-primary truncate">{title}</span>
        <span className="block text-[11px] text-text-secondary truncate">{meta}</span>
      </span>
      {badge}
      <ChevronRight className="w-4 h-4 text-text-muted shrink-0" />
    </button>
  );
}

// --------------------------------------------------------------------------- Guru

function TeacherClassView({
  cls, soundEnabled, onShare, onConfirm, onChanged,
}: {
  cls: TeachingClass;
  soundEnabled?: boolean;
  onShare: () => void;
  onConfirm: (s: ConfirmState) => void;
  onChanged: () => void;
}) {
  const [tab, setTab] = useState<'members' | 'assignments' | 'overview'>('members');
  const [reportId, setReportId] = useState<string | null>(null);
  const [members, setMembers] = useState<ClassMember[] | null>(null);
  const [assignments, setAssignments] = useState<AssignmentSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<AssignmentSummary | 'new' | 'new_cloze' | null>(null);

  const loadMembers = useCallback(async () => {
    const res = await listMembers(cls.id);
    if (res.ok) setMembers(res.data); else setError(res.error);
  }, [cls.id]);
  const loadAssignments = useCallback(async () => {
    const res = await listClassAssignments(cls.id);
    if (res.ok) setAssignments(res.data); else setError(res.error);
  }, [cls.id]);

  useEffect(() => { void loadMembers(); void loadAssignments(); }, [loadMembers, loadAssignments]);

  const archived = Boolean(cls.archivedAt);

  const toggleJoin = async () => {
    setBusy(true);
    setError(null);
    const res = await setJoinOpen(cls.id, !cls.joinOpen);
    setBusy(false);
    if (!res.ok) setError(res.error);
    else { playSound('click', soundEnabled); onChanged(); }
  };

  return (
    <div className="space-y-4">
      {/* Kode kelas */}
      <div className={`${STITCH_CARD} p-4 space-y-3`}>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-text-secondary font-heading">Kode kelas</div>
            <div className={`font-mono text-2xl font-black tracking-[0.2em] ${cls.joinOpen && !archived ? 'text-gold' : 'text-text-muted line-through'}`}>
              {formatJoinCode(cls.joinCode)}
            </div>
          </div>
          {!archived && (
            <SecondaryButton onClick={onShare} className="shrink-0 py-2.5"><QrCode className="w-4 h-4" /> Bagikan</SecondaryButton>
          )}
        </div>
        {!archived && (
          <div className="flex flex-wrap gap-2">
            <SecondaryButton onClick={() => void toggleJoin()} disabled={busy}>
              {cls.joinOpen ? <><Lock className="w-3.5 h-3.5" /> Tutup pendaftaran</> : <><Unlock className="w-3.5 h-3.5" /> Buka pendaftaran</>}
            </SecondaryButton>
            <SecondaryButton onClick={() => onConfirm({
              title: 'Ganti kode kelas?',
              message: 'Kode lama tidak bisa dipakai lagi. Siswa yang sudah bergabung tetap di kelas.',
              confirmLabel: 'Ganti kode',
              run: async () => { const r = await regenerateJoinCode(cls.id); if (!r.ok) return r.error; onChanged(); return null; },
            })}>
              <RefreshCw className="w-3.5 h-3.5" /> Ganti kode
            </SecondaryButton>
          </div>
        )}
        {!cls.joinOpen && !archived && <p className="text-[11px] text-text-secondary">Pendaftaran ditutup: siswa baru tidak bisa bergabung.</p>}
      </div>

      <ErrorNote message={error} />

      {/* Tab */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-surface-inset border border-border-subtle" role="tablist">
        {([['members', `Siswa (${members?.length ?? cls.memberCount})`, Users], ['assignments', 'Tugas', ClipboardList], ['overview', 'Nilai', BarChart3]] as const).map(([id, label, Icon]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`rounded-xl py-2 text-xs font-bold flex items-center justify-center gap-1.5 ${
              tab === id ? 'bg-surface-elevated text-text-primary shadow-xs' : 'text-text-muted'}`}>
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      {tab === 'overview' ? (
        <Suspense fallback={<Spinner />}>
          <ClassOverviewTable classId={cls.id} onOpenReport={id => { playSound('open_modal', soundEnabled); setReportId(id); }} />
        </Suspense>
      ) : tab === 'members' ? (
        members === null ? <Spinner /> : members.length === 0 ? (
          <InfoNote>Belum ada siswa. Tekan <b>Bagikan</b> lalu kirim kode atau QR ke grup kelas.</InfoNote>
        ) : (
          <ul className="space-y-1.5">
            {members.map(m => (
              <li key={m.userId} className={`${STITCH_CARD} px-3 py-2.5 flex items-center gap-3`}>
                <span className="w-8 text-center font-mono text-xs text-text-secondary shrink-0">{m.studentNo ?? '-'}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-text-primary truncate">{m.displayName}</span>
                  <span className="block text-[11px] text-text-muted">Bergabung {formatDate(m.joinedAt)}</span>
                </span>
                <button type="button" title={`Keluarkan ${m.displayName}`} aria-label={`Keluarkan ${m.displayName}`}
                  className="btn-physical-secondary w-8 h-8 rounded-xl flex items-center justify-center p-0 shrink-0"
                  onClick={() => onConfirm({
                    title: 'Keluarkan siswa?',
                    message: `${m.displayName} akan dikeluarkan dari kelas dan semua pengerjaannya di kelas ini dihapus.`,
                    confirmLabel: 'Keluarkan',
                    danger: true,
                    run: async () => {
                      const r = await removeMember(cls.id, m.userId);
                      if (!r.ok) return r.error;
                      await loadMembers();
                      onChanged();
                      return null;
                    },
                  })}>
                  <UserMinus className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )
      ) : (
        assignments === null ? <Spinner /> : (
          <div className="space-y-2">
            {!archived && (
              <SecondaryButton className="w-full py-3 text-sm" onClick={() => { playSound('open_modal', soundEnabled); setEditing('new'); }}>
                <PenLine className="w-4 h-4" /> Buat tugas
              </SecondaryButton>
            )}
            {!archived && (
              <SecondaryButton className="w-full py-3 text-sm" onClick={() => { playSound('open_modal', soundEnabled); setEditing('new_cloze'); }}>
                <TextCursorInput className="w-4 h-4" /> Buat tugas Isi Rumpang Dokkai
              </SecondaryButton>
            )}
            {assignments.length === 0 && (
              <InfoNote>Belum ada tugas. Buat kuis kosakata, kuis kanji, atau tugas menulis kanji/kana yang dinilai otomatis.</InfoNote>
            )}
            {assignments.map(a => (
              <AssignmentRow key={a.id} a={a} teacher onClick={() => {
                playSound('click', soundEnabled);
                if (a.status === 'draft') { if (!archived) setEditing(a); } else setReportId(a.id);
              }} />
            ))}
          </div>
        )
      )}

      {reportId && (
        <Suspense fallback={null}>
          <AssignmentReportScreen
            assignmentId={reportId}
            onClose={() => setReportId(null)}
            onEdit={archived ? undefined : () => {
              const a = assignments?.find(x => x.id === reportId) ?? null;
              setReportId(null);
              if (a) setEditing(a);
            }}
          />
        </Suspense>
      )}
      {editing && (editing === 'new_cloze' || (editing !== 'new' && editing.kind === 'cloze')) && (
        <Suspense fallback={null}>
          <ClozeAssignmentEditor
            classId={cls.id}
            existing={editing === 'new_cloze' ? null : editing}
            soundEnabled={soundEnabled}
            onClose={() => setEditing(null)}
            onChanged={() => { void loadAssignments(); onChanged(); }}
          />
        </Suspense>
      )}
      {editing && !(editing === 'new_cloze' || (editing !== 'new' && editing.kind === 'cloze')) && (
        <Suspense fallback={null}>
          <AssignmentEditor
            classId={cls.id}
            classLevel={cls.level}
            existing={editing === 'new' ? null : editing}
            soundEnabled={soundEnabled}
            onClose={() => setEditing(null)}
            onChanged={() => { void loadAssignments(); onChanged(); }}
          />
        </Suspense>
      )}

      <div className="pt-2 border-t border-dashed border-thread">
        <SecondaryButton
          className="w-full py-2.5"
          onClick={() => onConfirm(archived ? {
            title: 'Pulihkan kelas?',
            message: 'Kelas aktif lagi dan siswa bisa melihat tugasnya kembali.',
            confirmLabel: 'Pulihkan',
            run: async () => { const r = await archiveClass(cls.id, false); if (!r.ok) return r.error; onChanged(); return null; },
          } : {
            title: 'Arsipkan kelas?',
            message: 'Siswa tidak lagi melihat kelas ini dan tidak bisa bergabung. Data tetap tersimpan dan kelas bisa dipulihkan.',
            confirmLabel: 'Arsipkan',
            run: async () => { const r = await archiveClass(cls.id, true); if (!r.ok) return r.error; onChanged(); return null; },
          })}
        >
          {archived ? <><ArchiveRestore className="w-4 h-4" /> Pulihkan kelas</> : <><Archive className="w-4 h-4" /> Arsipkan kelas</>}
        </SecondaryButton>
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------- Siswa

const STATUS_LABEL: Record<AssignmentStatusForStudent, string> = {
  upcoming: 'Belum dibuka',
  open: 'Belum dikerjakan',
  in_progress: 'Sedang dikerjakan',
  submitted: 'Selesai',
  late_open: 'Terlambat',
  closed: 'Ditutup',
  exhausted: 'Kesempatan habis',
};

function StudentClassView({ cls, notice, soundEnabled, onReward, onLeave }: {
  cls: StudyingClass; notice: string | null; soundEnabled?: boolean; onReward?: RewardHandler; onLeave: () => void;
}) {
  const [assignments, setAssignments] = useState<AssignmentSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState<AssignmentSummary | null>(null);
  const [checklistId, setChecklistId] = useState<string | null>(null);
  const checklist = checklistId ? assignments?.find(a => a.id === checklistId) : undefined;

  const load = useCallback(async () => {
    const res = await listClassAssignments(cls.id);
    if (res.ok) setAssignments(res.data); else setError(res.error);
  }, [cls.id]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-4">
      {notice && <InfoNote><b className="text-text-primary">{notice}</b></InfoNote>}
      <InfoNote>Namamu di kelas ini: <b className="text-text-primary">{cls.displayName}</b>. Bergabung {formatDate(cls.joinedAt)}.</InfoNote>
      <ErrorNote message={error} />
      <section className="space-y-2">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-text-secondary font-heading">Tugas</h3>
        {assignments === null && !error ? <Spinner /> : assignments && assignments.length === 0 ? (
          <InfoNote>Belum ada tugas dari guru.</InfoNote>
        ) : assignments?.map(a => {
          if (a.settings.kind === 'checklist') {
            return (
              <AssignmentRow key={a.id} a={a}
                onClick={a.status === 'draft' ? undefined : () => { playSound('open_modal', soundEnabled); setChecklistId(a.id); }} />
            );
          }
          const startable = canStartAttempt({
            status: a.status, opens_at: a.opensAt, due_at: a.dueAt, max_attempts: a.maxAttempts,
            attempts_used: a.attemptsUsed ?? 0, submitted: Boolean(a.submitted), in_progress_id: a.inProgressId ?? null,
          });
          const canSave = Boolean(a.submitted) || a.status === 'closed';
          return (
            <div key={a.id} className="space-y-1.5">
              <AssignmentRow a={a}
                onClick={startable ? () => { playSound('open_modal', soundEnabled); setRunning(a); } : undefined} />
              {canSave && a.kind !== 'cloze' && (
                <div className="flex justify-end"><SaveToShelfButton assignmentId={a.id} className={cls.name} soundEnabled={soundEnabled} /></div>
              )}
            </div>
          );
        })}
      </section>
      {checklist && checklist.settings.kind === 'checklist' && (
        <Suspense fallback={null}>
          <ChecklistTask
            summary={checklist as AssignmentSummary & { settings: ChecklistSettings }}
            className={cls.name}
            classLevel={cls.level}
            onClose={() => { setChecklistId(null); void load(); }}
            onChanged={() => void load()}
          />
        </Suspense>
      )}
      {running && running.kind === 'cloze' && (
        <Suspense fallback={null}>
          <ClozeTask
            summary={running}
            className={cls.name}
            classLevel={cls.level}
            soundEnabled={soundEnabled}
            onReward={onReward}
            onClose={() => setRunning(null)}
            onFinished={() => void load()}
          />
        </Suspense>
      )}
      {running && running.kind !== 'cloze' && (
        <Suspense fallback={null}>
          <AssignmentRunner
            summary={running}
            className={cls.name}
            classLevel={cls.level}
            soundEnabled={soundEnabled}
            onReward={onReward}
            onClose={() => setRunning(null)}
            onFinished={() => void load()}
          />
        </Suspense>
      )}
      <div className="pt-2 border-t border-dashed border-thread">
        <SecondaryButton className="w-full py-2.5" onClick={onLeave}><LogOut className="w-4 h-4" /> Keluar dari kelas</SecondaryButton>
      </div>
    </div>
  );
}

function AssignmentRow({ a, teacher, onClick }: { a: AssignmentSummary; teacher?: boolean; onClick?: () => void }) {
  const isChecklist = a.settings.kind === 'checklist';
  const studentStatus = teacher ? null : isChecklist ? checklistStudentStatus(a) : studentAssignmentStatus({
    status: a.status, opens_at: a.opensAt, due_at: a.dueAt, max_attempts: a.maxAttempts,
    attempts_used: a.attemptsUsed ?? 0, submitted: Boolean(a.submitted), in_progress_id: a.inProgressId ?? null,
  });
  const checklistDoneCount = a.settings.kind === 'checklist'
    ? a.settings.activities.filter((act, i) => progressFor(a.progress, i).count >= activityTarget(act)).length
    : 0;
  const studentBadge = !studentStatus ? null
    : a.grade != null ? `Nilai ${formatGrade(a.grade)}`
    : isChecklist ? (studentStatus === 'submitted' ? 'Selesai' : studentStatus === 'in_progress' || studentStatus === 'late_open'
      ? `${checklistDoneCount}/${a.settings.kind === 'checklist' ? a.settings.activities.length : 0} aktivitas` : STATUS_LABEL[studentStatus])
    : studentStatus === 'submitted' && a.bestScore != null ? `${Math.round(a.bestScore)}` : STATUS_LABEL[studentStatus];
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={`${STITCH_CARD} w-full p-3 flex items-center gap-3 text-left ${onClick ? 'hover:bg-surface-elevated/60 transition-colors' : ''}`}>
      <span className="w-9 h-9 ui-icon-box rounded-xl text-gold shrink-0"><ClipboardList className="w-4 h-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-text-primary truncate">{a.title}</span>
        <span className="block text-[11px] text-text-secondary truncate">
          {describeAssignment(a.kind, a.settings)} · {a.itemCount} {isChecklist ? (a.settings.kind === 'checklist' && a.settings.content === 'kanji' ? 'huruf' : 'kata') : 'item'}{a.dueAt ? ` · tenggat ${formatDate(a.dueAt, true)}` : ''}
        </span>
      </span>
      {teacher ? (
        <span className="ui-chip text-[10px] px-2 py-0.5 shrink-0">
          {a.status === 'draft' ? 'Draf' : a.status === 'closed' ? 'Ditutup' : `${a.submittedCount ?? 0} selesai`}
        </span>
      ) : studentStatus && (
        <span className={`${studentStatus === 'submitted' || a.grade != null ? 'rpg-badge-reward' : 'rpg-badge-status'} shrink-0`}>
          {studentBadge}
        </span>
      )}
      {onClick && <ChevronRight className="w-4 h-4 text-text-muted shrink-0" />}
    </Tag>
  );
}
