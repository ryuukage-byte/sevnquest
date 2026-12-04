// Tugas checklist: normalisasi (cermin SQL), saran, status selesai, laporan, input nilai.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  type AssignmentReport,
  type ChecklistSettings,
  PREMIUM_REQUIRED_MESSAGE,
  classroomError,
  isPremiumRequired,
  activityAvailable,
  checklistDone,
  checklistProblem,
  checklistStudentStatus,
  describeActivity,
  describeAssignment,
  legacyToCustom,
  normalizeChecklist,
  normalizeSettings,
  parseAssignmentReport,
  parseAssignments,
  parseGradeInput,
  suggestActivities,
  summarizeChecklistReport,
} from './classroomCore';
import { FEATURE_TIER } from '../utils/access';

test('normalizeChecklist membatasi target & mengisi bawaan kuis', () => {
  const s = normalizeChecklist({
    content: 'kotoba',
    activities: [
      { type: 'flashcard', times: 0 },
      { type: 'writing', times: 99 },
      { type: 'quiz', directions: ['id_jp', 'bogus'], answerMode: 'x', secondsPerQuestion: 9999 },
      { type: 'unknown' },
      null,
    ],
  });
  assert.deepEqual(s.activities, [
    { type: 'flashcard', times: 1 },
    { type: 'writing', times: 10 },
    { type: 'quiz', directions: ['id_jp'], answerMode: 'choice', secondsPerQuestion: 120 },
  ]);
  assert.equal(s.showResultToStudent, 'score_and_answers');
  assert.equal(normalizeSettings('checklist', { content: 'kanji', activities: [] }).kind, 'checklist');
});

test('checklistProblem: jumlah aktivitas & satu kuis', () => {
  const base: ChecklistSettings = { kind: 'checklist', content: 'kotoba', activities: [], showResultToStudent: 'score' };
  assert.match(checklistProblem(base) ?? '', /1 sampai 6/);
  const quiz = { type: 'quiz' as const, directions: ['jp_id' as const], answerMode: 'choice' as const, secondsPerQuestion: 20 };
  assert.match(checklistProblem({ ...base, activities: [quiz, quiz] }) ?? '', /satu kuis/);
  assert.equal(checklistProblem({ ...base, activities: [{ type: 'flashcard', times: 1 }, quiz] }), null);
});

test('saran aktivitas: menulis ±70 tulisan, arcade sesuai isi', () => {
  const ten = suggestActivities({ content: 'kotoba', itemCount: 10, hasKanji: true });
  assert.deepEqual(ten.map(describeActivity), ['Flashcard', 'Menulis 7x', 'Tebak Kotoba', 'Kanji Speed Rush']);
  const kana = suggestActivities({ content: 'kanji', itemCount: 46, hasKanji: false });
  assert.deepEqual(kana.map(a => a.type), ['flashcard', 'writing']);
  assert.equal(activityAvailable('kotoba_guess', 'kanji', true), false);
  assert.equal(activityAvailable('kanji_speed', 'kotoba', false), false);
  assert.equal(activityAvailable('kotoba_guess', 'kotoba', false, 3), false);
  assert.deepEqual(suggestActivities({ content: 'kotoba', itemCount: 2, hasKanji: false }).map(a => a.type), ['flashcard', 'writing']);
});

test('checklist selesai bila semua target tercapai', () => {
  const s = normalizeChecklist({ content: 'kotoba', activities: [{ type: 'flashcard', times: 1 }, { type: 'writing', times: 2 }, { type: 'quiz' }] });
  assert.equal(checklistDone(s, []), false);
  assert.equal(checklistDone(s, [{ activity: 0, count: 1, bestScore: null }, { activity: 1, count: 1, bestScore: null }, { activity: 2, count: 1, bestScore: 40 }]), false);
  assert.equal(checklistDone(s, [{ activity: 0, count: 3, bestScore: null }, { activity: 1, count: 2, bestScore: null }, { activity: 2, count: 1, bestScore: 40 }]), true);
  assert.equal(describeAssignment('checklist', s), 'Flashcard · Menulis 2x · Kuis arti');
  // Runner tugas hanya menjalankan kuisnya
  assert.deepEqual(legacyToCustom(s).steps.map(st => st.type), ['quiz']);
});

