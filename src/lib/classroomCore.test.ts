import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  type AssignmentItem,
  type KanjiPayload,
  type KotobaPayload,
  type QuizSettings,
  type StudentAssignmentInfo,
  applicableDirections,
  buildJoinLink,
  canStartAttempt,
  classroomError,
  parseAssignments,
  parseMembers,
  parseMyClasses,
  totalPending,
  deriveSeed,
  formatJoinCode,
  gradeQuizItem,
  gradeSubmission,
  gradeWriteItem,
  isValidJoinCode,
  kanaMatches,
  meaningMatches,
  mulberry32,
  normKana,
  normMeaning,
  normalizeJoinCode,
  normalizeSettings,
  parseJoinCodeFromSearch,
  roundHalfAway,
  seededShuffle,
  splitMeaning,
  studentAssignmentStatus,
  validateItems,
  withinSubmitWindow,
} from './classroomCore';

const CASES = JSON.parse(
  readFileSync(new URL('../../supabase/tests/classroom_grading_cases.json', import.meta.url), 'utf8'),
) as {
  quiz: { kind: 'kotoba_quiz' | 'kanji_quiz'; payload: KotobaPayload & KanjiPayload; dir: string; answer: string | null; expected: boolean }[];
  write: { strokeCount: number; reps: number; mistakes: number; completed: boolean; expected: number }[];
};

test('kasus penilaian kuis bersama (sama dengan server)', () => {
  for (const c of CASES.quiz) {
    assert.equal(gradeQuizItem(c.kind, c.payload, c.dir, c.answer), c.expected,
      `${c.kind} ${c.dir} ${JSON.stringify(c.answer)} vs ${JSON.stringify(c.payload)}`);
  }
});

test('kasus penilaian menulis bersama (sama dengan server)', () => {
  for (const c of CASES.write) {
    const got = gradeWriteItem(c.strokeCount, c.reps, c.mistakes, c.completed);
    assert.ok(Math.abs(got - c.expected) < 1e-6, `${JSON.stringify(c)} -> ${got}`);
  }
});

test('kode gabung: normalisasi, validasi, format, link', () => {
  assert.equal(normalizeJoinCode(' abc 2-3k '), 'ABC23K');
  assert.ok(isValidJoinCode('abc 23k'));
  assert.ok(!isValidJoinCode('ABC10K'), '0/1 tidak dipakai');
  assert.ok(!isValidJoinCode('ABCDE'));
  assert.equal(formatJoinCode('abc23k'), 'ABC 23K');
  assert.equal(buildJoinLink('https://sevnquest.pages.dev/', 'abc23k'), 'https://sevnquest.pages.dev/?kelas=ABC23K');
  assert.equal(parseJoinCodeFromSearch('?kelas=abc23k&x=1'), 'ABC23K');
  assert.equal(parseJoinCodeFromSearch('kelas=ABC23K'), 'ABC23K');
  assert.equal(parseJoinCodeFromSearch('?kelas=SALAH'), null);
  assert.equal(parseJoinCodeFromSearch(''), null);
});

test('normalisasi jawaban', () => {
  assert.equal(normKana('タベモノ'), 'たべもの');
  assert.equal(normKana(' ヴァ・ヶ '), 'ゔぁゖ');
  assert.equal(normKana('コーヒー'), 'こーひー', 'tanda panjang ー tetap');
  assert.equal(normMeaning('  Air (minum)  '), 'air');
  assert.deepEqual(splitMeaning('Hubungan / Terkait; ikatan'), ['Hubungan', 'Terkait', 'ikatan']);
  assert.ok(meaningMatches('ikatan', 'Hubungan / Terkait; ikatan'));
  assert.ok(!meaningMatches('   ', 'apa saja'));
  assert.ok(kanaMatches('た', ['た.べる']));
  assert.ok(!kanaMatches('た', ['たべる']), 'batang hanya untuk kunyomi bertitik');
  assert.ok(!kanaMatches('x', [undefined, null]));
});

test('pembulatan seperti numeric Postgres', () => {
  assert.equal(roundHalfAway(66.66666, 2), 66.67);
  assert.equal(roundHalfAway(0.125, 2), 0.13);
  assert.equal(roundHalfAway(2.5, 0), 3);
  assert.equal(roundHalfAway(-2.5, 0), -3);
});

