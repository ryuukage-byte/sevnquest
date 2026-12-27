-- ============================================================================
-- Main bareng: ajakan game ke Grup Chat + matchmaking Scrabble Kana.
--
-- Ajakan (chat_invite): pembuat permainan yang masih menunggu lawan mengirim kartu ajakan ke Grup Chat.
--   Hanya anggota chat (Premium) yang bisa mengirim dan melihatnya; status kartu dibaca langsung dari permainannya.
-- Matchmaking (scrabble_find_match): terbuka untuk semua pengguna login, sama seperti Scrabble.
--   Klien memanggilnya berulang selama layar pencarian terbuka (sekaligus tanda masih menunggu). Hanya orang yang
--   terlihat dalam 20 detik terakhir yang dipasangkan, jadi tidak dapat lawan yang sudah pergi.
--   Orang yang saling menyembunyikan di Grup Chat tidak dipasangkan.
-- Butuh: 20261208_scrabble.sql, 20261227_group_chat.sql. Idempoten.
-- STATUS: SUDAH diterapkan ke proyek live (2026-12-27) atas persetujuan pemilik.
-- ============================================================================

-- --------------------------------------------------------------------------- Ajakan di Grup Chat

alter table public.chat_messages add column if not exists invite_kind text;
alter table public.chat_messages add column if not exists invite_game uuid references public.scrabble_games (id) on delete set null;
alter table public.chat_messages drop constraint if exists chat_messages_invite_kind_check;
alter table public.chat_messages add constraint chat_messages_invite_kind_check check (invite_kind is null or invite_kind = 'scrabble');
create index if not exists chat_messages_invite_idx on public.chat_messages (invite_game) where invite_game is not null;

-- Kirim (atau naikkan lagi) ajakan. Bisuan dan batas kecepatan ikut chat_send.
create or replace function public.chat_invite(p_game uuid, p_name text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := chat_require_uid();
  v_id  bigint;
begin
  perform 1 from scrabble_games where id = p_game and p1 = v_uid and status = 'waiting' for update;
  if not found then raise exception 'chat:invite_closed'; end if;
  if exists (select 1 from chat_messages where invite_game = p_game and created_at > now() - interval '2 minutes') then
    raise exception 'chat:invite_recent';
  end if;
  v_id := chat_send('Ayo main Scrabble Kana!', p_name);
  delete from chat_messages where invite_game = p_game;   -- satu kartu per permainan
  update chat_messages set invite_kind = 'scrabble', invite_game = p_game where id = v_id;
  return v_id;
end;
$$;
revoke all on function public.chat_invite(uuid, text) from public, anon;
grant execute on function public.chat_invite(uuid, text) to authenticated;

-- 50 pesan terbaru (p_before null, sekaligus menandai terbaca) atau 50 pesan sebelum p_before. Urut lama -> baru.
create or replace function public.chat_fetch(p_before bigint default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := chat_require_uid();
  v_admin boolean := is_admin();
  v_rows  jsonb;
  v_more  boolean;
begin
  perform chat_purge();
  with page as (
    select m.* from chat_messages m
     where (p_before is null or m.id < p_before)
       and not exists (select 1 from chat_blocks b where b.user_id = v_uid and b.blocked_id = m.user_id)
     order by m.id desc limit 51
  ), kept as (select * from page order by id desc limit 50)
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', k.id, 'name', k.name, 'body', k.body, 'created_at', k.created_at,
           'mine', k.user_id = v_uid,
           'is_admin', exists (select 1 from admins a where a.user_id = k.user_id),
           'author_id', case when v_admin then k.user_id end,
           'reply', (select jsonb_build_object('name', r.name, 'body', left(r.body, 120)) from chat_messages r
                      where r.id = k.reply_to
                        and not exists (select 1 from chat_blocks b where b.user_id = v_uid and b.blocked_id = r.user_id)),
           'invite', case when k.invite_kind is not null then coalesce(
                       (select jsonb_build_object('kind', k.invite_kind, 'status', g.status,
                                 'code', case when g.status = 'waiting' then g.join_code end,
                                 'opponent', g.p2_name,
                                 'game_id', case when v_uid in (g.p1, g.p2) then g.id end)
                          from scrabble_games g where g.id = k.invite_game),
                       jsonb_build_object('kind', k.invite_kind, 'status', 'gone')) end
         ) order by k.id), '[]'::jsonb),
         (select count(*) > 50 from page)
    into v_rows, v_more from kept k;

  if p_before is null then
    insert into chat_reads (user_id, last_id)
    values (v_uid, coalesce((v_rows->-1->>'id')::bigint, 0))
    on conflict (user_id) do update set last_id = excluded.last_id where chat_reads.last_id < excluded.last_id;
  end if;

  return jsonb_build_object(
    'messages', v_rows, 'has_more', v_more, 'is_admin', v_admin,
    'muted_until', (select until from chat_mutes where user_id = v_uid and until > now()),
    'blocked', (select count(*) from chat_blocks where user_id = v_uid));
