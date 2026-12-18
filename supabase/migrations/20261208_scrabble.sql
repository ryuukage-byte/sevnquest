-- ============================================================================
-- scrabble: Scrabble Kana (かなスクラブル), dua pemain, giliran bergantian (async).
--
-- Model:
--   scrabble_words    = kamus resmi (diisi 20261208b_scrabble_words.sql). Tidak terbaca klien.
--   scrabble_games    = keadaan publik permainan: papan, skor, giliran, jumlah ubin. Hanya terbaca 2 pemain
--                       (RLS) dan masuk publikasi Realtime supaya giliran lawan muncul langsung.
--   scrabble_secrets  = kantong ubin dan rak kedua pemain. Tanpa policy: tidak pernah terbaca klien langsung;
--                       rak sendiri diambil lewat scrabble_get_game.
--   scrabble_moves    = riwayat langkah (publik bagi kedua pemain).
--
-- Keamanan:
-- - Semua penulisan lewat RPC security definer. Klien hanya mengirim posisi ubin; server memeriksa bahwa
--   ubin ada di rak pemain, menghitung kata dan skor sendiri, lalu menarik ubin baru dari kantong.
-- - Klien tidak bisa mengirim skor, kata, atau rak.
-- - Logika kata/skor (scrabble_eval_move) adalah cermin src/engine/scrabble/rules.ts; kesamaannya dijaga
--   oleh supabase/tests/scrabble_golden_cases.json.
--
-- Batas: 10 permainan berjalan/menunggu per pemain.
-- File ini idempoten; aman dijalankan ulang.
-- STATUS: DITERAPKAN 2026-12-18 ke proyek iokhdhqnpslpwsxspvaj atas persetujuan pemilik (migrasi 'scrabble').
-- Kamus (20261208b) diterapkan terpisah sebagai 'scrabble_words_1'..'scrabble_words_5'; isinya sudah diverifikasi
-- sama persis dengan src/data/db/scrabble_words.json (15.301 kata, checksum per huruf awal).
-- ============================================================================

-- --------------------------------------------------------------------------- Tabel

create table if not exists public.scrabble_words (
  word text primary key check (char_length(word) between 2 and 15)
);
alter table public.scrabble_words enable row level security; -- tanpa policy

