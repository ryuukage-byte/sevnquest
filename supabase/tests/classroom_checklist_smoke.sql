-- Uji asap tugas checklist (20261204_classroom_checklist.sql) untuk Supabase sungguhan, dalam transaksi yang sama
-- dengan migrasinya (gagal = batal). Data uji dibersihkan di akhir.
insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-00000000c4a1', 'authenticated', 'authenticated', 'kelas-smoke4-guru@invalid.local'),
  ('00000000-0000-4000-8000-00000000c4b1', 'authenticated', 'authenticated', 'kelas-smoke4-s1@invalid.local'),
  ('00000000-0000-4000-8000-00000000c4b2', 'authenticated', 'authenticated', 'kelas-smoke4-s2@invalid.local');

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c4a1', true);
set local role authenticated;
do $$ declare r jsonb; a uuid; begin
  r := public.create_class('Smoke checklist', 'N5', 'Guru');
  perform set_config('kelas.class_id', r->>'id', true);
  perform set_config('kelas.code', r->>'join_code', true);
  begin
    perform public.save_assignment((r->>'id')::uuid, null, 'checklist', 'X', null,
      '{"content":"kotoba","activities":[{"type":"quiz"},{"type":"quiz"}]}',
      '[{"ref_id":"w1","payload":{"word":"水","reading":"みず","meaningId":"air"}}]');
    raise exception 'GAGAL: dua kuis diterima';
  exception when others then if sqlerrm like 'GAGAL%' then raise; end if; end;
  a := public.save_assignment((r->>'id')::uuid, null, 'checklist', 'Smoke checklist', null,
    '{"content":"kotoba","activities":[{"type":"flashcard","times":1},{"type":"writing","times":2},{"type":"quiz","directions":["jp_id"]}]}',
    '[{"ref_id":"w1","payload":{"word":"水","reading":"みず","meaningId":"air"}},
      {"ref_id":"w2","payload":{"word":"山","reading":"やま","meaningId":"gunung"}}]');
  perform public.set_assignment_status(a, 'published');
  perform set_config('kelas.assignment_id', a::text, true);
end $$;
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c4b1', true);
set local role authenticated;
do $$ declare a uuid := current_setting('kelas.assignment_id')::uuid; r jsonb; s jsonb; res jsonb; begin
  perform public.join_class(current_setting('kelas.code'), 'Siswa', '01', true);
  if jsonb_array_length((public.student_assignment_items(a))->'items') <> 2 then raise exception 'GAGAL: item checklist harus bisa dibaca sejak awal'; end if;
  if (public.list_my_classes()->'studying'->0->>'pending_count')::int <> 1 then raise exception 'GAGAL: pending awal'; end if;
  r := public.report_activity(a, 0, null);
  if (r->>'count')::int <> 1 then raise exception 'GAGAL: flashcard %', r; end if;
  r := public.report_activity(a, 0, null);
  if (r->>'counted')::boolean then raise exception 'GAGAL: klik ganda dihitung'; end if;
  begin perform public.report_activity(a, 2, 100); raise exception 'GAGAL: kuis lewat report_activity';
  exception when others then if sqlerrm like 'GAGAL%' then raise; end if; end;
  begin perform public.report_activity(a, 9, null); raise exception 'GAGAL: aktivitas tak dikenal';
  exception when others then if sqlerrm like 'GAGAL%' then raise; end if; end;
  begin insert into public.classroom_progress (assignment_id, user_id, activity, count) values (a, auth.uid(), 1, 99); raise exception 'GAGAL: tulis langsung';
  exception when insufficient_privilege then null; end;
  -- kuis dinilai server -> centang aktivitas kuis
  s := public.start_attempt(a);
  res := public.submit_attempt((s->>'submission_id')::uuid, '[{"step":0,"position":0,"dir":"jp_id","answer":"air"},{"step":0,"position":1,"dir":"jp_id","answer":"sungai"}]', 0);
  if (res->>'score')::numeric <> 50 then raise exception 'GAGAL: nilai kuis %', res; end if;
  if (select count from public.classroom_progress where assignment_id = a and user_id = auth.uid() and activity = 2) <> 1 then raise exception 'GAGAL: progres kuis'; end if;
end $$;
reset role;
-- menulis 2x (lewati jeda 5 detik dengan memundurkan updated_at; superuser)
update public.classroom_progress set updated_at = now() - interval '1 minute';
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c4b1', true);
set local role authenticated;
do $$ declare a uuid := current_setting('kelas.assignment_id')::uuid; begin
  perform public.report_activity(a, 1, null);
end $$;
reset role;
update public.classroom_progress set updated_at = now() - interval '1 minute';
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c4b1', true);
set local role authenticated;
do $$ declare a uuid := current_setting('kelas.assignment_id')::uuid; l jsonb; begin
  perform public.report_activity(a, 1, null);
  l := public.list_class_assignments(current_setting('kelas.class_id')::uuid);
  if (l->0->>'submitted')::boolean is distinct from true then raise exception 'GAGAL: checklist belum selesai %', l->0; end if;
  if jsonb_array_length(l->0->'progress') <> 3 then raise exception 'GAGAL: progres di daftar'; end if;
  if (public.list_my_classes()->'studying'->0->>'pending_count')::int <> 0 then raise exception 'GAGAL: pending setelah selesai'; end if;
end $$;
reset role;

