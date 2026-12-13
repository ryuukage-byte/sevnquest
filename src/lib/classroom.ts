/**
 * Akses Supabase untuk Ruang Kelas (lihat supabase/migrations/20261201_classroom.sql) + store status
 * untuk lencana di Home. Semua fungsi tidak pernah melempar: offline / migrasi belum dijalankan
 * => { ok: false, error } dengan pesan ramah.
 */
import { useSyncExternalStore } from 'react';
import { supabase } from './supabase';
import {
  type AssignmentItem,
  type AssignmentKind,
  type AssignmentSettings,
  type AssignmentSummary,
  type AnyItemPayload,
  type ItemPayload,
  type ClozeItemStat,
  parseClozeBlankStats,
  type StartedAttempt,
  type SubmitResult,
  type SubmittedAnswer,
  isNetworkErrorMessage,
  legacyToCustom,
  normalizeSettings,
  parseStartedAttempt,
  type AssignmentReport,
  type ClassOverview,
  parseAssignmentReport,
  parseClassOverview,
  parseSubmitResult,
  type ClassMember,
  type JoinError,
  type MyClasses,
  PREMIUM_REQUIRED_MESSAGE,
  classroomError,
  joinErrorMessage,
  normalizeJoinCode,
  parseAssignments,
  parseMembers,
  parseMyClasses,
  totalPending,
} from './classroomCore';
import { isClassroomEnabled } from './classroomLaunch';
import { type OutboxEntry, clearProgress, enqueueOutbox, loadOutbox, removeFromOutbox } from './classroomAttemptStore';

export type ClassroomResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

const REFRESH_EVENT = 'nq:classroom-refresh';
const POLL_MS = 5 * 60 * 1000;

async function rpc<T>(name: string, args: Record<string, unknown> | undefined, map: (data: unknown) => T): Promise<ClassroomResult<T>> {
  try {
    const { data, error } = await supabase.rpc(name, args);
    if (error) return { ok: false, error: classroomError(error) };
    return { ok: true, data: map(data) };
  } catch (e) {
    return { ok: false, error: classroomError({ message: (e as Error)?.message }) };
  }
}

async function signedIn(): Promise<boolean> {
  try {
    const { data } = await supabase.auth.getSession();
    return Boolean(data.session?.user?.id);
  } catch {
    return false;
  }
}

// --------------------------- Store status (lencana) ---------------------------

export interface ClassroomStatus {
  enabled: boolean;
  loaded: boolean;
  signedIn: boolean;
  classes: MyClasses | null;
  pending: number;
  error: string | null;
}

const INITIAL: ClassroomStatus = { enabled: false, loaded: false, signedIn: false, classes: null, pending: 0, error: null };
let snapshot: ClassroomStatus = INITIAL;
const listeners = new Set<() => void>();
let inflight: Promise<void> | null = null;
let started = false;

function emit(next: ClassroomStatus): void {
  snapshot = next;
  listeners.forEach(l => l());
}

async function fetchStatus(): Promise<ClassroomStatus> {
  const enabled = isClassroomEnabled();
  if (!enabled) return { ...INITIAL, loaded: true };
  if (!(await signedIn())) return { ...INITIAL, enabled, loaded: true };
  const res = await rpc('list_my_classes', undefined, parseMyClasses);
  // Akun belum Premium: jangan tampilkan daftar/lencana lama.
  if (!res.ok && res.error === PREMIUM_REQUIRED_MESSAGE) return { ...INITIAL, enabled, loaded: true, signedIn: true, error: res.error };
  if (!res.ok) return { ...snapshot, enabled, loaded: true, signedIn: true, error: res.error };
  return { enabled, loaded: true, signedIn: true, classes: res.data, pending: totalPending(res.data), error: null };
}

export function refreshClassroomStatus(): Promise<void> {
  if (inflight) return inflight;
  inflight = fetchStatus()
    .then(emit)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

function start(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.setTimeout(() => void refreshClassroomStatus(), 1200);
  window.setInterval(() => {
    if (document.visibilityState === 'visible') void refreshClassroomStatus();
  }, POLL_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refreshClassroomStatus();
  });
  window.addEventListener(REFRESH_EVENT, () => void refreshClassroomStatus());
  try {
    supabase.auth.onAuthStateChange(() => {
      window.setTimeout(() => void refreshClassroomStatus(), 500);
    });
  } catch {
    /* klien tanpa auth (mode offline) */
  }
}

