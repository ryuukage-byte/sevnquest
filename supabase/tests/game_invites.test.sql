-- Uji ajakan game & matchmaking (20261228_game_invites.sql). Jalankan lewat run_local.sh; semua di-rollback.
\set ON_ERROR_STOP 1
begin;
\i supabase/migrations/20261228_game_invites.sql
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


create temp table _v (k text primary key, v jsonb);
grant all on _v to authenticated;

-- 1. ajakan (a, b = Premium; c = gratis)
select pg_temp.as_user('0a');
insert into _v values ('g', scrabble_create_game('Ana'));
select chat_invite((select (v->>'id')::uuid from _v where k = 'g'), 'Ana');
select pg_temp.check(chat_fetch()#>>'{messages,0,invite,status}' = 'waiting' and chat_fetch()#>>'{messages,0,invite,game_id}' = (select v->>'id' from _v where k = 'g'), 'pembuat melihat kartunya');
select pg_temp.expect_err(format('select chat_invite(%L)', (select v->>'id' from _v where k = 'g')), 'chat:invite_recent');
select pg_temp.as_user('0b');
select pg_temp.expect_err(format('select chat_invite(%L)', (select v->>'id' from _v where k = 'g')), 'chat:invite_closed');
select pg_temp.check(chat_fetch()#>>'{messages,0,invite,code}' = (select v->>'join_code' from _v where k = 'g') and chat_fetch()#>'{messages,0,invite,game_id}' = 'null'::jsonb, 'anggota lain mendapat kode');
select scrabble_join_game(chat_fetch()#>>'{messages,0,invite,code}', 'Budi');
select pg_temp.check(chat_fetch()#>>'{messages,0,invite,status}' = 'active' and chat_fetch()#>'{messages,0,invite,code}' = 'null'::jsonb
  and chat_fetch()#>>'{messages,0,invite,opponent}' = 'Budi', 'kartu berubah setelah ada yang gabung');
select pg_temp.as_user('0a');
select pg_temp.expect_err(format('select chat_invite(%L)', (select v->>'id' from _v where k = 'g')), 'chat:invite_closed');
select chat_send('biasa');
select pg_temp.check(chat_fetch()#>'{messages,1,invite}' = 'null'::jsonb, 'pesan biasa tanpa ajakan');
insert into _v values ('g2', scrabble_create_game('Ana'));
select chat_invite((select (v->>'id')::uuid from _v where k = 'g2'), 'Ana');
reset role;
update chat_messages set created_at = greatest(created_at - interval '3 minutes', chat_day_start()) where invite_game = (select (v->>'id')::uuid from _v where k = 'g2');
set local role authenticated;
select chat_invite((select (v->>'id')::uuid from _v where k = 'g2'), 'Ana');
select pg_temp.check((select count(*) from jsonb_array_elements(chat_fetch()->'messages') m where m#>>'{invite,status}' = 'waiting') = 1, 'ajak ulang: kartu lama diganti');
select scrabble_resign((select (v->>'id')::uuid from _v where k = 'g2'));
select pg_temp.check(chat_fetch()#>>'{messages,2,invite,status}' = 'gone', 'permainan dibatalkan');
select pg_temp.as_user('0c');
insert into _v values ('g3', scrabble_create_game('Citra'));
select pg_temp.expect_err(format('select chat_invite(%L)', (select v->>'id' from _v where k = 'g3')), 'premium_required');

-- 2. matchmaking (akun gratis juga boleh)
select pg_temp.check((scrabble_find_match('Citra', true)->>'searching')::boolean, 'c menunggu');
select pg_temp.check((scrabble_find_match('Citra')->>'searching')::boolean, 'tidak dipasangkan dengan diri sendiri');
select pg_temp.as_user('0a');
insert into _v values ('m', scrabble_find_match('Ana', true));
select pg_temp.check((select v->>'status' = 'active' and v->>'p1_name' = 'Citra' and (v->>'seat')::int = 2 and char_length(v->>'my_rack') = 7 and (v->>'bag_count')::int = 93 from _v where k = 'm'), 'a langsung dapat lawan');
select pg_temp.as_user('0b');
select pg_temp.check((scrabble_find_match('Budi', true)->>'searching')::boolean, 'c sudah terpasang, b menunggu');
select pg_temp.check(not (scrabble_cancel_match()->>'searching')::boolean, 'b batal');
select pg_temp.as_user('0c');
select pg_temp.check(scrabble_find_match('Citra')->>'id' = (select v->>'id' from _v where k = 'm'), 'c menerima permainan yang sama');
select pg_temp.check((scrabble_find_match('Citra', true)->>'searching')::boolean, 'c mencari lagi');
select pg_temp.as_user('0a');
insert into _v values ('m2', scrabble_find_match('Ana', true));
select pg_temp.as_user('0c');
select pg_temp.check(scrabble_cancel_match()->>'id' = (select v->>'id' from _v where k = 'm2'), 'batal setelah terpasang: permainan dikembalikan');

-- 3. yang sudah pergi & yang disembunyikan tidak dipasangkan
select scrabble_find_match('Citra', true);
reset role;
update scrabble_queue set seen_at = now() - interval '30 seconds';
set local role authenticated;
select pg_temp.as_user('0b');
select pg_temp.check((scrabble_find_match('Budi', true)->>'searching')::boolean, 'lawan yang pergi dilewati');
reset role;
insert into chat_blocks values ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a');
set local role authenticated;
select pg_temp.as_user('0a');
select pg_temp.check((scrabble_find_match('Ana', true)->>'searching')::boolean, 'yang menyembunyikan dilewati');
select pg_temp.expect_err($$select * from scrabble_queue$$, 'permission denied for table scrabble_queue');
select pg_temp.as_user('');
select pg_temp.expect_err($$select scrabble_find_match('x')$$, 'scrabble:not_authenticated');
rollback;
