-- ============================================================================
-- Cerdas Cermat Kotoba: 2-8 pemain, soal sama, adu cepat mengetik kotoba.
--
-- Alur: arti muncul serentak (q_start), pemain mengetik kotobanya. Urutan benar menentukan poin: 5, 3, 2, lalu 1.
--   Soal berakhir saat waktu habis (20 dtk) atau semua pemain yang online sudah benar; jeda 5 dtk ke soal berikutnya
--   (lebih panjang dari jeda polling klien, supaya semua layar menerima soal sebelum waktunya mulai).
--   Tidak ada proses latar: keadaan maju (quiz_advance) saat ada pemain yang meminta keadaan atau menjawab.
-- Soal: klien pembuat ruang mengirim id kotoba + jawaban yang diterima. Klien lain menampilkan arti dari basis data
--   aplikasinya sendiri berdasarkan id, jadi pembuat ruang tidak bisa menayangkan teks sembarang ke orang lain.
--   Kamus memang ada di aplikasi klien; karena itu permainan ini tidak memberi EXP/Gold atau peringkat.
-- Waktu dan urutan dihitung server. Semua akses lewat RPC; hanya quiz_rooms terbaca (anggota) untuk Realtime.
-- Butuh: 20261227_group_chat.sql, 20261228_game_invites.sql. Idempoten.
-- STATUS: DITERAPKAN 2026-12-27 ke proyek iokhdhqnpslpwsxspvaj atas persetujuan pemilik (migrasi 'kotoba_quiz').
-- ============================================================================

