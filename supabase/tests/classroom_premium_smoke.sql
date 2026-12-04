-- Uji asap gerbang Premium Ruang Kelas (20261205_classroom_premium.sql), dijalankan dalam transaksi yang sama
-- dengan migrasinya (gagal = batal). Saklar monetisasi dinyalakan sementara lalu dikembalikan; data uji dibersihkan.
select set_config('kelas.flag_before', coalesce((select enabled from public.app_flags where key = 'monetization_public'), false)::text, true);
insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-00000000c5a1', 'authenticated', 'authenticated', 'kelas-smoke5-guru@invalid.local'),
  ('00000000-0000-4000-8000-00000000c5b1', 'authenticated', 'authenticated', 'kelas-smoke5-s1@invalid.local');
insert into public.user_subscriptions (user_id, tier_code, expires_at) values ('00000000-0000-4000-8000-00000000c5a1', 'lifetime', null);

-- Saklar MATI: semua orang login boleh. Guru Premium membuat kelas, siswa Basic bergabung.
update public.app_flags set enabled = false where key = 'monetization_public';
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c5a1', true);
set local role authenticated;
do $$ declare r jsonb; begin
  r := public.create_class('Smoke premium', 'N5', 'Guru');
  perform set_config('kelas.class_id', r->>'id', true);
  perform set_config('kelas.code', r->>'join_code', true);
end $$;
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c5b1', true);
set local role authenticated;
do $$ begin perform public.join_class(current_setting('kelas.code'), 'Siswa', '01', true); end $$;
reset role;

-- Saklar NYALA: siswa Basic ditolak di semua RPC kelas, tetapi tetap bisa keluar kelas.
update public.app_flags set enabled = true where key = 'monetization_public';
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c5b1', true);
set local role authenticated;
do $$ begin
  begin perform public.list_my_classes(); raise exception 'GAGAL: Basic bisa membuka kelas';
  exception when others then if sqlerrm <> 'premium_required' then raise; end if; end;
  begin perform public.create_class('X', 'N5', 'X'); raise exception 'GAGAL: Basic bisa membuat kelas';
  exception when others then if sqlerrm <> 'premium_required' then raise; end if; end;
  begin perform public.list_class_assignments(current_setting('kelas.class_id')::uuid); raise exception 'GAGAL: Basic bisa melihat tugas';
  exception when others then if sqlerrm <> 'premium_required' then raise; end if; end;
  perform public.leave_class(current_setting('kelas.class_id')::uuid);
end $$;
reset role;
do $$ begin
  if exists (select 1 from public.class_members where user_id = '00000000-0000-4000-8000-00000000c5b1') then
    raise exception 'GAGAL: siswa Basic tidak bisa keluar kelas'; end if;
end $$;
-- Guru Premium tetap lolos.
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c5a1', true);
set local role authenticated;
do $$ begin
  if jsonb_array_length(public.list_my_classes()->'teaching') <> 1 then raise exception 'GAGAL: guru Premium ditolak'; end if;
end $$;
reset role;

update public.app_flags set enabled = current_setting('kelas.flag_before')::boolean where key = 'monetization_public';
delete from auth.users where id in ('00000000-0000-4000-8000-00000000c5a1', '00000000-0000-4000-8000-00000000c5b1');
do $$ begin
  if exists (select 1 from public.classes where name = 'Smoke premium') then raise exception 'GAGAL: data uji tersisa'; end if;
end $$;
select set_config('request.jwt.claim.sub', '', true);