create table if not exists public.scrabble_games (
  id          uuid        primary key default gen_random_uuid(),
  join_code   text        not null unique check (join_code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  p1          uuid        not null references auth.users (id) on delete cascade,
  p2          uuid        references auth.users (id) on delete set null,
  p1_name     text        not null check (char_length(btrim(p1_name)) between 1 and 30),
  p2_name     text        check (p2_name is null or char_length(btrim(p2_name)) between 1 and 30),
  status      text        not null default 'waiting' check (status in ('waiting', 'active', 'finished')),
  board       text        not null check (char_length(board) = 225),
  score1      int         not null default 0,
  score2      int         not null default 0,
  turn        smallint    not null default 1 check (turn in (1, 2)),
  move_no     int         not null default 0,
  passes      smallint    not null default 0,
  bag_count   int         not null default 0,
  rack1_count smallint    not null default 7,
  rack2_count smallint    not null default 7,
  last_move   jsonb,
  winner      smallint    check (winner is null or winner in (0, 1, 2)),  -- 0 = seri
  end_reason  text        check (end_reason is null or end_reason in ('out', 'passes', 'resign')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists scrabble_games_p1_idx on public.scrabble_games (p1);
create index if not exists scrabble_games_p2_idx on public.scrabble_games (p2);

create table if not exists public.scrabble_secrets (
  game_id uuid primary key references public.scrabble_games (id) on delete cascade,
  bag     text not null,
  rack1   text not null,
  rack2   text not null
);
alter table public.scrabble_secrets enable row level security; -- tanpa policy

create table if not exists public.scrabble_moves (
  game_id    uuid        not null references public.scrabble_games (id) on delete cascade,
  move_no    int         not null,
  player     smallint    not null check (player in (1, 2)),
  kind       text        not null check (kind in ('play', 'pass', 'exchange', 'resign')),
  placements jsonb,
  words      jsonb,
  score      int         not null default 0,
  created_at timestamptz not null default now(),
  primary key (game_id, move_no)
);

-- --------------------------------------------------------------------------- RLS

alter table public.scrabble_games enable row level security;
alter table public.scrabble_moves enable row level security;

drop policy if exists scrabble_games_select on public.scrabble_games;
create policy scrabble_games_select on public.scrabble_games for select to authenticated
  using (auth.uid() = p1 or auth.uid() = p2);

drop policy if exists scrabble_moves_select on public.scrabble_moves;
create policy scrabble_moves_select on public.scrabble_moves for select to authenticated
  using (exists (select 1 from public.scrabble_games g
                  where g.id = scrabble_moves.game_id and (auth.uid() = g.p1 or auth.uid() = g.p2)));

revoke all on public.scrabble_words, public.scrabble_games, public.scrabble_secrets, public.scrabble_moves
  from public, anon, authenticated;
grant select on public.scrabble_games, public.scrabble_moves to authenticated;

-- Realtime: giliran lawan muncul tanpa muat ulang (hanya bila publikasi ada, mis. bukan di Postgres uji).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'scrabble_games') then
    alter publication supabase_realtime add table public.scrabble_games;
  end if;
end $$;

-- --------------------------------------------------------------------------- Data ubin (cermin tiles.ts)

create or replace function public.scrabble_tile_counts()
returns jsonb language sql immutable set search_path = public as $$
  select '{"あ":3,"い":4,"う":3,"え":2,"お":2,"か":3,"き":2,"く":2,"け":1,"こ":2,
           "さ":1,"し":3,"す":2,"せ":1,"そ":1,"た":2,"ち":1,"つ":2,"て":2,"と":2,
           "な":2,"に":2,"ぬ":1,"ね":1,"の":2,"は":2,"ひ":1,"ふ":1,"へ":1,"ほ":1,
           "ま":2,"み":1,"む":1,"め":1,"も":1,"や":1,"ゆ":1,"よ":1,
           "ら":2,"り":2,"る":2,"れ":2,"ろ":1,"わ":1,"を":1,"ん":2,
           "が":1,"ぎ":1,"ぐ":1,"げ":1,"ご":1,"ざ":1,"じ":1,"ず":1,"ぜ":1,"ぞ":1,
           "だ":1,"づ":1,"で":1,"ど":1,"ば":1,"び":1,"ぶ":1,"べ":1,"ぼ":1,
           "ぱ":1,"ぴ":1,"ぷ":1,"ぺ":1,"ぽ":1,"ゃ":1,"ゅ":1,"ょ":1,"っ":2,"ー":1}'::jsonb
$$;

create or replace function public.scrabble_is_tile(p_ch text)
returns boolean language sql immutable set search_path = public as $$
  select p_ch is not null and char_length(p_ch) = 1 and public.scrabble_tile_counts() ? p_ch
$$;

create or replace function public.scrabble_tile_points(p_ch text)
returns int language sql immutable set search_path = public as $$
  select case
    when position(p_ch in 'あいうえおかきくこしすたてとなにのはらりるれんっー') > 0 then 1
    when position(p_ch in 'けさせそちつぬねひふへほまみむめもやゆよわをろがだでど') > 0 then 2
    when position(p_ch in 'ぎぐげござじずぜぞばびぶべぼ') > 0 then 3
    when position(p_ch in 'づぱぴぷぺぽゃゅょ') > 0 then 4
    else 0 end
$$;

-- Kotak bonus: 'TW' | 'DW' | 'TL' | 'DL' | '' (indeks = baris * 15 + kolom).
create or replace function public.scrabble_premium(p_idx int)
returns text language sql immutable set search_path = public as $$
  select case
    when p_idx = any (array[0,7,14,105,119,210,217,224]) then 'TW'
    when p_idx = any (array[16,32,48,64,28,42,56,70,196,182,168,154,208,192,176,160,112]) then 'DW'
    when p_idx = any (array[20,24,76,80,84,88,136,140,144,148,200,204]) then 'TL'
    when p_idx = any (array[3,11,36,38,45,52,59,92,96,98,102,108,116,122,126,128,132,165,172,179,186,188,213,221]) then 'DL'
    else '' end
$$;

create or replace function public.scrabble_rack_points(p_rack text)
returns int language sql immutable set search_path = public as $$
  select coalesce(sum(public.scrabble_tile_points(ch)), 0)::int
    from regexp_split_to_table(coalesce(p_rack, ''), '') as ch where ch <> ''
$$;

-- --------------------------------------------------------------------------- Penilaian langkah (cermin rules.ts)

create or replace function public.scrabble_err(p_code text, p_bad jsonb default null)
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object('ok', false, 'error', p_code, 'score', 0, 'words', '[]'::jsonb, 'bingo', false)
         || case when p_bad is null then '{}'::jsonb else jsonb_build_object('bad_words', p_bad) end
$$;

-- p_board: 225 karakter ('.' = kosong). p_pl: [{r,c,ch}]. p_first: papan masih kosong.
create or replace function public.scrabble_eval_move(p_board text, p_pl jsonb, p_first boolean)
returns jsonb language plpgsql stable set search_path = public as $$
declare
  v_n      int;
  v_i      int;
  v_e      jsonb;
  v_r      int[] := '{}';
  v_c      int[] := '{}';
  v_ch     text[] := '{}';
  v_idx    int;
  v_seen   int[] := '{}';
  v_next   text;
  v_same_r boolean;
  v_same_c boolean;
  v_a      int;
  v_b      int;
  v_d      int;
  v_dr     int;
  v_dc     int;
  v_cr     int;
  v_cc     int;
  v_sr     int;
  v_sc     int;
  v_text   text;
  v_sum    int;
  v_mult   int;
  v_pts    int;
  v_old    boolean;
  v_prem   text;
  v_key    text;
  v_keys   text[] := '{}';
  v_words  jsonb := '[]'::jsonb;
  v_touch  boolean := false;
  v_bad    jsonb := '[]'::jsonb;
  v_total  int := 0;
  v_w      jsonb;
  v_ch1    text;
begin
  if p_pl is null or jsonb_typeof(p_pl) <> 'array' or jsonb_array_length(p_pl) = 0 then
    return public.scrabble_err('empty_move');
  end if;
  v_n := jsonb_array_length(p_pl);
  if v_n > 7 then return public.scrabble_err('too_many_tiles'); end if;

  v_i := 0;
  for v_e in select value from jsonb_array_elements(p_pl) loop
    v_i := v_i + 1;
    if jsonb_typeof(v_e->'ch') is distinct from 'string' or not public.scrabble_is_tile(v_e->>'ch') then
      return public.scrabble_err('bad_tile');
    end if;
    if jsonb_typeof(v_e->'r') is distinct from 'number' or jsonb_typeof(v_e->'c') is distinct from 'number'
       or (v_e->>'r')::numeric <> trunc((v_e->>'r')::numeric) or (v_e->>'c')::numeric <> trunc((v_e->>'c')::numeric)
       or (v_e->>'r')::numeric not between 0 and 14 or (v_e->>'c')::numeric not between 0 and 14 then
      return public.scrabble_err('out_of_bounds');
    end if;
    v_r := v_r || (v_e->>'r')::int;
    v_c := v_c || (v_e->>'c')::int;
    v_ch := v_ch || (v_e->>'ch');
    v_idx := v_r[v_i] * 15 + v_c[v_i];
    if v_idx = any (v_seen) then return public.scrabble_err('duplicate_cell'); end if;
    v_seen := v_seen || v_idx;
    if substr(p_board, v_idx + 1, 1) <> '.' then return public.scrabble_err('cell_taken'); end if;
  end loop;

  select bool_and(x = v_r[1]), bool_and(y = v_c[1])
    into v_same_r, v_same_c
    from unnest(v_r, v_c) as t(x, y);
  if not v_same_r and not v_same_c then return public.scrabble_err('not_in_line'); end if;

  v_next := p_board;
  for v_i in 1 .. v_n loop
    v_idx := v_r[v_i] * 15 + v_c[v_i];
    v_next := overlay(v_next placing v_ch[v_i] from v_idx + 1 for 1);
  end loop;

  if v_n > 1 then
    if v_same_r then
      select min(y), max(y) into v_a, v_b from unnest(v_c) as t(y);
      for v_d in v_a .. v_b loop
        if substr(v_next, v_r[1] * 15 + v_d + 1, 1) = '.' then return public.scrabble_err('has_gap'); end if;
      end loop;
    else
      select min(x), max(x) into v_a, v_b from unnest(v_r) as t(x);
      for v_d in v_a .. v_b loop
        if substr(v_next, v_d * 15 + v_c[1] + 1, 1) = '.' then return public.scrabble_err('has_gap'); end if;
      end loop;
    end if;
  end if;

  if p_first and not (112 = any (v_seen)) then return public.scrabble_err('first_move_center'); end if;

  for v_i in 1 .. v_n loop
    for v_d in 0 .. 1 loop
      -- v_d = 0: mendatar (h), v_d = 1: menurun (v)
      v_dr := v_d;
      v_dc := 1 - v_d;
      v_cr := v_r[v_i];
      v_cc := v_c[v_i];
      while v_cr - v_dr >= 0 and v_cc - v_dc >= 0
            and substr(v_next, (v_cr - v_dr) * 15 + (v_cc - v_dc) + 1, 1) <> '.' loop
        v_cr := v_cr - v_dr;
        v_cc := v_cc - v_dc;
      end loop;
      v_sr := v_cr;
      v_sc := v_cc;
      v_text := '';
      v_sum := 0;
      v_mult := 1;
      v_old := false;
      while v_cr <= 14 and v_cc <= 14 and substr(v_next, v_cr * 15 + v_cc + 1, 1) <> '.' loop
        v_ch1 := substr(v_next, v_cr * 15 + v_cc + 1, 1);
        v_pts := public.scrabble_tile_points(v_ch1);
        if (v_cr * 15 + v_cc) = any (v_seen) then
          v_prem := public.scrabble_premium(v_cr * 15 + v_cc);
          if v_prem = 'DL' then v_pts := v_pts * 2;
          elsif v_prem = 'TL' then v_pts := v_pts * 3;
          elsif v_prem = 'DW' then v_mult := v_mult * 2;
          elsif v_prem = 'TW' then v_mult := v_mult * 3;
          end if;
        else
          v_old := true;
        end if;
        v_sum := v_sum + v_pts;
        v_text := v_text || v_ch1;
        v_cr := v_cr + v_dr;
        v_cc := v_cc + v_dc;
      end loop;
      if char_length(v_text) >= 2 then
        v_key := case when v_d = 0 then 'h' else 'v' end || ':' || v_sr || ':' || v_sc;
        if not (v_key = any (v_keys)) then
          v_keys := v_keys || v_key;
          if v_old then v_touch := true; end if;
          v_words := v_words || jsonb_build_object(
            'text', v_text, 'score', v_sum * v_mult, 'r', v_sr, 'c', v_sc, 'dir', case when v_d = 0 then 'h' else 'v' end);
        end if;
      end if;
    end loop;
  end loop;

  if jsonb_array_length(v_words) = 0 then return public.scrabble_err('no_word'); end if;
  if not p_first and not v_touch then return public.scrabble_err('not_connected'); end if;

  for v_w in select value from jsonb_array_elements(v_words) loop
    if not exists (select 1 from public.scrabble_words where word = v_w->>'text') then
      v_bad := v_bad || to_jsonb(v_w->>'text');
    end if;
    v_total := v_total + (v_w->>'score')::int;
  end loop;
  if jsonb_array_length(v_bad) > 0 then
    return public.scrabble_err('unknown_word', v_bad) || jsonb_build_object('words', v_words);
  end if;

  if v_n = 7 then v_total := v_total + 50; end if;
  return jsonb_build_object('ok', true, 'score', v_total, 'words', v_words, 'bingo', v_n = 7);
end;
$$;

-- --------------------------------------------------------------------------- Pembantu internal

create or replace function public.scrabble_require_uid()
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'scrabble:not_authenticated' using errcode = '28000'; end if;
  return v;
end;
$$;

create or replace function public.scrabble_clean_name(p_name text)
returns text language sql immutable set search_path = public as $$
  select coalesce(nullif(left(btrim(coalesce(p_name, '')), 30), ''), 'Pemain')
$$;

create or replace function public.scrabble_new_join_code()
returns text language plpgsql volatile set search_path = public as $$
declare
  v_alpha constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code  text;
  v_i     int;
begin
  loop
    v_code := '';
    for v_i in 1 .. 6 loop
      v_code := v_code || substr(v_alpha, 1 + floor(random() * 32)::int, 1);
    end loop;
    exit when not exists (select 1 from public.scrabble_games where join_code = v_code);
  end loop;
  return v_code;
end;
$$;

-- Mengacak kantong lengkap menjadi satu string.
create or replace function public.scrabble_new_bag()
returns text language sql volatile set search_path = public as $$
  select string_agg(t.ch, '' order by random())
    from (select k as ch from jsonb_each_text(public.scrabble_tile_counts()) e(k, v),
                 generate_series(1, e.v::int)) t
$$;

-- Buang satu per satu ubin `p_take` dari `p_rack`; null bila ada yang tidak tersedia.
create or replace function public.scrabble_remove_tiles(p_rack text, p_take text)
returns text language plpgsql immutable set search_path = public as $$
declare
  v_rack text := p_rack;
  v_ch   text;
  v_pos  int;
begin
  for v_ch in select ch from regexp_split_to_table(coalesce(p_take, ''), '') as ch where ch <> '' loop
    v_pos := position(v_ch in v_rack);
    if v_pos = 0 then return null; end if;
    v_rack := substr(v_rack, 1, v_pos - 1) || substr(v_rack, v_pos + 1);
  end loop;
  return v_rack;
end;
$$;

-- Bentuk permainan untuk klien (tanpa rahasia) + rak milik pemanggil.
create or replace function public.scrabble_view(p_game uuid, p_uid uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  g      public.scrabble_games;
  s      public.scrabble_secrets;
  v_seat int;
begin
  select * into g from public.scrabble_games where id = p_game;
  if not found then raise exception 'scrabble:not_found' using errcode = 'P0002'; end if;
  if g.p1 = p_uid then v_seat := 1;
  elsif g.p2 = p_uid then v_seat := 2;
  else raise exception 'scrabble:not_found' using errcode = 'P0002';
  end if;
  select * into s from public.scrabble_secrets where game_id = p_game;
  return to_jsonb(g) || jsonb_build_object(
    'seat', v_seat,
    'my_rack', case when v_seat = 1 then s.rack1 else s.rack2 end
  );
end;
$$;

-- Selesaikan permainan: hitung pemenang. p_adjust: 'out' (mover habis ubin), 'passes' (semua kurangi sisa sendiri), 'resign'.
create or replace function public.scrabble_finish(p_game uuid, p_reason text, p_mover int)
returns void language plpgsql security definer set search_path = public as $$
declare
  g  public.scrabble_games;
  s  public.scrabble_secrets;
  v1 int;
  v2 int;
  w  smallint;
begin
  select * into g from public.scrabble_games where id = p_game for update;
  select * into s from public.scrabble_secrets where game_id = p_game;
  v1 := g.score1;
  v2 := g.score2;
  if p_reason = 'out' then
    if p_mover = 1 then
      v1 := v1 + public.scrabble_rack_points(s.rack2);
      v2 := v2 - public.scrabble_rack_points(s.rack2);
    else
      v2 := v2 + public.scrabble_rack_points(s.rack1);
      v1 := v1 - public.scrabble_rack_points(s.rack1);
    end if;
  elsif p_reason = 'passes' then
    v1 := v1 - public.scrabble_rack_points(s.rack1);
    v2 := v2 - public.scrabble_rack_points(s.rack2);
  end if;
  if p_reason = 'resign' then
    w := case when p_mover = 1 then 2 else 1 end;  -- p_mover = yang menyerah
  else
    w := case when v1 > v2 then 1 when v2 > v1 then 2 else 0 end;
  end if;
  update public.scrabble_games
     set status = 'finished', score1 = v1, score2 = v2, winner = w, end_reason = p_reason, updated_at = now()
   where id = p_game;
end;
$$;

-- --------------------------------------------------------------------------- RPC

create or replace function public.scrabble_create_game(p_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := public.scrabble_require_uid();
  v_bag  text;
  v_id   uuid;
begin
  if (select count(*) from public.scrabble_games
       where (p1 = v_uid or p2 = v_uid) and status in ('waiting', 'active')) >= 10 then
    raise exception 'scrabble:too_many_games' using errcode = 'P0001';
  end if;
  v_bag := public.scrabble_new_bag();
  insert into public.scrabble_games (join_code, p1, p1_name, board, turn, bag_count)
  values (public.scrabble_new_join_code(), v_uid, public.scrabble_clean_name(p_name), repeat('.', 225),
          1 + (random() > 0.5)::int, char_length(v_bag) - 14)
  returning id into v_id;
  insert into public.scrabble_secrets (game_id, bag, rack1, rack2)
  values (v_id, substr(v_bag, 15), substr(v_bag, 1, 7), substr(v_bag, 8, 7));
  return public.scrabble_view(v_id, v_uid);
end;
$$;

create or replace function public.scrabble_join_game(p_code text, p_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.scrabble_require_uid();
  g     public.scrabble_games;
begin
  select * into g from public.scrabble_games where join_code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then raise exception 'scrabble:code_not_found' using errcode = 'P0002'; end if;
  if g.p1 = v_uid then return public.scrabble_view(g.id, v_uid); end if;   -- sudah di permainan ini
  if g.status <> 'waiting' or g.p2 is not null then
    if g.p2 = v_uid then return public.scrabble_view(g.id, v_uid); end if;
    raise exception 'scrabble:game_full' using errcode = 'P0001';
  end if;
  if (select count(*) from public.scrabble_games
       where (p1 = v_uid or p2 = v_uid) and status in ('waiting', 'active')) >= 10 then
    raise exception 'scrabble:too_many_games' using errcode = 'P0001';
  end if;
  update public.scrabble_games
     set p2 = v_uid, p2_name = public.scrabble_clean_name(p_name), status = 'active', updated_at = now()
   where id = g.id;
  return public.scrabble_view(g.id, v_uid);
end;
$$;

create or replace function public.scrabble_get_game(p_game uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  return public.scrabble_view(p_game, public.scrabble_require_uid());
end;
$$;

-- Mengunci baris permainan dan memastikan pemain boleh bergerak sekarang.
create or replace function public.scrabble_lock_turn(p_game uuid, p_uid uuid)
returns public.scrabble_games language plpgsql security definer set search_path = public as $$
declare
  g public.scrabble_games;
begin
  select * into g from public.scrabble_games where id = p_game for update;
  if not found then raise exception 'scrabble:not_found' using errcode = 'P0002'; end if;
  if g.p1 is distinct from p_uid and g.p2 is distinct from p_uid then
    raise exception 'scrabble:not_found' using errcode = 'P0002';
  end if;
  if g.status <> 'active' then raise exception 'scrabble:not_active' using errcode = 'P0001'; end if;
  if g.turn <> (case when g.p1 = p_uid then 1 else 2 end) then
    raise exception 'scrabble:not_your_turn' using errcode = 'P0001';
  end if;
  return g;
end;
$$;

create or replace function public.scrabble_play(p_game uuid, p_placements jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := public.scrabble_require_uid();
  g       public.scrabble_games;
  s       public.scrabble_secrets;
  v_seat  int;
  v_used  text := '';
  v_e     jsonb;
  v_rack  text;
  v_res   jsonb;
  v_board text;
  v_draw  int;
  v_new   text;
  v_bag   text;
  v_total int;
  v_out   boolean;
begin
  g := public.scrabble_lock_turn(p_game, v_uid);
  v_seat := case when g.p1 = v_uid then 1 else 2 end;
  select * into s from public.scrabble_secrets where game_id = p_game for update;

  if p_placements is null or jsonb_typeof(p_placements) <> 'array' then
    raise exception 'scrabble:empty_move' using errcode = 'P0001';
  end if;
  for v_e in select value from jsonb_array_elements(p_placements) loop
    if jsonb_typeof(v_e->'ch') = 'string' then v_used := v_used || (v_e->>'ch'); end if;
  end loop;
  v_rack := public.scrabble_remove_tiles(case when v_seat = 1 then s.rack1 else s.rack2 end, v_used);
  v_res := public.scrabble_eval_move(g.board, p_placements, g.board = repeat('.', 225));
  if (v_res->>'ok')::boolean is not true then
    -- Kesalahan penilaian dilaporkan lebih dulu dari "ubin tidak ada di rak" agar pesan paling relevan.
    raise exception 'scrabble:%', coalesce(v_res->>'error', 'bad_move') using errcode = 'P0001',
      detail = coalesce(v_res->'bad_words', '[]'::jsonb)::text;
  end if;
  if v_rack is null then raise exception 'scrabble:tiles_not_in_rack' using errcode = 'P0001'; end if;

  v_board := g.board;
  for v_e in select value from jsonb_array_elements(p_placements) loop
    v_board := overlay(v_board placing (v_e->>'ch') from ((v_e->>'r')::int * 15 + (v_e->>'c')::int + 1) for 1);
  end loop;

  v_draw := least(7 - char_length(v_rack), char_length(s.bag));
  v_new := v_rack || substr(s.bag, 1, v_draw);
  v_bag := substr(s.bag, v_draw + 1);
  v_total := (v_res->>'score')::int;
  v_out := (v_new = '');

  update public.scrabble_secrets
     set bag = v_bag,
         rack1 = case when v_seat = 1 then v_new else rack1 end,
         rack2 = case when v_seat = 2 then v_new else rack2 end
   where game_id = p_game;

  update public.scrabble_games
     set board = v_board,
         score1 = score1 + case when v_seat = 1 then v_total else 0 end,
         score2 = score2 + case when v_seat = 2 then v_total else 0 end,
         turn = (3 - v_seat),
         move_no = move_no + 1,
         passes = 0,
         bag_count = char_length(v_bag),
         rack1_count = case when v_seat = 1 then char_length(v_new) else rack1_count end,
         rack2_count = case when v_seat = 2 then char_length(v_new) else rack2_count end,
         last_move = jsonb_build_object('player', v_seat, 'kind', 'play', 'score', v_total,
                                        'words', v_res->'words', 'placements', p_placements),
         updated_at = now()
   where id = p_game;

  insert into public.scrabble_moves (game_id, move_no, player, kind, placements, words, score)
  values (p_game, g.move_no + 1, v_seat, 'play', p_placements, v_res->'words', v_total);

  if v_out then perform public.scrabble_finish(p_game, 'out', v_seat); end if;
  return public.scrabble_view(p_game, v_uid) || jsonb_build_object('result', v_res);
end;
$$;

create or replace function public.scrabble_pass(p_game uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := public.scrabble_require_uid();
  g      public.scrabble_games;
  s      public.scrabble_secrets;
  v_seat int;
begin
  g := public.scrabble_lock_turn(p_game, v_uid);
  v_seat := case when g.p1 = v_uid then 1 else 2 end;
  select * into s from public.scrabble_secrets where game_id = p_game for update;
  update public.scrabble_games
     set turn = 3 - v_seat, move_no = move_no + 1, passes = passes + 1,
         last_move = jsonb_build_object('player', v_seat, 'kind', 'pass', 'score', 0), updated_at = now()
   where id = p_game;
  insert into public.scrabble_moves (game_id, move_no, player, kind, score) values (p_game, g.move_no + 1, v_seat, 'pass', 0);
  if g.passes + 1 >= 4 then perform public.scrabble_finish(p_game, 'passes', v_seat); end if;
  return public.scrabble_view(p_game, v_uid);
end;
$$;

-- Tukar ubin (p_chars = kana yang ditukar). Hanya bila kantong masih >= 7 ubin.
create or replace function public.scrabble_exchange(p_game uuid, p_chars text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := public.scrabble_require_uid();
  g      public.scrabble_games;
  s      public.scrabble_secrets;
  v_seat int;
  v_rack text;
  v_n    int := char_length(coalesce(p_chars, ''));
  v_new  text;
  v_bag  text;
begin
  g := public.scrabble_lock_turn(p_game, v_uid);
  v_seat := case when g.p1 = v_uid then 1 else 2 end;
  select * into s from public.scrabble_secrets where game_id = p_game for update;
  if v_n = 0 or v_n > 7 then raise exception 'scrabble:empty_move' using errcode = 'P0001'; end if;
  if char_length(s.bag) < 7 then raise exception 'scrabble:bag_too_small' using errcode = 'P0001'; end if;
  v_rack := public.scrabble_remove_tiles(case when v_seat = 1 then s.rack1 else s.rack2 end, p_chars);
  if v_rack is null then raise exception 'scrabble:tiles_not_in_rack' using errcode = 'P0001'; end if;
  v_new := v_rack || substr(s.bag, 1, v_n);
  -- Ubin yang ditukar kembali ke kantong lalu kantong diacak ulang.
  select string_agg(ch, '' order by random()) into v_bag
    from regexp_split_to_table(substr(s.bag, v_n + 1) || p_chars, '') as ch where ch <> '';
  update public.scrabble_secrets
     set bag = v_bag,
         rack1 = case when v_seat = 1 then v_new else rack1 end,
         rack2 = case when v_seat = 2 then v_new else rack2 end
   where game_id = p_game;
  update public.scrabble_games
     set turn = 3 - v_seat, move_no = move_no + 1, passes = passes + 1,
         last_move = jsonb_build_object('player', v_seat, 'kind', 'exchange', 'score', 0, 'count', v_n),
         updated_at = now()
   where id = p_game;
  insert into public.scrabble_moves (game_id, move_no, player, kind, score, placements)
  values (p_game, g.move_no + 1, v_seat, 'exchange', 0, jsonb_build_object('count', v_n));
  if g.passes + 1 >= 4 then perform public.scrabble_finish(p_game, 'passes', v_seat); end if;
  return public.scrabble_view(p_game, v_uid);
end;
$$;

-- Menyerah (boleh kapan saja saat permainan berjalan, tidak harus gilirannya).
create or replace function public.scrabble_resign(p_game uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := public.scrabble_require_uid();
  g      public.scrabble_games;
  v_seat int;
begin
  select * into g from public.scrabble_games where id = p_game for update;
  if not found then raise exception 'scrabble:not_found' using errcode = 'P0002'; end if;
  if g.p1 = v_uid then v_seat := 1; elsif g.p2 = v_uid then v_seat := 2;
  else raise exception 'scrabble:not_found' using errcode = 'P0002'; end if;
  if g.status = 'waiting' then
    delete from public.scrabble_games where id = p_game;   -- undangan dibatalkan
    return jsonb_build_object('deleted', true);
  end if;
  if g.status <> 'active' then raise exception 'scrabble:not_active' using errcode = 'P0001'; end if;
  insert into public.scrabble_moves (game_id, move_no, player, kind, score) values (p_game, g.move_no + 1, v_seat, 'resign', 0);
  update public.scrabble_games set move_no = move_no + 1 where id = p_game;
  perform public.scrabble_finish(p_game, 'resign', v_seat);
  return public.scrabble_view(p_game, v_uid);
end;
$$;

-- --------------------------------------------------------------------------- Hak eksekusi

revoke all on function public.scrabble_err(text, jsonb)                  from public, anon, authenticated;
revoke all on function public.scrabble_eval_move(text, jsonb, boolean)   from public, anon, authenticated;
revoke all on function public.scrabble_require_uid()                     from public, anon, authenticated;
revoke all on function public.scrabble_clean_name(text)                  from public, anon, authenticated;
revoke all on function public.scrabble_new_join_code()                   from public, anon, authenticated;
revoke all on function public.scrabble_new_bag()                         from public, anon, authenticated;
revoke all on function public.scrabble_remove_tiles(text, text)          from public, anon, authenticated;
revoke all on function public.scrabble_view(uuid, uuid)                  from public, anon, authenticated;
revoke all on function public.scrabble_finish(uuid, text, int)           from public, anon, authenticated;
revoke all on function public.scrabble_lock_turn(uuid, uuid)             from public, anon, authenticated;

revoke all on function public.scrabble_create_game(text)    from public, anon;
revoke all on function public.scrabble_join_game(text, text) from public, anon;
revoke all on function public.scrabble_get_game(uuid)       from public, anon;
revoke all on function public.scrabble_play(uuid, jsonb)    from public, anon;
revoke all on function public.scrabble_pass(uuid)           from public, anon;
revoke all on function public.scrabble_exchange(uuid, text) from public, anon;
revoke all on function public.scrabble_resign(uuid)         from public, anon;
grant execute on function public.scrabble_create_game(text)    to authenticated;
grant execute on function public.scrabble_join_game(text, text) to authenticated;
grant execute on function public.scrabble_get_game(uuid)       to authenticated;
grant execute on function public.scrabble_play(uuid, jsonb)    to authenticated;
grant execute on function public.scrabble_pass(uuid)           to authenticated;
grant execute on function public.scrabble_exchange(uuid, text) to authenticated;
grant execute on function public.scrabble_resign(uuid)         to authenticated;