create table if not exists public.quiz_rooms (
  id         uuid        primary key default gen_random_uuid(),
  join_code  text        not null unique check (join_code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  host       uuid        not null references auth.users (id) on delete cascade,
  is_open    boolean     not null default false,
  level      text        not null check (level in ('ALL', 'N5', 'N4', 'N3', 'N2', 'N1')),
  total      smallint    not null,
  status     text        not null default 'waiting' check (status in ('waiting', 'active', 'finished')),
  q_no       smallint    not null default 0,
  q_start    timestamptz,
  q_end      timestamptz,
  rev        int         not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.quiz_players (
  room_id   uuid        not null references public.quiz_rooms (id) on delete cascade,
  user_id   uuid        not null references auth.users (id) on delete cascade,
  name      text        not null,
  score     int         not null default 0,
  joined_at timestamptz not null default clock_timestamp(),
  seen_at   timestamptz not null default now(),
  left_at   timestamptz,
  primary key (room_id, user_id)
);
create index if not exists quiz_players_user_idx on public.quiz_players (user_id);
create table if not exists public.quiz_questions (
  room_id uuid     not null references public.quiz_rooms (id) on delete cascade,
  q_no    smallint not null,
  item_id text     not null check (item_id ~ '^[A-Za-z0-9_-]{1,60}$'),
  answers text[]   not null check (cardinality(answers) between 1 and 40),
  primary key (room_id, q_no)
);
create table if not exists public.quiz_answers (
  room_id uuid     not null references public.quiz_rooms (id) on delete cascade,
  q_no    smallint not null,
  user_id uuid     not null references auth.users (id) on delete cascade,
  points  smallint not null,
  ms      int      not null,
  primary key (room_id, q_no, user_id)
);
alter table public.quiz_rooms     enable row level security;
alter table public.quiz_players   enable row level security; -- tanpa policy
alter table public.quiz_questions enable row level security; -- tanpa policy
alter table public.quiz_answers   enable row level security; -- tanpa policy
revoke all on public.quiz_rooms, public.quiz_players, public.quiz_questions, public.quiz_answers from public, anon, authenticated;

create or replace function public.quiz_is_member(p_room uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from quiz_players where room_id = p_room and user_id = auth.uid() and left_at is null)
$$;
revoke all on function public.quiz_is_member(uuid) from public, anon;
grant execute on function public.quiz_is_member(uuid) to authenticated;
grant select on public.quiz_rooms to authenticated;
drop policy if exists quiz_rooms_member_read on public.quiz_rooms;
create policy quiz_rooms_member_read on public.quiz_rooms for select to authenticated using (public.quiz_is_member(id));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'quiz_rooms') then
    alter publication supabase_realtime add table public.quiz_rooms;
  end if;
end $$;

-- --------------------------------------------------------------------------- Internal

create or replace function public.quiz_require_uid()
returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'quiz:not_authenticated'; end if;
  return auth.uid();
end;
$$;

create or replace function public.quiz_set_questions(p_room uuid, p_questions jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if jsonb_typeof(p_questions) is distinct from 'array' or jsonb_array_length(p_questions) not between 5 and 20 then
    raise exception 'quiz:bad_questions';
  end if;
  delete from quiz_questions where room_id = p_room;
  insert into quiz_questions (room_id, q_no, item_id, answers)
  select p_room, q.n, q.v->>'id', array(select left(x, 40) from jsonb_array_elements_text(q.v->'answers') x where x <> '')
    from jsonb_array_elements(p_questions) with ordinality q(v, n);
exception when check_violation or not_null_violation or invalid_parameter_value then
  raise exception 'quiz:bad_questions';
end;
$$;

-- Majukan permainan bila waktunya tiba. Pemanggil sudah mengunci baris ruang.
create or replace function public.quiz_advance(p_room uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r quiz_rooms;
begin
  select * into r from quiz_rooms where id = p_room;
  if r.status <> 'active' or now() < r.q_end then return; end if;
  if r.q_no >= r.total or now() > r.q_end + interval '2 minutes'
     or (select count(*) from quiz_players where room_id = p_room and left_at is null) < 2 then
    update quiz_rooms set status = 'finished', rev = rev + 1, updated_at = now() where id = p_room;
  else
    update quiz_rooms set q_no = q_no + 1, q_start = now() + interval '5 seconds', q_end = now() + interval '25 seconds',
                          rev = rev + 1, updated_at = now() where id = p_room;
  end if;
end;
$$;

create or replace function public.quiz_view(p_room uuid, p_uid uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', r.id, 'code', r.join_code, 'status', r.status, 'level', r.level, 'total', r.total, 'open', r.is_open,
    'rev', r.rev, 'q_no', r.q_no,
    'starts_in', case when r.status = 'active' then round(extract(epoch from r.q_start - now()) * 1000) end,
    'ends_in', case when r.status = 'active' then round(extract(epoch from r.q_end - now()) * 1000) end,
    'item', case when r.status = 'active' then (select item_id from quiz_questions where room_id = r.id and q_no = r.q_no) end,
    'prev_item', (select item_id from quiz_questions where room_id = r.id and q_no = v.prev),
    'players', (select jsonb_agg(jsonb_build_object(
        'name', p.name, 'score', p.score, 'me', p.user_id = p_uid, 'host', p.user_id = r.host,
        'online', p.left_at is null and p.seen_at > now() - interval '12 seconds', 'left', p.left_at is not null,
        'points', case when r.status = 'active' then (select points from quiz_answers a where a.room_id = r.id and a.q_no = r.q_no and a.user_id = p.user_id) end,
        'prev_points', a0.points, 'prev_ms', a0.ms) order by p.joined_at)
      from quiz_players p left join quiz_answers a0 on a0.room_id = r.id and a0.q_no = v.prev and a0.user_id = p.user_id
     where p.room_id = r.id))
    from quiz_rooms r, lateral (select case when r.status = 'finished' then r.q_no else r.q_no - 1 end as prev) v
   where r.id = p_room
$$;

-- Kunci ruang, pastikan pemanggil anggota, tandai masih online, lalu majukan permainan.
create or replace function public.quiz_enter(p_room uuid)
returns quiz_rooms language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := quiz_require_uid();
  r     quiz_rooms;
begin
  perform 1 from quiz_rooms where id = p_room for update;
  update quiz_players set seen_at = now() where room_id = p_room and user_id = v_uid and left_at is null;
  if not found then raise exception 'quiz:not_found'; end if;
  perform quiz_advance(p_room);
  select * into r from quiz_rooms where id = p_room;
  return r;
end;
$$;

create or replace function public.quiz_leave_room(p_room uuid, p_uid uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r      quiz_rooms;
  v_next uuid;
begin
  select * into r from quiz_rooms where id = p_room for update;
  if not found then return; end if;
  if r.status = 'waiting' then
    delete from quiz_players where room_id = p_room and user_id = p_uid;
  else
    update quiz_players set left_at = now() where room_id = p_room and user_id = p_uid and left_at is null;
  end if;
  if not found then return; end if;
  select user_id into v_next from quiz_players where room_id = p_room and left_at is null order by joined_at limit 1;
  if v_next is null then
    delete from quiz_rooms where id = p_room;
    return;
  end if;
  update quiz_rooms set host = case when host = p_uid then v_next else host end, rev = rev + 1, updated_at = now(),
         status = case when status = 'active' and (select count(*) from quiz_players where room_id = p_room and left_at is null) < 2
                       then 'finished' else status end
   where id = p_room;
end;
$$;

-- Satu ruang per orang: keluar dari ruang lain sebelum membuat atau bergabung.
create or replace function public.quiz_leave_others(p_uid uuid, p_keep uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_room uuid;
begin
  for v_room in select room_id from quiz_players where user_id = p_uid and left_at is null and room_id is distinct from p_keep loop
    perform quiz_leave_room(v_room, p_uid);
  end loop;
end;
$$;

-- --------------------------------------------------------------------------- RPC

create or replace function public.quiz_create(p_name text, p_level text, p_open boolean, p_questions jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := quiz_require_uid();
  v_id  uuid;
begin
  if p_level is null or p_level not in ('ALL', 'N5', 'N4', 'N3', 'N2', 'N1') then raise exception 'quiz:bad_questions'; end if;
  perform quiz_leave_others(v_uid, null);
  delete from quiz_rooms where updated_at < now() - interval '1 day';
  insert into quiz_rooms (join_code, host, is_open, level, total)
  values (scrabble_new_join_code(), v_uid, coalesce(p_open, false), p_level, 0) returning id into v_id;
  perform quiz_set_questions(v_id, p_questions);
  update quiz_rooms set total = jsonb_array_length(p_questions) where id = v_id;
  insert into quiz_players (room_id, user_id, name) values (v_id, v_uid, scrabble_clean_name(p_name));
  return quiz_view(v_id, v_uid);
end;
$$;

create or replace function public.quiz_join(p_code text, p_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := quiz_require_uid();
  r     quiz_rooms;
begin
  select * into r from quiz_rooms where join_code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then raise exception 'quiz:code_not_found'; end if;
  if not exists (select 1 from quiz_players where room_id = r.id and user_id = v_uid) then
    if r.status <> 'waiting' then raise exception 'quiz:already_started'; end if;
    delete from quiz_players where room_id = r.id and user_id <> r.host and seen_at < now() - interval '10 minutes';
    if (select count(*) from quiz_players where room_id = r.id) >= 8 then raise exception 'quiz:room_full'; end if;
  end if;
  insert into quiz_players (room_id, user_id, name) values (r.id, v_uid, scrabble_clean_name(p_name))
  on conflict (room_id, user_id) do update set left_at = null, seen_at = now();
  perform quiz_leave_others(v_uid, r.id);
  update quiz_rooms set rev = rev + 1, updated_at = now() where id = r.id;
  perform quiz_advance(r.id);
  return quiz_view(r.id, v_uid);
end;
$$;

create or replace function public.quiz_state(p_room uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform quiz_enter(p_room);
  return quiz_view(p_room, auth.uid());
end;
$$;

-- Hanya tuan rumah; bila ia sedang offline, pemain lain boleh memulai.
create or replace function public.quiz_start(p_room uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r        quiz_rooms := quiz_enter(p_room);
  v_online int;
begin
  if r.status = 'waiting' then
    select count(*) into v_online from quiz_players where room_id = p_room and seen_at > now() - interval '12 seconds';
    if r.host <> auth.uid() and exists (select 1 from quiz_players where room_id = p_room and user_id = r.host and seen_at > now() - interval '12 seconds') then
      raise exception 'quiz:host_only';
    end if;
    if v_online < 2 then raise exception 'quiz:need_players'; end if;
    update quiz_rooms set status = 'active', q_no = 1, q_start = now() + interval '5 seconds', q_end = now() + interval '25 seconds',
                          rev = rev + 1, updated_at = now() where id = p_room;
  end if;
  return quiz_view(p_room, auth.uid());
end;
$$;

-- {"correct": bool, "state": {...}}. Salah boleh dicoba lagi selama waktunya masih ada.
create or replace function public.quiz_answer(p_room uuid, p_q int, p_text text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r     quiz_rooms := quiz_enter(p_room);
  v_uid uuid := auth.uid();
  v_n   int;
  v_pts int;
  v_ok  boolean := false;
begin
  if r.status = 'active' and r.q_no = p_q and now() >= r.q_start
     and not exists (select 1 from quiz_answers where room_id = p_room and q_no = p_q and user_id = v_uid) then
    select btrim(coalesce(p_text, '')) = any (answers) into v_ok from quiz_questions where room_id = p_room and q_no = p_q;
    if v_ok then
      select count(*) into v_n from quiz_answers where room_id = p_room and q_no = p_q;
      v_pts := case v_n when 0 then 5 when 1 then 3 when 2 then 2 else 1 end;
      insert into quiz_answers values (p_room, p_q, v_uid, v_pts, round(extract(epoch from now() - r.q_start) * 1000));
      update quiz_players set score = score + v_pts where room_id = p_room and user_id = v_uid;
      update quiz_rooms set rev = rev + 1, updated_at = now(),
             q_end = case when exists (select 1 from quiz_players p where p.room_id = p_room and p.left_at is null
                                          and p.seen_at > now() - interval '12 seconds'
                                          and not exists (select 1 from quiz_answers a where a.room_id = p_room and a.q_no = p_q and a.user_id = p.user_id))
                          then q_end else now() end
       where id = p_room;
      perform quiz_advance(p_room);
    end if;
  end if;
  return jsonb_build_object('correct', coalesce(v_ok, false), 'state', quiz_view(p_room, v_uid));
end;
$$;

-- Main lagi di ruang yang sama dengan soal baru; pemanggil menjadi tuan rumah.
create or replace function public.quiz_rematch(p_room uuid, p_questions jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r quiz_rooms := quiz_enter(p_room);
begin
  if r.status = 'finished' then
    delete from quiz_answers where room_id = p_room;
    delete from quiz_players where room_id = p_room and left_at is not null;
    update quiz_players set score = 0 where room_id = p_room;
    perform quiz_set_questions(p_room, p_questions);
    update quiz_rooms set status = 'waiting', host = auth.uid(), q_no = 0, q_start = null, q_end = null,
                          total = jsonb_array_length(p_questions), rev = rev + 1, updated_at = now() where id = p_room;
  end if;
  return quiz_view(p_room, auth.uid());
end;
$$;

create or replace function public.quiz_leave(p_room uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform quiz_leave_room(p_room, quiz_require_uid());
end;
$$;

-- Ruangku yang masih berjalan + ruang terbuka yang bisa dimasuki.
create or replace function public.quiz_lobby()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := quiz_require_uid();
begin
  return jsonb_build_object(
    'mine', (select r.id from quiz_rooms r join quiz_players p on p.room_id = r.id
              where p.user_id = v_uid and p.left_at is null and (r.status = 'waiting' or (r.status = 'active' and r.q_end > now() - interval '2 minutes'))
              order by r.updated_at desc limit 1),
    'rooms', (select coalesce(jsonb_agg(to_jsonb(x) order by x.players desc), '[]'::jsonb) from (
        select r.join_code as code, r.level, r.total, h.name as host,
               (select count(*) from quiz_players p where p.room_id = r.id) as players
          from quiz_rooms r join quiz_players h on h.room_id = r.id and h.user_id = r.host
         where r.is_open and r.status = 'waiting'
           and h.seen_at > now() - interval '30 seconds'
           and (select count(*) from quiz_players p where p.room_id = r.id) < 8
           and not exists (select 1 from quiz_players p where p.room_id = r.id and p.user_id = v_uid)
           and not exists (select 1 from chat_blocks b where (b.user_id = v_uid and b.blocked_id = r.host)
                                                          or (b.user_id = r.host and b.blocked_id = v_uid))
         order by r.created_at desc limit 20) x));
end;
$$;

-- --------------------------------------------------------------------------- Ajakan di Grup Chat

alter table public.chat_messages add column if not exists invite_quiz uuid references public.quiz_rooms (id) on delete set null;
alter table public.chat_messages drop constraint if exists chat_messages_invite_kind_check;
alter table public.chat_messages add constraint chat_messages_invite_kind_check check (invite_kind is null or invite_kind in ('scrabble', 'quiz'));
create index if not exists chat_messages_invite_quiz_idx on public.chat_messages (invite_quiz) where invite_quiz is not null;

create or replace function public.chat_invite_quiz(p_room uuid, p_name text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := chat_require_uid();
  v_id  bigint;
begin
  perform 1 from quiz_rooms where id = p_room and status = 'waiting' for update;
  if not found or not exists (select 1 from quiz_players where room_id = p_room and user_id = v_uid) then
    raise exception 'chat:invite_closed';
  end if;
  if exists (select 1 from chat_messages where invite_quiz = p_room and created_at > now() - interval '2 minutes') then
    raise exception 'chat:invite_recent';
  end if;
  v_id := chat_send('Ayo main Cerdas Cermat Kotoba!', p_name);
  delete from chat_messages where invite_quiz = p_room;
  update chat_messages set invite_kind = 'quiz', invite_quiz = p_room where id = v_id;
  return v_id;
end;
$$;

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
           'invite', case when k.invite_kind = 'quiz' then coalesce(
                       (select jsonb_build_object('kind', 'quiz', 'status', q.status,
                                 'code', case when q.status = 'waiting' then q.join_code end,
                                 'players', (select count(*) from quiz_players p where p.room_id = q.id and p.left_at is null),
                                 'game_id', (select p.room_id from quiz_players p where p.room_id = q.id and p.user_id = v_uid and p.left_at is null))
                          from quiz_rooms q where q.id = k.invite_quiz),
                       jsonb_build_object('kind', 'quiz', 'status', 'gone'))
                     when k.invite_kind is not null then coalesce(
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

-- --------------------------------------------------------------------------- Hak eksekusi

revoke all on function public.quiz_require_uid()               from public, anon, authenticated;
revoke all on function public.quiz_set_questions(uuid, jsonb)  from public, anon, authenticated;
revoke all on function public.quiz_advance(uuid)               from public, anon, authenticated;
revoke all on function public.quiz_view(uuid, uuid)            from public, anon, authenticated;
revoke all on function public.quiz_enter(uuid)                 from public, anon, authenticated;
revoke all on function public.quiz_leave_room(uuid, uuid)      from public, anon, authenticated;
revoke all on function public.quiz_leave_others(uuid, uuid)    from public, anon, authenticated;

revoke all on function public.quiz_create(text, text, boolean, jsonb) from public, anon;
revoke all on function public.quiz_join(text, text)            from public, anon;
revoke all on function public.quiz_state(uuid)                 from public, anon;
revoke all on function public.quiz_start(uuid)                 from public, anon;
revoke all on function public.quiz_answer(uuid, int, text)     from public, anon;
revoke all on function public.quiz_rematch(uuid, jsonb)        from public, anon;
revoke all on function public.quiz_leave(uuid)                 from public, anon;
revoke all on function public.quiz_lobby()                     from public, anon;
revoke all on function public.chat_invite_quiz(uuid, text)     from public, anon;
grant execute on function public.quiz_create(text, text, boolean, jsonb) to authenticated;
grant execute on function public.quiz_join(text, text)         to authenticated;
grant execute on function public.quiz_state(uuid)              to authenticated;
grant execute on function public.quiz_start(uuid)              to authenticated;
grant execute on function public.quiz_answer(uuid, int, text)  to authenticated;
grant execute on function public.quiz_rematch(uuid, jsonb)     to authenticated;
grant execute on function public.quiz_leave(uuid)              to authenticated;
grant execute on function public.quiz_lobby()                  to authenticated;
grant execute on function public.chat_invite_quiz(uuid, text)  to authenticated;
