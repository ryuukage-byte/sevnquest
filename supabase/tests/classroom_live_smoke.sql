-- Uji asap Ruang Kelas untuk lingkungan Supabase sungguhan (staging/live).
-- Dijalankan SETELAH 20261201_classroom.sql di DALAM transaksi yang sama: bila satu pemeriksaan gagal,
-- seluruh transaksi (termasuk migrasi) batal. Data uji dibersihkan di akhir (pengguna uji dihapus,
-- semua baris kelas ikut terhapus lewat on delete cascade).
insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-00000000c1a1', 'authenticated', 'authenticated', 'kelas-smoke-guru@invalid.local'),
  ('00000000-0000-4000-8000-00000000c1b1', 'authenticated', 'authenticated', 'kelas-smoke-s1@invalid.local'),
  ('00000000-0000-4000-8000-00000000c1b2', 'authenticated', 'authenticated', 'kelas-smoke-s2@invalid.local');

-- anon tidak punya akses
set local role anon;
do $$ begin
  begin perform public.create_class('x'); raise exception 'GAGAL: anon create_class'; exception when insufficient_privilege then null; end;
  begin perform count(*) from public.classes; raise exception 'GAGAL: anon select'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- guru membuat kelas + tugas
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c1a1', true);
set local role authenticated;
do $$
declare r jsonb; a uuid;
begin
  r := public.create_class('Smoke', 'N5', 'Guru');
  perform set_config('kelas.class_id', r->>'id', true);
  perform set_config('kelas.code', r->>'join_code', true);
  a := public.save_assignment((r->>'id')::uuid, null, 'kotoba_quiz', 'Smoke quiz', null, '{"directions":["jp_id","id_jp"]}',
    '[{"ref_id":"w1","payload":{"word":"食べ物","reading":"たべもの","meaningId":"makanan"}},
      {"ref_id":"w2","payload":{"word":"水","reading":"みず","meaningId":"air (minum)"}}]');
  perform public.set_assignment_status(a, 'published');
  perform set_config('kelas.assignment_id', a::text, true);
end $$;
reset role;

-- siswa 1 bergabung, mengerjakan
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c1b1', true);
set local role authenticated;
do $$
declare r jsonb; s jsonb; res jsonb;
begin
  if (public.join_class('ZZZZZZ', 'X', null, true))->>'error' <> 'invalid_code' then raise exception 'GAGAL: kode salah'; end if;
  r := public.join_class(lower(current_setting('kelas.code')), 'Siswa Satu', '01', true);
  if r->>'ok' <> 'true' then raise exception 'GAGAL: join %', r; end if;
  if (select count(*) from public.assignment_items) <> 0 then raise exception 'GAGAL: siswa membaca kunci jawaban'; end if;
  s := public.start_attempt(current_setting('kelas.assignment_id')::uuid);
  res := public.submit_attempt((s->>'submission_id')::uuid,
    '[{"position":0,"dir":"id_jp","answer":"タベモノ"},{"position":1,"dir":"jp_id","answer":"Air"}]', 1);
  if (res->>'score')::numeric <> 100 then raise exception 'GAGAL: nilai %', res; end if;
  begin update public.submissions set score = 0; raise exception 'GAGAL: siswa bisa update'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- siswa 2 (belum bergabung) tidak melihat apa pun
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c1b2', true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.classes) + (select count(*) from public.submissions) + (select count(*) from public.class_members) <> 0 then
    raise exception 'GAGAL: orang luar melihat data kelas';
  end if;
  begin perform public.teacher_assignment_report(current_setting('kelas.assignment_id')::uuid); raise exception 'GAGAL: orang luar membaca laporan';
  exception when others then if sqlerrm like 'GAGAL%' then raise; end if; end;
end $$;
reset role;

-- guru membaca laporan
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c1a1', true);
set local role authenticated;
do $$ declare rep jsonb; begin
  rep := public.teacher_assignment_report(current_setting('kelas.assignment_id')::uuid);
  if (rep->'items'->0->>'correct_rate')::numeric <> 1 then raise exception 'GAGAL: laporan %', rep; end if;
  if jsonb_array_length((public.teacher_class_overview(current_setting('kelas.class_id')::uuid))->'cells') <> 1 then raise exception 'GAGAL: ringkasan'; end if;
end $$;
reset role;

-- bersihkan data uji
delete from auth.users where id in ('00000000-0000-4000-8000-00000000c1a1', '00000000-0000-4000-8000-00000000c1b1', '00000000-0000-4000-8000-00000000c1b2');
do $$ begin
  if exists (select 1 from public.classes where name = 'Smoke') or exists (select 1 from public.class_join_failures) then
    raise exception 'GAGAL: data uji tersisa';
  end if;
end $$;
