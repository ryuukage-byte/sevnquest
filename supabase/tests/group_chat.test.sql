-- Uji Grup Chat (20261227_group_chat.sql). Jalankan lewat run_local.sh; semua di-rollback.
\set ON_ERROR_STOP 1
begin;
\i supabase/migrations/20261227_group_chat.sql
insert into auth.users (id) values
 ('00000000-0000-0000-0000-00000000000a'),('00000000-0000-0000-0000-00000000000b'),
 ('00000000-0000-0000-0000-00000000000c'),('00000000-0000-0000-0000-0000000000ad');
insert into admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');
insert into user_subscriptions (user_id, tier_code, starts_at, expires_at) values
 ('00000000-0000-0000-0000-00000000000a', 'full', now(), now() + interval '30 days'),
 ('00000000-0000-0000-0000-00000000000b', 'full', now(), now() + interval '30 days');
update app_flags set enabled = true where key = 'monetization_public';

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when u = '' then '' else '00000000-0000-0000-0000-0000000000' || u end, true) $$;
create function pg_temp.check(c boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'CHECK FAILED: %', msg; end if; raise notice 'ok: %', msg; end $$;
create function pg_temp.expect_err(q text, code text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm <> code then raise; end if; raise notice 'ok: % -> %', q, code; return;
  end;
  raise exception 'CHECK FAILED: expected % from %', code, q;
end $$;
set local role authenticated;

-- 1. gerbang
select pg_temp.as_user('');
select pg_temp.expect_err($$select chat_fetch()$$, 'chat:not_authenticated');
select pg_temp.as_user('0c');
select pg_temp.expect_err($$select chat_fetch()$$, 'premium_required');
select pg_temp.expect_err($$select chat_send('hai')$$, 'premium_required');
select pg_temp.check(not (chat_status()->>'allowed')::boolean, 'basic: status tidak melempar, allowed=false');
select pg_temp.expect_err($$select * from chat_messages$$, 'permission denied for table chat_messages');
select pg_temp.expect_err($$select chat_allowed(auth.uid())$$, 'permission denied for function chat_allowed');

-- 2. kirim & baca
select pg_temp.as_user('0b');
select chat_fetch();
select pg_temp.as_user('0a');
select pg_temp.expect_err($$select chat_send(E'  \n ')$$, 'chat:empty');
select pg_temp.expect_err($$select chat_send(repeat('x', 501))$$, 'chat:too_long');
select chat_send(E'  halo\n\n\n\nsemua ', '  Ana  ');
select pg_temp.check(chat_fetch()#>>'{messages,0,body}' = E'halo\n\nsemua', 'isi dirapikan');
select pg_temp.check((chat_fetch()#>>'{messages,0,mine}')::boolean and chat_fetch()#>>'{messages,0,name}' = 'Ana', 'milik sendiri');
select pg_temp.as_user('0b');
select pg_temp.check((chat_status()->>'unread')::int = 1, 'belum dibaca = 1');
select pg_temp.check(chat_fetch()#>'{messages,0,author_id}' = 'null'::jsonb, 'user_id penulis tidak bocor');
select pg_temp.check((chat_status()->>'unread')::int = 0, 'terbaca setelah fetch');
select pg_temp.expect_err(format('select chat_delete(%s)', chat_fetch()#>>'{messages,0,id}'), 'chat:not_found');
select chat_send('balas', 'Budi', (chat_fetch()#>>'{messages,0,id}')::bigint);
select pg_temp.check(chat_fetch()#>>'{messages,1,reply,name}' = 'Ana', 'kutipan balasan');
select pg_temp.expect_err($$select chat_admin_overview()$$, 'chat:forbidden');
select pg_temp.expect_err($$select chat_admin_mute(auth.uid(), 'x', 1)$$, 'chat:forbidden');

-- 3. lapor, sembunyikan
select chat_report((chat_fetch()#>>'{messages,0,id}')::bigint);
select chat_block((chat_fetch()#>>'{messages,0,id}')::bigint);
select pg_temp.check(jsonb_array_length(chat_fetch()->'messages') = 1 and chat_fetch()#>'{messages,0,reply}' = 'null'::jsonb, 'penulis tersembunyi, kutipannya juga');
select chat_unblock_all();
select pg_temp.check(jsonb_array_length(chat_fetch()->'messages') = 2, 'tampil lagi');

-- 4. admin (tanpa langganan tetap lolos)
select pg_temp.as_user('ad');
select pg_temp.check((chat_status()->>'reports')::int = 1, 'admin melihat 1 laporan');
select pg_temp.check(chat_fetch()#>>'{messages,0,author_id}' like '%0a', 'admin menerima author_id');
select chat_delete((chat_fetch()#>>'{messages,0,id}')::bigint);
select pg_temp.check(chat_admin_overview()#>>'{reports,0,body}' like 'halo%' and not (chat_admin_overview()#>>'{reports,0,message_exists}')::boolean, 'isi laporan bertahan');
select chat_admin_mute((chat_admin_overview()#>>'{reports,0,author_id}')::uuid, 'Ana', 24);
select chat_admin_resolve((chat_admin_overview()#>>'{reports,0,message_id}')::bigint);
select pg_temp.check((chat_status()->>'reports')::int = 0, 'laporan selesai');
select pg_temp.expect_err($$select chat_admin_mute(auth.uid(), 'x', 1)$$, 'chat:is_admin');
select pg_temp.as_user('0a');
select pg_temp.expect_err($$select chat_send('hai')$$, 'chat:muted');
select pg_temp.check(chat_fetch()->>'muted_until' is not null, 'info bisuan terkirim');
select pg_temp.as_user('ad');
select chat_admin_mute((chat_admin_overview()#>>'{mutes,0,user_id}')::uuid, null, 0);

-- 5. batas kecepatan & halaman
select pg_temp.as_user('0a');
select chat_send('p' || i) from generate_series(1, 5) i;
select pg_temp.expect_err($$select chat_send('p6')$$, 'chat:too_fast');
reset role;
insert into chat_messages (user_id, name, body)
  select '00000000-0000-0000-0000-00000000000b', 'Budi', 'm' || i from generate_series(1, 60) i;
set local role authenticated;
select pg_temp.check(jsonb_array_length(chat_fetch()->'messages') = 50 and (chat_fetch()->>'has_more')::boolean, 'halaman 50 + has_more');
select pg_temp.check(chat_fetch()#>>'{messages,49,body}' = 'm60', 'urut lama ke baru');
select pg_temp.check(jsonb_array_length(chat_fetch((chat_fetch()#>>'{messages,0,id}')::bigint)->'messages') = 16
  and not (chat_fetch((chat_fetch()#>>'{messages,0,id}')::bigint)->>'has_more')::boolean, 'halaman lama');

-- 5b. reset harian 00.00 WIB
reset role;
select pg_temp.check(to_char(chat_day_start() at time zone 'Asia/Jakarta', 'HH24:MI:SS') = '00:00:00' and chat_day_start() <= now()
  and chat_day_start() > now() - interval '1 day', 'awal hari = 00.00 WIB');
create temp table _r as select rev from chat_pulse;
select chat_purge();
select pg_temp.check((select rev from chat_pulse) = (select rev from _r), 'tanpa pesan lama: tidak ada denyut');
select pg_temp.check((select count(*) from chat_messages) = 66, 'pesan hari ini tidak terhapus');
update chat_messages set created_at = chat_day_start() - interval '1 second' where body <> 'm60';
set local role authenticated;
select pg_temp.as_user('0b');
select pg_temp.check(jsonb_array_length(chat_fetch()->'messages') = 1 and chat_fetch()#>>'{messages,0,body}' = 'm60', 'pesan kemarin hilang');
reset role;
select pg_temp.check((select count(*) from chat_messages) = 1, 'benar-benar terhapus dari tabel');
set local role authenticated;

-- 6. denyut realtime tanpa isi; akses habis menutup chat
select pg_temp.as_user('0a');
select pg_temp.check((select rev from chat_pulse) > 0, 'denyut naik');
select pg_temp.expect_err($$update chat_pulse set rev = 0$$, 'permission denied for table chat_pulse');
reset role;
update user_subscriptions set expires_at = now() - interval '10 days' where user_id = '00000000-0000-0000-0000-00000000000a';
set local role authenticated;
select pg_temp.expect_err($$select chat_fetch()$$, 'premium_required');
reset role;
update app_flags set enabled = false where key = 'monetization_public';
set local role authenticated;
select pg_temp.as_user('0c');
select pg_temp.check((chat_status()->>'allowed')::boolean, 'saklar mati: semua yang login boleh');
rollback;
