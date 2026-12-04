-- Uji asap tugas kustom (20261202_classroom_custom.sql) untuk Supabase sungguhan, dijalankan di DALAM transaksi
-- yang sama dengan migrasinya: gagal = migrasi batal. Data uji dibersihkan di akhir.
insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-00000000c2a1', 'authenticated', 'authenticated', 'kelas-smoke2-guru@invalid.local'),
  ('00000000-0000-4000-8000-00000000c2b1', 'authenticated', 'authenticated', 'kelas-smoke2-s1@invalid.local');

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c2a1', true);
set local role authenticated;
do $$
declare r jsonb; a uuid;
begin
  r := public.create_class('Smoke kustom', 'N5', 'Guru');
  perform set_config('kelas.class_id', r->>'id', true);
  perform set_config('kelas.code', r->>'join_code', true);
  begin
    perform public.save_assignment((r->>'id')::uuid, null, 'custom', 'X', null, '{"content":"kotoba","steps":[{"type":"study"}]}',
      '[{"ref_id":"w1","payload":{"word":"水","reading":"みず","meaningId":"air","writeStrokes":4}}]');
    raise exception 'GAGAL: tugas hanya hafalan diterima';
  exception when others then if sqlerrm like 'GAGAL%' then raise; end if; end;
  a := public.save_assignment((r->>'id')::uuid, null, 'custom', 'Smoke kustom', null,
    '{"content":"kotoba","steps":[{"type":"study"},{"type":"write","repetitions":2},{"type":"quiz","directions":["jp_id"]}]}',
    '[{"ref_id":"w1","payload":{"word":"水","reading":"みず","meaningId":"air","writeStrokes":4}},
      {"ref_id":"w2","payload":{"word":"山","reading":"やま","meaningId":"gunung","writeStrokes":3}}]');
  perform public.set_assignment_status(a, 'published');
  perform set_config('kelas.assignment_id', a::text, true);
end $$;
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c2b1', true);
set local role authenticated;
do $$
declare s jsonb; res jsonb;
begin
  if (public.join_class(current_setting('kelas.code'), 'Siswa', null, true))->>'ok' <> 'true' then raise exception 'GAGAL: join'; end if;
  s := public.start_attempt(current_setting('kelas.assignment_id')::uuid);
  res := public.submit_attempt((s->>'submission_id')::uuid,
    '[{"step":1,"position":0,"mistakes":4,"completed":true},{"step":1,"position":1,"mistakes":0,"completed":true},
      {"step":2,"position":0,"dir":"jp_id","answer":"Air"},{"step":2,"position":1,"dir":"jp_id","answer":"sungai"}]', 0);
  if (res->>'score')::numeric <> 68.75 then raise exception 'GAGAL: nilai kustom %', res; end if;
end $$;
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c2a1', true);
set local role authenticated;
do $$ declare rep jsonb; begin
  rep := public.teacher_assignment_report(current_setting('kelas.assignment_id')::uuid);
  if jsonb_array_length(rep->'steps') <> 3 or (rep->'steps'->1->>'average')::numeric <> 87.5 then raise exception 'GAGAL: laporan langkah %', rep->'steps'; end if;
end $$;
reset role;

delete from auth.users where id in ('00000000-0000-4000-8000-00000000c2a1', '00000000-0000-4000-8000-00000000c2b1');
do $$ begin
  if exists (select 1 from public.classes where name = 'Smoke kustom') then raise exception 'GAGAL: data uji tersisa'; end if;
end $$;
select set_config('request.jwt.claim.sub', '', true);
