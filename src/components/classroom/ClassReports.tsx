// Dasbor guru: ringkasan nilai siswa × tugas, dan laporan per tugas.
import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BarChart3, Clock, EyeOff, PenLine, RefreshCw } from 'lucide-react';
import {
  type AssignmentReport,
  type ClassOverview,
  FOCUS_FLAG_THRESHOLD,
  cellKey,
  describeStep,
  expectedAnswerText,
  formatDuration,
  summarizeReport,
} from '../../lib/classroomCore';
import { teacherAssignmentReport, teacherClassOverview } from '../../lib/classroom';
import { useBackButton } from '../../hooks/useBackButton';
import { ErrorNote, InfoNote, STITCH_CARD, ScreenShell, SecondaryButton, Spinner, formatDate } from './ClassroomUi';

function scoreTone(score: number): string {
  if (score >= 80) return 'text-emerald-400';
  if (score >= 60) return 'text-gold';
  return 'text-rose-400';
}

// --------------------------------------------------------------------------- Ringkasan kelas

export function ClassOverviewTable({ classId, onOpenReport }: { classId: string; onOpenReport: (assignmentId: string) => void }) {
  const [data, setData] = useState<ClassOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setError(null);
    const res = await teacherClassOverview(classId);
    if (res.ok) setData(res.data); else setError(res.error);
  };
  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [classId]);

  if (error) return (
    <div className="space-y-2">
      <ErrorNote message={error} />
      <SecondaryButton onClick={() => void load()} className="w-full py-2.5"><RefreshCw className="w-4 h-4" /> Coba lagi</SecondaryButton>
    </div>
  );
  if (!data) return <Spinner />;
  if (data.members.length === 0) return <InfoNote>Belum ada siswa di kelas ini.</InfoNote>;
  if (data.assignments.length === 0) return <InfoNote>Belum ada tugas yang diterbitkan.</InfoNote>;

  const avgFor = (aid: string) => {
    const scores = data.members.map(m => data.cells.get(cellKey(m.userId, aid))?.bestScore).filter((x): x is number => x != null);
    return scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  };

  return (
    <div className="space-y-2">
      <p className="text-[11px] text-text-secondary">Nilai terbaik tiap siswa. Ketuk judul tugas untuk laporan lengkap. Geser ke samping bila tugasnya banyak.</p>
      <div className={`${STITCH_CARD} overflow-x-auto overscroll-x-contain`} data-testid="classroom-overview">
        <table className="text-xs border-separate border-spacing-0 min-w-full">
          <thead>
            <tr>
              <th className="sticky left-0 z-[1] bg-surface-inset text-left px-3 py-2 font-bold text-text-secondary min-w-[8.5rem]">Siswa</th>
              {data.assignments.map(a => (
                <th key={a.id} className="px-2 py-2 font-bold text-text-secondary align-bottom">
                  <button type="button" onClick={() => onOpenReport(a.id)} title={a.title}
                    className="block w-20 truncate text-left text-gold hover:underline">{a.title}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.members.map(m => (
              <tr key={m.userId}>
                <th scope="row" className="sticky left-0 z-[1] bg-surface-inset text-left px-3 py-1.5 font-bold text-text-primary border-t border-dashed border-thread">
                  <span className="block truncate max-w-[8rem]">{m.studentNo ? `${m.studentNo}. ` : ''}{m.displayName}</span>
                </th>
                {data.assignments.map(a => {
                  const c = data.cells.get(cellKey(m.userId, a.id));
                  return (
                    <td key={a.id} className="px-2 py-1.5 text-center border-t border-dashed border-thread font-mono">
                      {c?.bestScore != null ? (
                        <span className={`font-bold ${scoreTone(c.bestScore)}`} title={c.late ? 'Terlambat' : undefined}>
                          {Math.round(c.bestScore)}{c.late ? '*' : ''}
                        </span>
                      ) : c ? <span className="text-text-muted" title="Sedang dikerjakan / belum dikumpulkan">…</span>
                        : <span className="text-text-muted">-</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr>
              <th scope="row" className="sticky left-0 z-[1] bg-surface-inset text-left px-3 py-1.5 text-text-secondary border-t border-thread">Rata-rata</th>
              {data.assignments.map(a => {
                const avg = avgFor(a.id);
                return <td key={a.id} className="px-2 py-1.5 text-center border-t border-thread font-mono font-bold text-text-primary">{avg ?? '-'}</td>;
              })}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-text-muted">* terlambat · … belum dikumpulkan · - belum dimulai</p>
    </div>
  );
}

// --------------------------------------------------------------------------- Laporan per tugas

export function AssignmentReportScreen({
  assignmentId, onClose, onEdit,
}: {
  assignmentId: string;
  onClose: () => void;
  onEdit?: () => void;
}) {
  const [report, setReport] = useState<AssignmentReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAllItems, setShowAllItems] = useState(false);

  useBackButton(true, () => { onClose(); }, 'classroom_report');

  const load = async () => {
    setError(null);
    const res = await teacherAssignmentReport(assignmentId);
    if (res.ok) setReport(res.data); else setError(res.error);
  };
  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [assignmentId]);

  const summary = useMemo(() => (report ? summarizeReport(report) : null), [report]);
  const students = useMemo(() => report?.students.slice().sort((a, b) =>
    (a.studentNo ?? '￿').localeCompare(b.studentNo ?? '￿', 'id', { numeric: true }) || a.displayName.localeCompare(b.displayName, 'id')) ?? [], [report]);

  let body: React.ReactNode;
  if (error) {
    body = (
      <div className="space-y-2">
        <ErrorNote message={error} />
        <SecondaryButton onClick={() => void load()} className="w-full py-2.5"><RefreshCw className="w-4 h-4" /> Coba lagi</SecondaryButton>
      </div>
    );
  } else if (!report || !summary) {
    body = <Spinner />;
  } else {
    const kind = report.assignment.kind;
    const items = showAllItems ? report.items : summary.hardest;
    body = (
      <div className="space-y-5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" data-testid="classroom-report-summary">
          <Stat label="Mengumpulkan" value={`${summary.submitted}/${summary.total}`} />
          <Stat label="Rata-rata" value={summary.average == null ? '-' : String(summary.average)} />
          <Stat label="Terlambat" value={String(summary.late)} />
          <Stat label={`Keluar app ${FOCUS_FLAG_THRESHOLD}+ kali`} value={String(summary.focusFlagged)} />
        </div>

        {report.steps.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-text-secondary font-heading">Rata-rata per langkah</h3>
            <ul className="space-y-1.5" data-testid="classroom-report-steps">
              {report.steps.map(st => (
                <li key={st.index} className={`${STITCH_CARD} px-3 py-2 flex items-center gap-3`}>
                  <span className="text-[11px] font-black text-gold w-5 shrink-0">{st.index + 1}</span>
                  <span className="min-w-0 flex-1 text-sm font-bold text-text-primary truncate">{describeStep(st.config)}</span>
                  <span className={`text-sm font-mono font-bold shrink-0 ${st.average == null ? 'text-text-muted' : scoreTone(st.average)}`}>
                    {st.config.type === 'study' ? 'tidak dinilai' : st.average == null ? '-' : Math.round(st.average)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-text-secondary font-heading">
              {showAllItems ? 'Semua item' : 'Paling sering salah'}
            </h3>
            {report.items.length > 0 && (
              <button type="button" className="text-[11px] font-bold text-gold" onClick={() => setShowAllItems(v => !v)}>
                {showAllItems ? 'Tampilkan yang tersulit' : `Lihat semua (${report.items.length})`}
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <InfoNote>Belum ada jawaban yang dikumpulkan.</InfoNote>
          ) : (
            <ul className="space-y-1.5">
              {items.map(i => {
                const pct = i.correctRate == null ? null : Math.round(i.correctRate * 100);
                return (
                  <li key={i.position} className={`${STITCH_CARD} px-3 py-2.5 space-y-1.5`}>
                    <div className="flex items-center gap-3">
                      <span className="min-w-0 flex-1 text-sm font-bold text-text-primary truncate" lang="ja">
                        {expectedAnswerText(kind, i.payload, kind === 'kanji_write' ? null : 'id_jp')}
                      </span>
                      <span className={`text-xs font-mono font-bold shrink-0 ${pct == null ? 'text-text-muted' : scoreTone(pct)}`}>
                        {pct == null ? 'belum dijawab' : `${pct}% ${kind === 'kanji_write' ? 'skor' : kind === 'custom' ? 'rata-rata' : 'benar'}`}
                      </span>
                    </div>
                    {pct != null && (
                      <div className="h-1.5 rounded-full bg-surface-card overflow-hidden" aria-hidden="true">
                        <div className={`h-full ${pct >= 80 ? 'bg-emerald-500' : pct >= 60 ? 'bg-gold' : 'bg-wine-accent'}`} style={{ width: `${pct}%` }} />
                      </div>
                    )}
                    {i.topWrong.length > 0 && (
                      <div className="text-[11px] text-text-secondary">
                        Jawaban salah: {i.topWrong.map(w => `"${w.answer}" (${w.count})`).join(', ')}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="space-y-2">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-text-secondary font-heading">Siswa</h3>
          <ul className="space-y-1.5">
            {students.map(s => (
              <li key={s.userId} className={`${STITCH_CARD} px-3 py-2.5 flex items-center gap-3`}>
                <span className="w-8 text-center font-mono text-xs text-text-secondary shrink-0">{s.studentNo ?? '-'}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-text-primary truncate">{s.displayName}</span>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-text-secondary">
                    {s.bestScore != null ? (
                      <>
                        <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" /> {formatDuration(s.totalMs)}</span>
                        <span>{formatDate(s.submittedAt, true)}</span>
                        {s.attempts > 1 && <span>{s.attempts} percobaan</span>}
                      </>
                    ) : <span>{s.attempts > 0 ? 'Sedang dikerjakan / belum dikumpulkan' : 'Belum mengerjakan'}</span>}
                    {s.focusLost >= FOCUS_FLAG_THRESHOLD && (
                      <span className="inline-flex items-center gap-1 text-rose-400 font-bold" title="Keluar dari aplikasi saat mengerjakan">
                        <EyeOff className="w-3 h-3" /> keluar {s.focusLost}x
                      </span>
                    )}
                  </span>
                </span>
                {s.late && <span className="rpg-badge-status shrink-0">Terlambat</span>}
                <span className={`text-lg font-black font-mono shrink-0 w-12 text-right ${s.bestScore == null ? 'text-text-muted' : scoreTone(s.bestScore)}`}>
                  {s.bestScore == null ? '-' : Math.round(s.bestScore)}
                </span>
              </li>
            ))}
          </ul>
          {summary.focusFlagged > 0 && (
            <p className="flex items-start gap-1.5 text-[11px] text-text-muted">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />
              Keluar aplikasi bisa karena notifikasi atau telepon. Jadikan bahan obrolan dengan siswa, bukan bukti menyontek.
            </p>
          )}
        </section>
      </div>
    );
  }

  return (
    <ScreenShell
      title={report?.assignment.title ?? 'Laporan Tugas'}
      subtitle={report ? `Laporan · ${report.assignment.status === 'closed' ? 'ditutup' : 'terbit'}${report.assignment.dueAt ? ` · tenggat ${formatDate(report.assignment.dueAt, true)}` : ''}` : 'Laporan'}
      icon={BarChart3}
      onClose={onClose}
      titleId="classroom-report-title"
      z="z-[100]"
      footer={onEdit ? (
        <div className="flex gap-2">
          <SecondaryButton className="flex-1 py-3 text-sm" onClick={() => void load()}><RefreshCw className="w-4 h-4" /> Muat ulang</SecondaryButton>
          <SecondaryButton className="flex-1 py-3 text-sm" onClick={onEdit}><PenLine className="w-4 h-4" /> Ubah tugas</SecondaryButton>
        </div>
      ) : undefined}
    >
      {body}
    </ScreenShell>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className={`${STITCH_CARD} px-3 py-2.5 text-center`}>
      <div className="text-xl font-black font-mono text-text-primary">{value}</div>
      <div className="text-[10px] uppercase tracking-wider text-text-secondary font-bold leading-tight">{label}</div>
    </div>
  );
}