-- guru: laporan, ringkasan, nilai
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c4a1', true);
set local role authenticated;
do $$ declare a uuid := current_setting('kelas.assignment_id')::uuid; rep jsonb; ov jsonb; begin
  rep := public.teacher_assignment_report(a);
  if (rep->'students'->0->>'done')::boolean is distinct from true or jsonb_array_length(rep->'students'->0->'progress') <> 3 then
    raise exception 'GAGAL: laporan checklist %', rep->'students'; end if;
  perform public.set_student_grade(a, '00000000-0000-4000-8000-00000000c4b1', 88.5, 'Bagus, tingkatkan menulis');
  begin perform public.set_student_grade(a, '00000000-0000-4000-8000-00000000c4b1', 120, null); raise exception 'GAGAL: nilai >100';
  exception when others then if sqlerrm like 'GAGAL%' then raise; end if; end;
  ov := public.teacher_class_overview(current_setting('kelas.class_id')::uuid);
  if (ov->'cells'->0->>'grade')::numeric <> 88.5 or (ov->'cells'->0->>'submitted')::boolean is distinct from true then
    raise exception 'GAGAL: ringkasan %', ov->'cells'; end if;
end $$;
reset role;

-- siswa melihat nilainya; orang luar tidak bisa memberi nilai / melihat progres
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c4b1', true);
set local role authenticated;
do $$ declare l jsonb; begin
  l := public.list_class_assignments(current_setting('kelas.class_id')::uuid);
  if (l->0->>'grade')::numeric <> 88.5 or l->0->>'grade_comment' <> 'Bagus, tingkatkan menulis' then raise exception 'GAGAL: nilai siswa %', l->0; end if;
  begin perform public.set_student_grade(current_setting('kelas.assignment_id')::uuid, auth.uid(), 100, null); raise exception 'GAGAL: siswa memberi nilai';
  exception when others then if sqlerrm like 'GAGAL%' then raise; end if; end;
end $$;
reset role;
-- checklist tanpa kuis: progres saja sudah mengunci aktivitas & mencegah hapus
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c4a1', true);
set local role authenticated;
do $$ declare b uuid; begin
  b := public.save_assignment(current_setting('kelas.class_id')::uuid, null, 'checklist', 'Flashcard saja', null,
    '{"content":"kotoba","activities":[{"type":"flashcard","times":2}]}',
    '[{"ref_id":"w1","payload":{"word":"水","reading":"みず","meaningId":"air"}}]');
  perform public.set_assignment_status(b, 'published');
  perform set_config('kelas.b_id', b::text, true);
  if (select (e->>'has_work')::boolean from jsonb_array_elements(public.list_class_assignments(current_setting('kelas.class_id')::uuid)) e
      where e->>'id' = b::text) then raise exception 'GAGAL: has_work awal'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c4b1', true);
set local role authenticated;
select public.report_activity(current_setting('kelas.b_id')::uuid, 0, null);
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c4a1', true);
set local role authenticated;
do $$ declare b uuid := current_setting('kelas.b_id')::uuid; l jsonb; begin
  select e into l from jsonb_array_elements(public.list_class_assignments(current_setting('kelas.class_id')::uuid)) e where e->>'id' = b::text;
  if (l->>'has_work')::boolean is distinct from true then raise exception 'GAGAL: has_work setelah progres %', l; end if;
  perform public.save_assignment(current_setting('kelas.class_id')::uuid, b, 'checklist', 'Judul baru', null,
    '{"content":"kotoba","activities":[{"type":"writing","times":5}]}',
    '[{"ref_id":"w1","payload":{"word":"水","reading":"みず","meaningId":"air"}}]');
  select e into l from jsonb_array_elements(public.list_class_assignments(current_setting('kelas.class_id')::uuid)) e where e->>'id' = b::text;
  if l->>'title' <> 'Judul baru' or l->'settings'->'activities'->0->>'type' <> 'flashcard' then
    raise exception 'GAGAL: aktivitas berubah padahal sudah ada progres %', l; end if;
  begin perform public.delete_assignment(b); raise exception 'GAGAL: tugas berprogres terhapus';
  exception when others then if sqlerrm like 'GAGAL%' then raise; end if; end;
end $$;
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c4b2', true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.classroom_progress) + (select count(*) from public.classroom_grades) <> 0 then raise exception 'GAGAL: orang luar melihat progres/nilai'; end if;
end $$;
reset role;

-- keluar kelas menghapus progres & nilai
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c4b1', true);
set local role authenticated;
select public.leave_class(current_setting('kelas.class_id')::uuid);
reset role;
do $$ begin
  if exists (select 1 from public.classroom_progress where user_id = '00000000-0000-4000-8000-00000000c4b1')
     or exists (select 1 from public.classroom_grades where user_id = '00000000-0000-4000-8000-00000000c4b1') then
    raise exception 'GAGAL: progres/nilai tersisa setelah keluar'; end if;
end $$;

delete from auth.users where id in ('00000000-0000-4000-8000-00000000c4a1', '00000000-0000-4000-8000-00000000c4b1', '00000000-0000-4000-8000-00000000c4b2');
do $$ begin
  if exists (select 1 from public.classes where name = 'Smoke checklist') then raise exception 'GAGAL: data uji tersisa'; end if;
end $$;
select set_config('request.jwt.claim.sub', '', true);
