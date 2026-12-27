-- Uji Cerdas Cermat Kotoba (20261229_kotoba_quiz.sql). Jalankan lewat run_local.sh; semua di-rollback.
\set ON_ERROR_STOP 1
begin;
\i supabase/migrations/20261229_kotoba_quiz.sql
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
create function pg_temp.qs(n int) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('id', 'kotoba_' || i, 'answers', jsonb_build_array('こたえ' || i, '答' || i))) from generate_series(1, n) i $$;
create function pg_temp.room() returns uuid language sql as $$ select (v->>'id')::uuid from _v where k = 'r' $$;
create function pg_temp.me(s jsonb) returns jsonb language sql as $$ select p from jsonb_array_elements(s->'players') p where (p->>'me')::boolean $$;
reset role;
-- geser jam permainan ke belakang
create function pg_temp.skip(s int) returns void language sql security definer as $$
  update quiz_rooms set q_start = q_start - make_interval(secs => s), q_end = q_end - make_interval(secs => s) where id = (select (v->>'id')::uuid from _v where k = 'r') $$;
set local role authenticated;

-- 1. ruang
select pg_temp.as_user('0a');
select pg_temp.expect_err($$select quiz_create('Ana', 'N5', true, '[]')$$, 'quiz:bad_questions');
select pg_temp.expect_err($$select quiz_create('Ana', 'N5', true, '[{"id":"<b>","answers":["a"]},{"id":"a","answers":["a"]},{"id":"b","answers":["a"]},{"id":"c","answers":["a"]},{"id":"d","answers":["a"]}]')$$, 'quiz:bad_questions');
insert into _v values ('r', quiz_create('Ana', 'N5', true, pg_temp.qs(5)));
select pg_temp.expect_err(format('select quiz_start(%L)', pg_temp.room()), 'quiz:need_players');
select pg_temp.as_user('0c');
select pg_temp.expect_err(format('select quiz_state(%L)', pg_temp.room()), 'quiz:not_found');
select pg_temp.check((select count(*) from quiz_rooms) = 0, 'bukan anggota: baris ruang tak terbaca');
select pg_temp.check(quiz_lobby()#>>'{rooms,0,host}' = 'Ana' and quiz_lobby()->>'mine' is null, 'ruang terbuka tampil di lobi');
select quiz_join(quiz_lobby()#>>'{rooms,0,code}', 'Citra');
select pg_temp.check(jsonb_array_length(quiz_lobby()->'rooms') = 0 and quiz_lobby()->>'mine' = pg_temp.room()::text, 'sudah di dalam');
select pg_temp.expect_err(format('select quiz_start(%L)', pg_temp.room()), 'quiz:host_only');
select pg_temp.check((select count(*) from quiz_rooms) = 1, 'anggota membaca baris ruang (Realtime)');
select pg_temp.expect_err('select * from quiz_questions', 'permission denied for table quiz_questions');

-- 2. adu cepat
select pg_temp.as_user('0a');
select pg_temp.check(quiz_start(pg_temp.room())->>'item' = 'kotoba_1', 'mulai: soal 1 dikirim sebelum waktunya');
select pg_temp.check(not (quiz_answer(pg_temp.room(), 1, 'こたえ1')->>'correct')::boolean, 'menjawab sebelum mulai ditolak');
select pg_temp.as_user('0b');
select pg_temp.expect_err(format('select quiz_join(%L, %L)', (select v->>'code' from _v where k = 'r'), 'Budi'), 'quiz:already_started');
select pg_temp.skip(6);
select pg_temp.as_user('0c');
select pg_temp.check(not (quiz_answer(pg_temp.room(), 1, 'salah')->>'correct')::boolean, 'salah');
insert into _v values ('c1', quiz_answer(pg_temp.room(), 1, ' 答1 '));
select pg_temp.check((select (v->>'correct')::boolean and (pg_temp.me(v->'state')->>'score')::int = 5 and (v#>>'{state,q_no}')::int = 1 from _v where k = 'c1'), 'tercepat 5 poin, soal tetap terbuka');
select pg_temp.check((pg_temp.me(quiz_answer(pg_temp.room(), 1, 'こたえ1')->'state')->>'score')::int = 5, 'tidak bisa dobel');
select pg_temp.as_user('0a');
insert into _v values ('a1', quiz_answer(pg_temp.room(), 1, 'こたえ1')->'state');
select pg_temp.check((select (pg_temp.me(v)->>'score')::int = 3 and (v->>'q_no')::int = 2 and v->>'prev_item' = 'kotoba_1'
  and (pg_temp.me(v)->>'prev_points')::int = 3 and (v->>'starts_in')::int = 5000 from _v where k = 'a1'), 'kedua 3 poin; semua benar -> soal berikut');
select pg_temp.check(not (quiz_answer(pg_temp.room(), 1, 'こたえ1')->>'correct')::boolean, 'soal lama ditutup');
select pg_temp.skip(26);
select pg_temp.check((quiz_state(pg_temp.room())->>'q_no')::int = 3, 'waktu habis -> maju');
select pg_temp.skip(26); select quiz_state(pg_temp.room());
select pg_temp.skip(26); select quiz_state(pg_temp.room());
select pg_temp.skip(26);
select pg_temp.check(quiz_state(pg_temp.room())->>'status' = 'finished' and quiz_state(pg_temp.room())->>'prev_item' = 'kotoba_5', 'selesai setelah soal terakhir');

-- 3. main lagi, keluar
select pg_temp.as_user('0c');
insert into _v values ('re', quiz_rematch(pg_temp.room(), pg_temp.qs(6)));
select pg_temp.check((select v->>'status' = 'waiting' and (v->>'total')::int = 6 and (pg_temp.me(v)->>'host')::boolean and (pg_temp.me(v)->>'score')::int = 0 from _v where k = 're'), 'main lagi');
select quiz_start(pg_temp.room());
select quiz_leave(pg_temp.room());
select pg_temp.as_user('0a');
select pg_temp.check(quiz_state(pg_temp.room())->>'status' = 'finished' and (pg_temp.me(quiz_state(pg_temp.room()))->>'host')::boolean, 'tinggal satu pemain -> selesai');
select quiz_rematch(pg_temp.room(), pg_temp.qs(5));

-- 4. ajakan chat
select chat_invite_quiz(pg_temp.room(), 'Ana');
select pg_temp.expect_err(format('select chat_invite_quiz(%L)', pg_temp.room()), 'chat:invite_recent');
select pg_temp.as_user('0b');
select pg_temp.expect_err(format('select chat_invite_quiz(%L)', pg_temp.room()), 'chat:invite_closed');
select pg_temp.check(chat_fetch()#>>'{messages,0,invite,kind}' = 'quiz' and (chat_fetch()#>>'{messages,0,invite,players}')::int = 1
  and chat_fetch()#>'{messages,0,invite,game_id}' = 'null'::jsonb, 'kartu ajakan');
select quiz_join(chat_fetch()#>>'{messages,0,invite,code}', 'Budi');
select pg_temp.check(chat_fetch()#>>'{messages,0,invite,game_id}' = pg_temp.room()::text, 'kartu setelah bergabung');
insert into _v values ('sg', scrabble_create_game('Budi'));
select chat_invite((select (v->>'id')::uuid from _v where k = 'sg'), 'Budi');
select pg_temp.check(chat_fetch()#>>'{messages,1,invite,kind}' = 'scrabble' and chat_fetch()#>>'{messages,1,invite,status}' = 'waiting', 'ajakan scrabble tetap jalan');
select quiz_create('Budi', 'N4', false, pg_temp.qs(5));
select pg_temp.as_user('0a');
select pg_temp.check(jsonb_array_length(quiz_state(pg_temp.room())->'players') = 1, 'membuat ruang baru = keluar dari yang lama');
select pg_temp.check(jsonb_array_length(quiz_lobby()->'rooms') = 0, 'ruang tertutup tidak tampil');
select quiz_leave(pg_temp.room());
select pg_temp.check(chat_fetch()#>>'{messages,0,invite,status}' = 'gone', 'ruang kosong dihapus');
select pg_temp.expect_err('select quiz_view(gen_random_uuid(), gen_random_uuid())', 'permission denied for function quiz_view');
select pg_temp.as_user('');
select pg_temp.expect_err('select quiz_lobby()', 'quiz:not_authenticated');
rollback;
