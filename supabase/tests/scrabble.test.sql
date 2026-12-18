-- Uji Scrabble Kana (20261208_scrabble.sql + 20261208b_scrabble_words.sql).
-- Dijalankan dari akar repo (bash supabase/tests/run_local.sh) karena membaca berkas golden relatif.
-- Semua dalam satu transaksi yang di-rollback.
begin;
\set cases `cat supabase/tests/scrabble_golden_cases.json`
create temp table _g as select :'cases'::jsonb as j;

-- 1. Data ubin dan kotak bonus sama dengan mesin TS
do $$
declare
  g jsonb := (select j from _g);
  k text; v jsonb; n int := 0;
begin
  if public.scrabble_tile_counts() <> g#>'{tiles,counts}' then raise exception 'jumlah ubin berbeda'; end if;
  for k, v in select * from jsonb_each(g#>'{tiles,points}') loop
    if public.scrabble_tile_points(k) <> v::text::int then raise exception 'nilai % berbeda', k; end if;
  end loop;
  for k, v in select * from jsonb_each(g->'premium') loop
    if (select count(*) from generate_series(0, 224) i where public.scrabble_premium(i) = k) <> jsonb_array_length(v) then
      raise exception 'jumlah bonus % berbeda', k;
    end if;
    if exists (select 1 from jsonb_array_elements_text(v) e where public.scrabble_premium(e::int) <> k) then
      raise exception 'letak bonus % berbeda', k;
    end if;
  end loop;
  if length(public.scrabble_new_bag()) <> 107 then raise exception 'kantong harus 107 ubin'; end if;
  raise notice 'ok: ubin & bonus';
end $$;

-- 2. Kamus terisi
do $$
begin
  if (select count(*) from public.scrabble_words) < 10000 then raise exception 'kamus kosong'; end if;
  if not exists (select 1 from public.scrabble_words where word = 'さくら') then raise exception 'さくら hilang'; end if;
  raise notice 'ok: kamus';
end $$;

-- 3. Kasus golden: scrabble_eval_move = evaluateMove
do $$
declare
  c jsonb; r jsonb; n int := 0; w jsonb; hit int;
begin
  for c in select value from jsonb_array_elements((select j->'cases' from _g)) loop
    r := public.scrabble_eval_move(c->>'board', c->'pl', (c->>'first')::boolean);
    if (r->>'ok')::boolean is distinct from (c#>>'{expect,ok}')::boolean then raise exception 'ok berbeda: % -> %', c, r; end if;
    if coalesce(r->>'error', '') <> coalesce(c#>>'{expect,error}', '') then raise exception 'error berbeda: % -> %', c, r; end if;
    if (r->>'score')::int <> (c#>>'{expect,score}')::int then raise exception 'skor berbeda: % -> %', c, r; end if;
    if (r->>'bingo')::boolean <> (c#>>'{expect,bingo}')::boolean then raise exception 'bingo berbeda: %', c; end if;
    if jsonb_array_length(r->'words') <> jsonb_array_length(c#>'{expect,words}') then raise exception 'jumlah kata berbeda: % -> %', c, r; end if;
    for w in select value from jsonb_array_elements(c#>'{expect,words}') loop
      if not (r->'words' @> jsonb_build_array(jsonb_build_object('text', w->>'text', 'score', w->'score'))) then
        raise exception 'kata berbeda: % -> %', c, r;
      end if;
    end loop;
    n := n + 1;
  end loop;
  if n < 500 then raise exception 'kasus golden terlalu sedikit'; end if;
  raise notice 'ok: % kasus golden', n;
end $$;

-- 4. Alur permainan
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a@x'),
  ('00000000-0000-0000-0000-0000000000b2', 'b@x'),
  ('00000000-0000-0000-0000-0000000000c3', 'c@x');

create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, true) $$;
create temp table _ids (k text primary key, val text);
grant all on _ids to authenticated, anon;

do $$
declare
  v jsonb; gid uuid; code text; msg text;
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
  set local role authenticated;
  v := public.scrabble_create_game('Ana');
  gid := (v->>'id')::uuid;
  code := v->>'join_code';
  insert into _ids values ('gid', gid::text), ('code', code);
  if v->>'status' <> 'waiting' then raise exception 'harus menunggu'; end if;
  if length(v->>'my_rack') <> 7 then raise exception 'rak harus 7'; end if;
  if (v->>'bag_count')::int <> 93 then raise exception 'kantong harus 93, dapat %', v->>'bag_count'; end if;
  if v ? 'bag' or v ? 'rack1' or v ? 'rack2' then raise exception 'rahasia bocor'; end if;
  raise notice 'ok: buat permainan';
end $$;

-- giliran sebelum lawan bergabung ditolak
do $$
declare gid uuid := (select val::uuid from _ids where k = 'gid'); msg text;
begin
  begin
    perform public.scrabble_pass(gid);
    raise exception 'seharusnya ditolak';
  exception when others then
    if sqlerrm not like 'scrabble:not_active' then raise; end if;
  end;
  raise notice 'ok: belum aktif';
end $$;

do $$
declare gid uuid := (select val::uuid from _ids where k = 'gid'); v jsonb; code text := (select val from _ids where k = 'code');
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
  v := public.scrabble_join_game(lower(code), 'Budi');
  if v->>'status' <> 'active' then raise exception 'harus aktif'; end if;
  if (v->>'seat')::int <> 2 then raise exception 'seat harus 2'; end if;
  -- pemain ketiga ditolak
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000c3');
  begin
    perform public.scrabble_join_game(code, 'Cici');
    raise exception 'seharusnya penuh';
  exception when others then
    if sqlerrm <> 'scrabble:game_full' then raise; end if;
  end;
  begin
    perform public.scrabble_get_game(gid);
    raise exception 'orang luar tidak boleh melihat';
  exception when others then
    if sqlerrm <> 'scrabble:not_found' then raise; end if;
  end;
  if (select count(*) from public.scrabble_games) <> 0 then raise exception 'RLS: orang luar melihat permainan'; end if;
  begin
    perform 1 from public.scrabble_secrets;
    raise exception 'rahasia terbaca';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok: gabung & RLS';
end $$;

-- Tetapkan rak dan giliran secara deterministik (sebagai superuser), lalu bermain.
reset role;
update public.scrabble_secrets set rack1 = 'さくらあいう', rack2 = 'ぴぴくすえおか'
 where game_id = (select val::uuid from _ids where k = 'gid');
update public.scrabble_games set turn = 1 where id = (select val::uuid from _ids where k = 'gid');
-- rak harus 7 ubin; lengkapi
update public.scrabble_secrets set rack1 = 'さくらあいうえ'
 where game_id = (select val::uuid from _ids where k = 'gid');

do $$
declare gid uuid := (select val::uuid from _ids where k = 'gid'); v jsonb; bag0 int;
begin
  set local role authenticated;
  -- bukan giliran B
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
  begin
    perform public.scrabble_pass(gid);
    raise exception 'seharusnya bukan giliran B';
  exception when others then
    if sqlerrm <> 'scrabble:not_your_turn' then raise; end if;
  end;

  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
  bag0 := (select bag_count from public.scrabble_games where id = gid);
  -- ubin yang tidak ada di rak ditolak
  begin
    perform public.scrabble_play(gid, '[{"r":7,"c":6,"ch":"ぴ"},{"r":7,"c":7,"ch":"ぴ"}]'::jsonb);
    raise exception 'seharusnya ditolak';
  exception when others then
    if sqlerrm <> 'scrabble:unknown_word' and sqlerrm <> 'scrabble:tiles_not_in_rack' then raise; end if;
  end;
  -- bukan kata
  begin
    perform public.scrabble_play(gid, '[{"r":7,"c":6,"ch":"え"},{"r":7,"c":7,"ch":"あ"}]'::jsonb);
    raise exception 'seharusnya bukan kata';
  exception when others then
    if sqlerrm <> 'scrabble:unknown_word' then raise; end if;
  end;
  -- さくら sah: 8 poin
  v := public.scrabble_play(gid, '[{"r":7,"c":5,"ch":"さ"},{"r":7,"c":6,"ch":"く"},{"r":7,"c":7,"ch":"ら"}]'::jsonb);
  if (v->>'score1')::int <> 8 then raise exception 'skor A harus 8, dapat %', v->>'score1'; end if;
  if (v->>'turn')::int <> 2 then raise exception 'giliran harus pindah'; end if;
  if length(v->>'my_rack') <> 7 then raise exception 'rak harus terisi lagi'; end if;
  if (v->>'bag_count')::int <> bag0 - 3 then raise exception 'kantong harus berkurang 3'; end if;
  if v->>'board' not like '%' || 'さくら' || '%' then raise exception 'papan harus berisi さくら'; end if;
  raise notice 'ok: langkah pertama';

  -- B tidak melihat rak A, tetapi melihat papan
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
  v := public.scrabble_get_game(gid);
  if (v->>'seat')::int <> 2 or v->>'board' not like '%さくら%' then raise exception 'B harus melihat papan'; end if;
  if (select count(*) from public.scrabble_moves where game_id = gid) <> 1 then raise exception 'riwayat harus 1'; end if;
  raise notice 'ok: pandangan lawan';
end $$;

-- Tukar ubin, lalu semua pass sampai selesai
do $$
declare gid uuid := (select val::uuid from _ids where k = 'gid'); v jsonb; r text;
begin
  set local role authenticated;
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
  r := (public.scrabble_get_game(gid))->>'my_rack';
  v := public.scrabble_exchange(gid, substr(r, 1, 2));
  if length(v->>'my_rack') <> 7 then raise exception 'rak harus tetap 7 setelah tukar'; end if;
  if (v->>'bag_count')::int <> (select bag_count from public.scrabble_games where id = gid) then raise exception 'bag_count'; end if;
  begin
    perform public.scrabble_exchange(gid, 'ぱ');
    raise exception 'seharusnya bukan giliran lagi';
  exception when others then
    if sqlerrm <> 'scrabble:not_your_turn' then raise; end if;
  end;
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
  perform public.scrabble_pass(gid);                       -- passes: B tukar(1), A pass(2)
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
  perform public.scrabble_pass(gid);                       -- 3
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
  v := public.scrabble_pass(gid);                          -- 4 => selesai
  if v->>'status' <> 'finished' or v->>'end_reason' <> 'passes' then raise exception 'harus selesai karena pass: %', v; end if;
  if v->>'winner' is null then raise exception 'pemenang harus terisi'; end if;
  begin
    perform public.scrabble_pass(gid);
    raise exception 'seharusnya sudah selesai';
  exception when others then
    if sqlerrm <> 'scrabble:not_active' then raise; end if;
  end;
  raise notice 'ok: tukar, pass, selesai';
end $$;

-- Menyerah dan batal undangan
do $$
declare v jsonb; gid uuid; code text;
begin
  set local role authenticated;
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
  v := public.scrabble_create_game('Ana');
  gid := (v->>'id')::uuid;
  v := public.scrabble_resign(gid);
  if (v->>'deleted')::boolean is not true then raise exception 'undangan harus terhapus'; end if;
  if exists (select 1 from public.scrabble_games where id = gid) then raise exception 'game harus hilang'; end if;

  v := public.scrabble_create_game('Ana');
  gid := (v->>'id')::uuid;
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
  perform public.scrabble_join_game(v->>'join_code', 'Budi');
  v := public.scrabble_resign(gid);
  if v->>'status' <> 'finished' or v->>'end_reason' <> 'resign' or (v->>'winner')::int <> 1 then
    raise exception 'B menyerah => A menang: %', v;
  end if;
  raise notice 'ok: menyerah';
end $$;

-- Pemain yang menghabiskan ubin menutup permainan dengan bonus sisa ubin lawan
reset role;
do $$
declare gid uuid; v jsonb; code text;
begin
  set local role authenticated;
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
  v := public.scrabble_create_game('Ana');
  gid := (v->>'id')::uuid;
  code := v->>'join_code';
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
  perform public.scrabble_join_game(code, 'Budi');
  reset role;
  -- kantong kosong, A tinggal 3 ubin = さくら, B memegang ぴぴ
  update public.scrabble_secrets set bag = '', rack1 = 'さくら', rack2 = 'ぴぴ' where game_id = gid;
  update public.scrabble_games set turn = 1, bag_count = 0, rack1_count = 3, rack2_count = 2 where id = gid;
  set local role authenticated;
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
  v := public.scrabble_play(gid, '[{"r":7,"c":5,"ch":"さ"},{"r":7,"c":6,"ch":"く"},{"r":7,"c":7,"ch":"ら"}]'::jsonb);
  if v->>'status' <> 'finished' or v->>'end_reason' <> 'out' then raise exception 'harus selesai: %', v; end if;
  -- 8 poin + sisa ぴぴ (4+4) = 16; B 0 - 8 = -8
  if (v->>'score1')::int <> 16 or (v->>'score2')::int <> -8 or (v->>'winner')::int <> 1 then
    raise exception 'skor akhir salah: %', v;
  end if;
  raise notice 'ok: habis ubin';
end $$;

rollback;