test('status checklist siswa', () => {
  const now = new Date('2026-12-02T10:00:00Z');
  const a = { status: 'published' as const, opensAt: '2026-12-01T00:00:00Z', dueAt: '2026-12-03T00:00:00Z' };
  assert.equal(checklistStudentStatus({ ...a, progress: [] }, now), 'open');
  assert.equal(checklistStudentStatus({ ...a, progress: [{ activity: 0, count: 1, bestScore: null }] }, now), 'in_progress');
  assert.equal(checklistStudentStatus({ ...a, submitted: true }, now), 'submitted');
  assert.equal(checklistStudentStatus({ ...a, opensAt: '2026-12-05T00:00:00Z' }, now), 'upcoming');
  assert.equal(checklistStudentStatus({ ...a, dueAt: '2026-12-01T12:00:00Z' }, now), 'late_open');
  assert.equal(checklistStudentStatus({ ...a, status: 'closed' }, now), 'closed');
});

test('parseAssignments membaca progres, nilai, has_work', () => {
  const [s] = parseAssignments([{
    id: 'a', kind: 'checklist', title: 'T', settings: { content: 'kotoba', activities: [{ type: 'flashcard', times: 1 }] },
    item_count: 2, opens_at: '2026-12-01T00:00:00Z', status: 'published', created_at: '2026-12-01T00:00:00Z',
    attempts_used: 0, submitted: false, progress: [{ activity: 0, count: 2, best_score: null }], grade: '88.50', grade_comment: 'Bagus',
  }]);
  assert.deepEqual(s.progress, [{ activity: 0, count: 2, bestScore: null }]);
  assert.equal(s.grade, 88.5);
  assert.equal(s.gradeComment, 'Bagus');
  const [t] = parseAssignments([{ id: 'b', kind: 'checklist', title: 'T', settings: {}, item_count: 1, opens_at: '', status: 'published', created_at: '', submitted_count: 1, has_work: true }]);
  assert.equal(t.hasWork, true);
});

test('ringkasan laporan checklist', () => {
  const report = parseAssignmentReport({
    assignment: { id: 'a', title: 'T', kind: 'checklist', status: 'published', max_attempts: 1,
      settings: { content: 'kotoba', activities: [{ type: 'flashcard', times: 1 }, { type: 'quiz' }] } },
    students: [
      { user_id: 'u1', display_name: 'A', done: true, grade: 90, progress: [{ activity: 0, count: 1 }, { activity: 1, count: 1, best_score: 80 }] },
      { user_id: 'u2', display_name: 'B', done: false, grade: null, progress: [{ activity: 0, count: 1 }] },
      { user_id: 'u3', display_name: 'C', done: false, grade: 70, progress: [] },
    ],
    items: [],
  }) as AssignmentReport;
  const s = summarizeChecklistReport(report)!;
  assert.equal(s.done, 1);
  assert.equal(s.graded, 2);
  assert.equal(s.gradeAverage, 80);
  assert.equal(s.quizAverage, 80);
  assert.deepEqual(s.perActivity.map(p => p.reached), [2, 1]);
});

test('input nilai guru', () => {
  assert.equal(parseGradeInput(''), null);
  assert.equal(parseGradeInput('88,5'), 88.5);
  assert.equal(parseGradeInput('100'), 100);
  assert.equal(parseGradeInput('101'), 'invalid');
  assert.equal(parseGradeInput('-1'), 'invalid');
  assert.equal(parseGradeInput('8.555'), 'invalid');
});

test('normalisasi checklist TS sama dengan SQL (batas & bawaan)', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/20261204_classroom_checklist.sql', import.meta.url), 'utf8');
  assert.match(sql, /between 1 and 6/);
  assert.match(sql, /least\(greatest\([^)]*'times'[^)]*\)[^)]*, 1\), 10\)|times[^\n]*10/);
  assert.match(sql, /'flashcard', 'writing', 'kanji_speed', 'kotoba_guess'/);
});

test('format nilai guru', async () => {
  const { formatGrade } = await import('./classroomCore');
  assert.equal(formatGrade(88.5), '88,5');
  assert.equal(formatGrade(90), '90');
});

test('premium: pesan server premium_required jadi pesan ramah', () => {
  assert.equal(isPremiumRequired({ message: 'premium_required' }), true);
  assert.equal(classroomError({ code: '42501', message: 'premium_required' }), PREMIUM_REQUIRED_MESSAGE);
  assert.equal(isPremiumRequired({ message: 'Akses ditolak' }), false);
  assert.equal(FEATURE_TIER.classroom, 'full');
});