function subscribe(listener: () => void): () => void {
  start();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Hook React: daftar kelas + jumlah tugas tertunda. */
export function useClassroomStatus(): ClassroomStatus {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}

export function requestClassroomRefresh(): void {
  try {
    window.dispatchEvent(new Event(REFRESH_EVENT));
  } catch {
    /* non-browser */
  }
}

function afterWrite<T>(res: ClassroomResult<T>): ClassroomResult<T> {
  if (res.ok) requestClassroomRefresh();
  return res;
}

// --------------------------- Kelas ---------------------------

export async function createClass(name: string, level: string | null, teacherName: string): Promise<ClassroomResult<{ id: string; joinCode: string }>> {
  return afterWrite(await rpc('create_class', { p_name: name.trim(), p_level: level, p_teacher_name: teacherName.trim() }, d => {
    const r = (d ?? {}) as { id?: string; join_code?: string };
    return { id: String(r.id ?? ''), joinCode: String(r.join_code ?? '') };
  }));
}

export async function updateClass(classId: string, name: string, level: string | null, teacherName: string): Promise<ClassroomResult> {
  return afterWrite(await rpc('update_class', { p_class: classId, p_name: name.trim(), p_level: level, p_teacher_name: teacherName.trim() }, () => undefined));
}

export async function regenerateJoinCode(classId: string): Promise<ClassroomResult<string>> {
  return afterWrite(await rpc('regenerate_join_code', { p_class: classId }, d => String(d ?? '')));
}

export async function setJoinOpen(classId: string, open: boolean): Promise<ClassroomResult> {
  return afterWrite(await rpc('set_join_open', { p_class: classId, p_open: open }, () => undefined));
}

export async function archiveClass(classId: string, archived: boolean): Promise<ClassroomResult> {
  return afterWrite(await rpc('archive_class', { p_class: classId, p_archived: archived }, () => undefined));
}

export async function joinClass(
  code: string,
  displayName: string,
  studentNo: string,
  consent: boolean,
): Promise<ClassroomResult<{ classId: string; name: string }>> {
  const res = await rpc('join_class', {
    p_code: normalizeJoinCode(code),
    p_display_name: displayName.trim(),
    p_student_no: studentNo.trim() || null,
    p_consent: consent,
  }, d => d as { ok?: boolean; error?: string; class_id?: string; name?: string } | null);
  if (!res.ok) return res;
  const r = res.data ?? {};
  if (r.ok !== true) return { ok: false, error: joinErrorMessage((r.error ?? '') as JoinError) };
  return afterWrite({ ok: true, data: { classId: String(r.class_id ?? ''), name: String(r.name ?? '') } });
}

export async function leaveClass(classId: string): Promise<ClassroomResult> {
  return afterWrite(await rpc('leave_class', { p_class: classId }, () => undefined));
}

export async function removeMember(classId: string, userId: string): Promise<ClassroomResult> {
  return afterWrite(await rpc('remove_member', { p_class: classId, p_user: userId }, () => undefined));
}

export async function listMyClasses(): Promise<ClassroomResult<MyClasses>> {
  const res = await rpc('list_my_classes', undefined, parseMyClasses);
  if (res.ok) emit({ ...snapshot, enabled: true, loaded: true, signedIn: true, classes: res.data, pending: totalPending(res.data), error: null });
  return res;
}

/** Anggota kelas (guru). Lewat SELECT biasa: RLS hanya mengizinkan guru melihat semua anggota. */
export async function listMembers(classId: string): Promise<ClassroomResult<ClassMember[]>> {
  try {
    const { data, error } = await supabase
      .from('class_members')
      .select('user_id,display_name,student_no,joined_at')
      .eq('class_id', classId)
      .order('student_no', { ascending: true, nullsFirst: false })
      .order('display_name', { ascending: true });
    if (error) return { ok: false, error: classroomError(error) };
    return { ok: true, data: parseMembers(data) };
  } catch (e) {
    return { ok: false, error: classroomError({ message: (e as Error)?.message }) };
  }
}

export function listClassAssignments(classId: string): Promise<ClassroomResult<AssignmentSummary[]>> {
  return rpc('list_class_assignments', { p_class: classId }, parseAssignments);
}

// --------------------------- Tugas (guru) ---------------------------

export interface AssignmentDraft {
  id: string | null;
  kind: AssignmentKind;
  title: string;
  instructions: string;
  settings: AssignmentSettings;
  items: { ref_id: string; payload: AnyItemPayload }[];
  opensAt: string | null;
  dueAt: string | null;
  maxAttempts: number;
}

/** Simpan (buat/ubah) tugas. Mengembalikan id tugas. */
export async function saveAssignment(classId: string, d: AssignmentDraft): Promise<ClassroomResult<string>> {
  return afterWrite(await rpc('save_assignment', {
    p_class: classId,
    p_id: d.id,
    p_kind: d.kind,
    p_title: d.title.trim(),
    p_instructions: d.instructions.trim() || null,
    p_settings: d.settings,
    p_items: d.items.map(i => ({ ref_id: i.ref_id, payload: i.payload })),
    p_opens_at: d.opensAt,
    p_due_at: d.dueAt,
    p_max_attempts: d.maxAttempts,
  }, data => String(data ?? '')));
}

export async function setAssignmentStatus(id: string, status: 'published' | 'closed'): Promise<ClassroomResult> {
  return afterWrite(await rpc('set_assignment_status', { p_id: id, p_status: status }, () => undefined));
}

export async function deleteAssignment(id: string): Promise<ClassroomResult> {
  return afterWrite(await rpc('delete_assignment', { p_id: id }, () => undefined));
}

/** Item snapshot sebuah tugas (hanya guru; RLS menolak siswa). */
export async function getAssignmentItems(assignmentId: string): Promise<ClassroomResult<AssignmentItem[]>> {
  try {
    const { data, error } = await supabase
      .from('assignment_items')
      .select('position,ref_id,payload')
      .eq('assignment_id', assignmentId)
      .order('position', { ascending: true });
    if (error) return { ok: false, error: classroomError(error) };
    const items = (Array.isArray(data) ? data : [])
      .filter((r): r is { position: number; ref_id: string; payload: ItemPayload } =>
        !!r && typeof r.ref_id === 'string' && !!r.payload && typeof r.payload === 'object')
      .map(r => ({ position: Number(r.position) || 0, ref_id: r.ref_id, payload: r.payload }));
    return { ok: true, data: items };
  } catch (e) {
    return { ok: false, error: classroomError({ message: (e as Error)?.message }) };
  }
}


// --------------------------- Pengerjaan (siswa) ---------------------------

export async function startAttempt(assignmentId: string): Promise<ClassroomResult<StartedAttempt>> {
  const res = await rpc('start_attempt', { p_assignment: assignmentId }, parseStartedAttempt);
  if (!res.ok) return res;
  if (!res.data) return { ok: false, error: 'Data tugas tidak valid.' };
  return { ok: true, data: res.data };
}

export type SubmitOutcome =
  | { ok: true; data: SubmitResult }
  | { ok: false; error: string; queued: boolean };

/**
 * Kumpulkan jawaban. Bila gagal karena jaringan, jawaban disimpan di antrean perangkat (queued = true)
 * dan dikirim ulang oleh flushOutbox. Server idempoten, jadi kirim ulang aman.
 */
export async function submitAttempt(entry: OutboxEntry): Promise<SubmitOutcome> {
  const res = await rpc('submit_attempt', {
    p_submission: entry.submissionId,
    p_answers: entry.answers,
    p_focus_lost: entry.focusLost,
  }, parseSubmitResult);
  if (res.ok && res.data) {
    removeFromOutbox(entry.submissionId);
    clearProgress(entry.submissionId);
    requestClassroomRefresh();
    return { ok: true, data: res.data };
  }
  const error = res.ok ? 'Hasil tidak valid dari server.' : res.error;
  if (isNetworkErrorMessage(error)) {
    enqueueOutbox(entry);
    return { ok: false, error, queued: true };
  }
  return { ok: false, error, queued: false };
}

export interface FlushedSubmission {
  entry: OutboxEntry;
  result: SubmitResult;
}

/** Kirim ulang semua jawaban yang tertunda. Entri yang ditolak server (bukan jaringan) dibuang. */
export async function flushOutbox(): Promise<FlushedSubmission[]> {
  const done: FlushedSubmission[] = [];
  for (const entry of loadOutbox()) {
    const out = await submitAttempt(entry);
    if (out.ok) done.push({ entry, result: out.data });
    else if (!out.queued) removeFromOutbox(entry.submissionId);
    else break; // masih offline
  }
  return done;
}

export function pendingOutboxCount(): number {
  return loadOutbox().length;
}

// --------------------------- Laporan (guru) ---------------------------

export function teacherClassOverview(classId: string): Promise<ClassroomResult<ClassOverview>> {
  return rpc('teacher_class_overview', { p_class: classId }, parseClassOverview);
}

export async function teacherAssignmentReport(assignmentId: string): Promise<ClassroomResult<AssignmentReport>> {
  const res = await rpc('teacher_assignment_report', { p_assignment: assignmentId }, parseAssignmentReport);
  if (!res.ok) return res;
  if (!res.data) return { ok: false, error: 'Data laporan tidak valid.' };
  return { ok: true, data: res.data };
}

/** Statistik per rumpang untuk tugas Isi Rumpang (guru). */
export async function clozeBlankStats(assignmentId: string): Promise<ClassroomResult<ClozeItemStat[]>> {
  return rpc('teacher_cloze_blank_stats', { p_assignment: assignmentId }, parseClozeBlankStats);
}

export type { OutboxEntry, SubmittedAnswer };

// --------------------------- Rak buku (Buku Saku) ---------------------------

export interface StudentAssignmentItems {
  title: string;
  content: 'kotoba' | 'kanji';
  items: AssignmentItem[];
}

/** Item tugas untuk disimpan ke Buku Saku (server hanya memberi setelah dikumpulkan / tugas ditutup). */
export async function getStudentAssignmentItems(assignmentId: string): Promise<ClassroomResult<StudentAssignmentItems>> {
  return rpc('student_assignment_items', { p_assignment: assignmentId }, data => {
    const d = (data ?? {}) as { title?: string; kind?: string; settings?: Record<string, unknown>; items?: unknown[] };
    const kind = (d.kind ?? 'kotoba_quiz') as AssignmentKind;
    const settings = normalizeSettings(kind, d.settings ?? {});
    return {
      title: String(d.title ?? ''),
      content: legacyToCustom(settings).content,
      items: (Array.isArray(d.items) ? d.items : [])
        .filter((r): r is { position: number; ref_id: string; payload: ItemPayload } =>
          !!r && typeof (r as { ref_id?: unknown }).ref_id === 'string' && !!(r as { payload?: unknown }).payload)
        .map(r => ({ position: Number(r.position) || 0, ref_id: r.ref_id, payload: r.payload })),
    };
  });
}

// --------------------------- Tugas checklist ---------------------------

export interface ReportedActivity { counted: boolean; count: number }

/** Catat satu sesi aktivitas checklist (flashcard/menulis/arcade) yang diselesaikan siswa. */
export async function reportActivity(assignmentId: string, activity: number, score?: number | null): Promise<ClassroomResult<ReportedActivity>> {
  const res = await rpc('report_activity', { p_assignment: assignmentId, p_activity: activity, p_score: score ?? null }, data => {
    const d = (data ?? {}) as Record<string, unknown>;
    return { counted: d.counted !== false, count: Math.trunc(Number(d.count) || 0) };
  });
  if (res.ok) requestClassroomRefresh();
  return res;
}

/** Guru memberi nilai akhir (0–100, boleh kosong) + catatan untuk satu siswa. */
export function setStudentGrade(assignmentId: string, userId: string, grade: number | null, comment: string): Promise<ClassroomResult> {
  return rpc('set_student_grade', { p_assignment: assignmentId, p_user: userId, p_grade: grade, p_comment: comment.trim() || null }, () => undefined);
}