test('PRNG deterministik', () => {
  const a = mulberry32(42), b = mulberry32(42);
  for (let i = 0; i < 5; i++) assert.equal(a(), b());
  const s1 = seededShuffle([1, 2, 3, 4, 5, 6, 7, 8], mulberry32(7));
  const s2 = seededShuffle([1, 2, 3, 4, 5, 6, 7, 8], mulberry32(7));
  assert.deepEqual(s1, s2);
  assert.deepEqual([...s1].sort(), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.notEqual(deriveSeed(1, 0), deriveSeed(1, 1));
  assert.equal(deriveSeed(99, 'order'), deriveSeed(99, 'order'));
  for (let i = 0; i < 100; i++) {
    const v = mulberry32(i)();
    assert.ok(v >= 0 && v < 1);
  }
});

const kotobaItems: AssignmentItem[] = [
  { position: 0, ref_id: 'w1', payload: { word: '食べる', reading: 'たべる', meaningId: 'makan; santap' } },
  { position: 1, ref_id: 'w2', payload: { word: '食べ物', reading: 'たべもの', meaningId: 'makanan' } },
  { position: 2, ref_id: 'w3', payload: { word: '水', reading: 'みず', meaningId: 'air (minum)' } },
];

test('gradeSubmission kuis: sama dengan skenario uji server', () => {
  const settings = normalizeSettings('kotoba_quiz', { directions: ['jp_id', 'id_jp', 'ngawur'] }) as QuizSettings;
  assert.deepEqual(settings.directions, ['id_jp', 'jp_id']);
  const r = gradeSubmission(settings, kotobaItems, [
    { position: 0, dir: 'jp_id', answer: 'Makan' },
    { position: 0, dir: 'jp_id', answer: 'salah' },
    { position: 1, dir: 'id_jp', answer: 'タベモノ' },
    { position: 2, dir: 'kanji_reading', answer: 'みず' },
  ]);
  assert.equal(r.score, 66.67);
  assert.deepEqual(r.itemResults.map(x => 'correct' in x && x.correct), [true, true, false]);
  const r2 = gradeSubmission(settings, kotobaItems, [
    { position: 0, dir: 'jp_id', answer: 'santap' },
    { position: 1, dir: 'jp_id', answer: 'minuman' },
    { position: 2, dir: 'jp_id', answer: 'Air' },
  ]);
  assert.equal(r2.score, 66.67);
  assert.equal(gradeSubmission(settings, kotobaItems, []).score, 0, 'tanpa jawaban = 0');
});

test('gradeSubmission menulis: sama dengan skenario uji server', () => {
  const settings = normalizeSettings('kanji_write', { repetitions: 1 });
  const items: AssignmentItem[] = [
    { position: 0, ref_id: 'k1', payload: { character: '口', meaningId: 'mulut', strokeCount: 3 } },
    { position: 1, ref_id: 'k2', payload: { character: '日', meaningId: 'hari', strokeCount: 4 } },
    { position: 2, ref_id: 'k3', payload: { character: '木', meaningId: 'pohon', strokeCount: 4 } },
  ];
  const r = gradeSubmission(settings, items, [
    { position: 0, mistakes: 3, completed: true },
    { position: 1, mistakes: 0, completed: false },
    { position: 2, mistakes: 9999, completed: true },
  ]);
  assert.equal(r.score, 16.67);
  assert.equal((r.itemResults[2] as { mistakes: number }).mistakes, 999);
});

test('normalizeSettings membatasi nilai', () => {
  assert.deepEqual(normalizeSettings('kotoba_quiz', { secondsPerQuestion: 999, answerMode: 'typed', showResultToStudent: 'score' }), {
    kind: 'kotoba_quiz', directions: ['jp_id'], answerMode: 'typed', secondsPerQuestion: 120, showResultToStudent: 'score',
  });
  assert.equal((normalizeSettings('kotoba_quiz', {}) as QuizSettings).secondsPerQuestion, 20);
  assert.equal((normalizeSettings('kotoba_quiz', { secondsPerQuestion: -3 }) as QuizSettings).secondsPerQuestion, 0);
  assert.deepEqual(normalizeSettings('kanji_write', { repetitions: 9 }), {
    kind: 'kanji_write', repetitions: 5, showOutline: false, showResultToStudent: 'score_and_answers',
  });
});

test('validateItems', () => {
  assert.match(validateItems('kotoba_quiz', [])!, /1 sampai 50/);
  assert.equal(validateItems('kotoba_quiz', kotobaItems), null);
  assert.match(validateItems('kanji_write', [{ ref_id: 'k', payload: { character: '食', meaningId: 'm' } as KanjiPayload }])!, /strokeCount/);
  assert.match(validateItems('kanji_write', [{ ref_id: 'k', payload: { character: '食べ', meaningId: 'm', strokeCount: 9 } }])!, /character/);
  const many = Array.from({ length: 51 }, (_, i) => ({ ref_id: `w${i}`, payload: kotobaItems[0].payload }));
  assert.match(validateItems('kotoba_quiz', many)!, /1 sampai 50/);
  const big = { word: 'x', reading: 'x', meaningId: 'y'.repeat(3000) };
  assert.match(validateItems('kotoba_quiz', [{ ref_id: 'w', payload: big }])!, /tidak valid/);
});

test('applicableDirections', () => {
  assert.deepEqual(
    applicableDirections('kotoba_quiz', { word: 'コーヒー', reading: 'コーヒー', meaningId: 'kopi' }, ['jp_id', 'kanji_reading']),
    ['jp_id'],
  );
  assert.deepEqual(
    applicableDirections('kanji_quiz', { character: '々', meaningId: 'pengulang', strokeCount: 3 }, ['kanji_reading', 'id_jp']),
    ['id_jp'],
  );
});

test('status tugas dari sisi siswa', () => {
  const now = new Date('2026-12-10T10:00:00Z');
  const base: StudentAssignmentInfo = {
    status: 'published', opens_at: '2026-12-01T00:00:00Z', due_at: '2026-12-20T00:00:00Z',
    max_attempts: 1, attempts_used: 0, submitted: false, in_progress_id: null,
  };
  assert.equal(studentAssignmentStatus(base, now), 'open');
  assert.ok(canStartAttempt(base, now));
  assert.equal(studentAssignmentStatus({ ...base, opens_at: '2026-12-11T00:00:00Z' }, now), 'upcoming');
  assert.ok(!canStartAttempt({ ...base, opens_at: '2026-12-11T00:00:00Z' }, now));
  assert.equal(studentAssignmentStatus({ ...base, due_at: '2026-12-09T00:00:00Z' }, now), 'late_open');
  assert.equal(studentAssignmentStatus({ ...base, attempts_used: 1, submitted: true }, now), 'submitted');
  assert.ok(!canStartAttempt({ ...base, attempts_used: 1, submitted: true }, now));
  assert.equal(studentAssignmentStatus({ ...base, attempts_used: 1 }, now), 'exhausted');
  assert.equal(studentAssignmentStatus({ ...base, in_progress_id: 's1', attempts_used: 1 }, now), 'in_progress');
  assert.ok(canStartAttempt({ ...base, in_progress_id: 's1', attempts_used: 1 }, now));
  assert.equal(studentAssignmentStatus({ ...base, status: 'closed' }, now), 'closed');
  assert.ok(!canStartAttempt({ ...base, status: 'closed' }, now));
  assert.ok(withinSubmitWindow('2026-12-10T09:40:00Z', now));
  assert.ok(!withinSubmitWindow('2026-12-10T09:20:00Z', now));
});


test('parse data RPC kelas', () => {
  const mc = parseMyClasses({
    teaching: [{ id: 'c1', name: 'Kelas A', level: 'N5', teacher_name: 'Bu Sari', join_code: 'ABC23K', join_open: true,
                 archived_at: null, created_at: '2026-12-01T00:00:00Z', member_count: 3, published_count: '2' }, null],
    studying: [{ id: 'c2', name: 'Kelas B', display_name: 'Andi', joined_at: 'x', pending_count: 2 },
               { id: 'c3', name: 'Kelas C', pending_count: 1 }, { name: 'tanpa id' }],
  });
  assert.equal(mc.teaching.length, 1);
  assert.equal(mc.teaching[0].publishedCount, 2);
  assert.equal(mc.studying.length, 2);
  assert.equal(totalPending(mc), 3);
  assert.deepEqual(parseMyClasses(null), { teaching: [], studying: [] });

  assert.deepEqual(parseMembers([{ user_id: 'u1', display_name: 'Andi', student_no: '', joined_at: 't' }]),
    [{ userId: 'u1', displayName: 'Andi', studentNo: null, joinedAt: 't' }]);

  const [t] = parseAssignments([{ id: 'a1', kind: 'kanji_write', title: 'T', item_count: 5, opens_at: 'o', max_attempts: 2,
                                  status: 'published', created_at: 'c', submitted_count: 4 }]);
  assert.equal(t.submittedCount, 4);
  assert.equal(t.attemptsUsed, undefined);
  const [s] = parseAssignments([{ id: 'a1', kind: 'aneh', title: 'T', status: 'closed', attempts_used: 1, best_score: '87.5',
                                  submitted: true, in_progress_id: null }]);
  assert.equal(s.kind, 'kotoba_quiz');
  assert.equal(s.bestScore, 87.5);
  assert.equal(s.maxAttempts, 1);
});

test('pesan error RPC kelas', () => {
  assert.match(classroomError({ code: 'PGRST202', message: 'Could not find the function' }), /belum aktif/);
  assert.equal(classroomError({ code: 'P0001', message: 'Kelas sudah penuh (maks 60 siswa).' }), 'Kelas sudah penuh (maks 60 siswa).');
  assert.match(classroomError({ code: '42501', message: 'Harus login untuk memakai fitur Kelas.' }), /Masuk ke akun/);
  assert.equal(classroomError({ code: '42501', message: 'Kelas tidak ditemukan atau kamu bukan gurunya.' }), 'Kelas tidak ditemukan atau kamu bukan gurunya.');
  assert.equal(classroomError({ code: '42501', message: 'permission denied for function x' }), 'Akses ditolak.');
  assert.match(classroomError({ message: 'TypeError: Failed to fetch' }), /koneksi/);
});

test('datetime-local <-> ISO, kecocokan item, validasi draf', async () => {
  const { toLocalInput, fromLocalInput, itemFitsKind, draftProblem } = await import('./classroomCore');
  const local = '2026-12-05T07:30';
  assert.equal(toLocalInput(fromLocalInput(local)), local);
  assert.equal(fromLocalInput(''), null);
  assert.equal(fromLocalInput('kemarin'), null);
  assert.equal(toLocalInput(null), '');
  const kotoba = { ref_id: 'w', payload: { word: '水', reading: 'みず', meaningId: 'air' } };
  const kanji = { ref_id: 'k', payload: { character: '水', meaningId: 'air', strokeCount: 4 } };
  const kana = { ref_id: 'kana:あ', payload: { character: 'あ', meaningId: 'a', strokeCount: 3 } };
  assert.ok(itemFitsKind('kotoba_quiz', kotoba) && !itemFitsKind('kotoba_quiz', kanji));
  assert.ok(itemFitsKind('kanji_quiz', kanji) && !itemFitsKind('kanji_quiz', kana));
  assert.ok(itemFitsKind('kanji_write', kana) && !itemFitsKind('kanji_write', kotoba));
  assert.match(draftProblem({ title: ' ', itemCount: 3, opensAt: null, dueAt: null })!, /Judul/);
  assert.match(draftProblem({ title: 'T', itemCount: 0, opensAt: null, dueAt: null })!, /minimal/);
  assert.match(draftProblem({ title: 'T', itemCount: 3, opensAt: '2026-12-05T00:00:00Z', dueAt: '2026-12-04T00:00:00Z' })!, /Tenggat/);
  assert.equal(draftProblem({ title: 'T', itemCount: 3, opensAt: null, dueAt: '2999-01-01T00:00:00Z' }), null);
});

test('parse pengerjaan & hasil, error jaringan, hadiah, jawaban benar', async () => {
  const m = await import('./classroomCore');
  const started = m.parseStartedAttempt({
    submission_id: 's1', attempt_no: 1, seed: 123, started_at: 'a', expires_at: 'b',
    assignment: { id: 'a1', kind: 'kotoba_quiz', title: 'T', settings: { directions: ['jp_id'], secondsPerQuestion: 10 } },
    items: [{ position: 0, ref_id: 'w1', payload: { word: '水', reading: 'みず', meaningId: 'air' } }, { position: 1 }],
  })!;
  assert.equal(started.seed, 123);
  assert.equal(started.items.length, 1);
  assert.equal((started.assignment.settings as QuizSettings).secondsPerQuestion, 10);
  assert.equal(m.parseStartedAttempt({ submission_id: 's', assignment: { kind: 'aneh' } }), null);

  const r = m.parseSubmitResult({ submission_id: 's1', score: '66.67', late: true, first_completion: true, item_results: null, correct_answers: null })!;
  assert.equal(r.score, 66.67);
  assert.equal(r.itemResults, null);
  assert.ok(r.firstCompletion && r.late);

  assert.ok(m.isNetworkErrorMessage('Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.'));
  assert.ok(!m.isNetworkErrorMessage('Waktu pengerjaan sudah habis.'));
  assert.deepEqual(m.classroomRewardInputs(20, 66.67), { totalQuestions: 20, correctCount: 13 });
  assert.deepEqual(m.classroomRewardInputs(0, 100), { totalQuestions: 1, correctCount: 1 });

  assert.equal(m.expectedAnswerText('kotoba_quiz', { word: '水', reading: 'みず', meaningId: 'air' }, 'id_jp'), '水 (みず)');
  assert.equal(m.expectedAnswerText('kanji_quiz', { character: '食', meaningId: 'makan', strokeCount: 9, onyomi: ['ショク'], kunyomi: ['た.べる'] }, 'kanji_reading'), 'ショク、たべる');
});

test('laporan guru: parse ringkasan kelas & laporan tugas, rangkuman', async () => {
  const m = await import('./classroomCore');
  const ov = m.parseClassOverview({
    members: [{ user_id: 'u1', display_name: 'Andi', student_no: '01', joined_at: 'x' }],
    assignments: [{ id: 'a1', title: 'T', kind: 'kanji_write', status: 'published', due_at: null }],
    cells: [{ user_id: 'u1', assignment_id: 'a1', attempts: 2, best_score: '87.5', submitted: true, late: false }, { user_id: 'x' }],
  });
  assert.equal(ov.cells.size, 1);
  assert.equal(ov.cells.get(m.cellKey('u1', 'a1'))!.bestScore, 87.5);
  assert.equal(ov.assignments[0].kind, 'kanji_write');

  const rep = m.parseAssignmentReport({
    assignment: { id: 'a1', title: 'Kosakata', kind: 'kotoba_quiz', status: 'published', max_attempts: 1 },
    students: [
      { user_id: 'u1', display_name: 'Andi', best_score: 100, late: false, total_ms: 65000, focus_lost: 0, attempts: 1 },
      { user_id: 'u2', display_name: 'Budi', best_score: 50, late: true, total_ms: 30000, focus_lost: 4, attempts: 1 },
      { user_id: 'u3', display_name: 'Citra', best_score: null, attempts: 0 },
    ],
    items: [
      { position: 0, ref_id: 'w1', payload: { word: '水', reading: 'みず', meaningId: 'air' }, answered: 2, correct_rate: 1, top_wrong: [] },
      { position: 1, ref_id: 'w2', payload: { word: '山', reading: 'やま', meaningId: 'gunung' }, answered: 2, correct_rate: 0.5, top_wrong: [{ answer: 'sungai', count: 1 }] },
      { position: 2, ref_id: 'w3', payload: { word: '川', reading: 'かわ', meaningId: 'sungai' }, answered: 0, correct_rate: null, top_wrong: [] },
    ],
  })!;
  const sum = m.summarizeReport(rep);
  assert.deepEqual([sum.submitted, sum.total, sum.average, sum.late, sum.focusFlagged], [2, 3, 75, 1, 1]);
  assert.deepEqual(sum.hardest.map(i => i.position), [1, 0]);
  assert.equal(rep.items[1].topWrong[0].answer, 'sungai');
  assert.equal(m.parseAssignmentReport({ assignment: null }), null);
  assert.equal(m.formatDuration(65000), '1 mnt 5 dtk');
  assert.equal(m.formatDuration(null), '-');
});

test('tugas kustom: kasus penilaian bersama (sama dengan server)', async () => {
  const m = await import('./classroomCore');
  const cases = (CASES as unknown as { custom: { _name: string; settings: Record<string, unknown>; items: AssignmentItem[]; answers: never[]; expected: number }[] }).custom;
  assert.ok(cases.length >= 3);
  for (const c of cases) {
    const settings = m.normalizeSettings('custom', c.settings) as import('./classroomCore').CustomSettings;
    assert.equal(m.gradeSubmission(settings, c.items, c.answers).score, c.expected, c._name);
  }
});

test('tugas kustom: normalisasi, masalah, saran, ringkasan, konversi tugas lama', async () => {
  const m = await import('./classroomCore');
  const s = m.normalizeCustom({ content: 'kanji', steps: [{ type: 'write', repetitions: 99 }, { type: 'lompat' }, { type: 'quiz', directions: ['x'] }] });
  assert.deepEqual(s.steps, [{ type: 'write', repetitions: 10 }, { type: 'quiz', directions: ['jp_id'], answerMode: 'choice', secondsPerQuestion: 20 }]);
  assert.match(m.customProblem(m.normalizeCustom({ steps: [{ type: 'study' }] }))!, /minimal satu/);
  assert.match(m.customProblem(m.normalizeCustom({ steps: [] }))!, /1 sampai 6/);
  assert.equal(m.customProblem(s), null);

  assert.equal(m.suggestedRepetitions(10), 7, '10 kotoba -> 7x');
  assert.equal(m.suggestedRepetitions(50), 2);
  assert.equal(m.suggestedRepetitions(3), 10);
  const sug = m.suggestSteps({ content: 'kotoba', itemCount: 10, hasKanji: true });
  assert.deepEqual(sug.map(x => x.type), ['study', 'write', 'quiz', 'quiz']);
  assert.equal(m.describeAssignment('custom', { kind: 'custom', content: 'kotoba', steps: sug, showResultToStudent: 'score' }),
    'Hafalan · Menulis 7x · Kuis bahasa Jepang & arti · Kuis cara baca');
  assert.deepEqual(m.suggestSteps({ content: 'kanji', itemCount: 46, hasKanji: false }).map(x => x.type), ['study', 'write']);
  assert.ok(m.estimateMinutes(sug, [{ payload: { word: '食べ物', reading: 'たべもの', meaningId: 'm' } }]) >= 1);

  assert.deepEqual(m.writeCharsOfWord('食べ物'), ['食', 'べ', '物']);
  assert.deepEqual(m.writeCharsOfWord('コーヒー'), ['コ', 'ヒ']);
  assert.deepEqual(m.writeCharsOfWord('人々'), ['人']);

  const legacy = m.legacyToCustom(m.normalizeSettings('kanji_write', { repetitions: 3 }));
  assert.deepEqual(legacy.steps, [{ type: 'write', repetitions: 3 }]);
  assert.equal(legacy.content, 'kanji');
  assert.equal(m.legacyToCustom(m.normalizeSettings('kotoba_quiz', {})).content, 'kotoba');
  assert.ok(m.itemFitsContent('kotoba', { payload: { word: 'a', reading: 'a', meaningId: 'a' } }));
  assert.ok(!m.itemFitsContent('kanji', { payload: { word: 'a', reading: 'a', meaningId: 'a' } }));
});

test('laporan: rata-rata per langkah tugas kustom', async () => {
  const m = await import('./classroomCore');
  const rep = m.parseAssignmentReport({
    assignment: { id: 'a', title: 'T', kind: 'custom', status: 'published', max_attempts: 1 },
    steps: [{ index: 0, type: 'study', config: { type: 'study' }, average: null },
            { index: 1, type: 'write', config: { type: 'write', repetitions: 7 }, average: 87.5 }],
    students: [], items: [],
  })!;
  assert.equal(rep.steps.length, 2);
  assert.equal(m.describeStep(rep.steps[1].config), 'Menulis 7x');
  assert.equal(rep.steps[1].average, 87.5);
  assert.deepEqual(m.parseAssignmentReport({ assignment: { id: 'a', kind: 'kanji_write' } })!.steps, []);
});
