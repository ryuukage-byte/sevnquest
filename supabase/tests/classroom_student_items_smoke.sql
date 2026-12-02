-- Uji asap student_assignment_items untuk Supabase sungguhan (dalam transaksi yang sama dengan migrasinya).
insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-00000000c3a1', 'authenticated', 'authenticated', 'kelas-smoke3-guru@invalid.local'),
  ('00000000-0000-4000-8000-00000000c3b1', 'authenticated', 'authenticated', 'kelas-smoke3-s1@invalid.local'),
  ('00000000-0000-4000-8000-00000000c3b2', 'authenticated', 'authenticated', 'kelas-smoke3-s2@invalid.local');

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c3a1', true);
set local role authenticated;
do $$ declare r jsonb; a uuid; begin
  r := public.create_class('Smoke rak', 'N5', 'Guru');
  perform set_config('kelas.code', r->>'join_code', true);
  a := public.save_assignment((r->>'id')::uuid, null, 'custom', 'Smoke rak', null,
    '{"content":"kotoba","steps":[{"type":"quiz","directions":["jp_id"]}]}',
    '[{"ref_id":"w1","payload":{"word":"水","reading":"みず","meaningId":"air"}}]');
  perform public.set_assignment_status(a, 'published');
  perform set_config('kelas.assignment_id', a::text, true);
end $$;
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c3b1', true);
set local role authenticated;
do $$ declare s jsonb; res jsonb; begin
  perform public.join_class(current_setting('kelas.code'), 'Siswa', null, true);
  begin
    perform public.student_assignment_items(current_setting('kelas.assignment_id')::uuid);
    raise exception 'GAGAL: item terbaca sebelum dikumpulkan';
  exception when others then if sqlerrm like 'GAGAL%' then raise; end if; end;
  s := public.start_attempt(current_setting('kelas.assignment_id')::uuid);
  perform public.submit_attempt((s->>'submission_id')::uuid, '[{"step":0,"position":0,"dir":"jp_id","answer":"air"}]', 0);
  res := public.student_assignment_items(current_setting('kelas.assignment_id')::uuid);
  if jsonb_array_length(res->'items') <> 1 or res->'items'->0->'payload'->>'word' <> '水' then raise exception 'GAGAL: item %', res; end if;
end $$;
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c3b2', true);
set local role authenticated;
do $$ begin
  begin
    perform public.student_assignment_items(current_setting('kelas.assignment_id')::uuid);
    raise exception 'GAGAL: bukan anggota bisa membaca item';
  exception when others then if sqlerrm like 'GAGAL%' then raise; end if; end;
end $$;
reset role;

delete from auth.users where id in ('00000000-0000-4000-8000-00000000c3a1', '00000000-0000-4000-8000-00000000c3b1', '00000000-0000-4000-8000-00000000c3b2');
do $$ begin
  if exists (select 1 from public.classes where name = 'Smoke rak') then raise exception 'GAGAL: data uji tersisa'; end if;
end $$;
select set_config('request.jwt.claim.sub', '', true);