end;
$$;

-- --------------------------------------------------------------------------- Matchmaking

create table if not exists public.scrabble_queue (
  user_id   uuid        primary key references auth.users (id) on delete cascade,
  name      text        not null,
  joined_at timestamptz not null default now(),
  seen_at   timestamptz not null default now(),
  game_id   uuid        references public.scrabble_games (id) on delete cascade
);
alter table public.scrabble_queue enable row level security; -- tanpa policy
revoke all on public.scrabble_queue from public, anon, authenticated;

-- Hasil: keadaan permainan (scrabble_view) bila sudah berpasangan, atau {"searching": true}.
-- p_start = true pada panggilan pertama sebuah pencarian (membuang sisa pencarian lama).
create or replace function public.scrabble_find_match(p_name text, p_start boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := scrabble_require_uid();
  v_name text := scrabble_clean_name(p_name);
  v_me   scrabble_queue;
  v_opp  scrabble_queue;
  v_bag  text;
  v_id   uuid;
begin
  -- Satu pemasangan pada satu waktu, supaya dua orang tidak merebut lawan yang sama.
  perform pg_advisory_xact_lock(hashtext('scrabble_match'));
  delete from scrabble_queue where seen_at < now() - interval '1 hour' or (p_start and user_id = v_uid);

  select * into v_me from scrabble_queue where user_id = v_uid;
  if v_me.game_id is not null then
    delete from scrabble_queue where user_id = v_uid;
    return scrabble_view(v_me.game_id, v_uid);
  end if;

  if (select count(*) from scrabble_games where (p1 = v_uid or p2 = v_uid) and status in ('waiting', 'active')) >= 10 then
    delete from scrabble_queue where user_id = v_uid;
    raise exception 'scrabble:too_many_games' using errcode = 'P0001';
  end if;

  select q.* into v_opp from scrabble_queue q
   where q.user_id <> v_uid and q.game_id is null and q.seen_at > now() - interval '20 seconds'
     and not exists (select 1 from chat_blocks b where (b.user_id = v_uid and b.blocked_id = q.user_id)
                                                    or (b.user_id = q.user_id and b.blocked_id = v_uid))
   order by q.joined_at limit 1;

  if v_opp.user_id is null then
    insert into scrabble_queue (user_id, name) values (v_uid, v_name)
    on conflict (user_id) do update set name = excluded.name, seen_at = now();
    return jsonb_build_object('searching', true);
  end if;

  v_bag := scrabble_new_bag();
  insert into scrabble_games (join_code, p1, p1_name, p2, p2_name, status, board, turn, bag_count)
  values (scrabble_new_join_code(), v_opp.user_id, v_opp.name, v_uid, v_name, 'active', repeat('.', 225),
          1 + (random() > 0.5)::int, char_length(v_bag) - 14)
  returning id into v_id;
  insert into scrabble_secrets (game_id, bag, rack1, rack2)
  values (v_id, substr(v_bag, 15), substr(v_bag, 1, 7), substr(v_bag, 8, 7));
  update scrabble_queue set game_id = v_id where user_id = v_opp.user_id;
  delete from scrabble_queue where user_id = v_uid;
  return scrabble_view(v_id, v_uid);
end;
$$;

-- Berhenti mencari. Bila keburu dipasangkan, permainannya dikembalikan supaya lawan tidak ditinggal.
create or replace function public.scrabble_cancel_match()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := scrabble_require_uid();
  v_game uuid;
begin
  delete from scrabble_queue where user_id = v_uid returning game_id into v_game;
  if v_game is not null then return scrabble_view(v_game, v_uid); end if;
  return jsonb_build_object('searching', false);
end;
$$;

revoke all on function public.scrabble_find_match(text, boolean) from public, anon;
revoke all on function public.scrabble_cancel_match() from public, anon;
grant execute on function public.scrabble_find_match(text, boolean) to authenticated;
grant execute on function public.scrabble_cancel_match() to authenticated;
