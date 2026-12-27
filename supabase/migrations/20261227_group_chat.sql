-- ============================================================================
-- Grup Chat: satu ruang obrolan bersama khusus akun Premium (akses Full).
--
-- Gerbang (chat_require_uid), sama seperti Ruang Kelas:
--   saklar monetisasi NYALA -> hanya akses Full yang lolos (admin selalu lolos).
--   saklar monetisasi MATI  -> semua pengguna login lolos.
-- Keamanan:
-- - Semua tabel isi tanpa policy: hanya terbaca/tertulis lewat RPC security definer di bawah.
-- - Klien biasa tidak pernah menerima user_id penulis; hanya nama, 'mine', dan 'is_admin'.
-- - Realtime hanya menyiarkan chat_pulse (penghitung, tanpa isi). Klien lalu memanggil chat_fetch, yang
--   memeriksa akses lagi. Jadi pengguna tanpa Premium tidak bisa menyadap isi chat lewat Realtime.
-- Umur pesan: chat dikosongkan tiap pukul 00.00 WIB (chat_purge, dipanggil saat chat dibaca/ditulis, tanpa cron).
-- Moderasi: hapus (penulis/admin), lapor, sembunyikan penulis (per pengguna), bisukan (admin).
-- Galat: 'premium_required' atau 'chat:<kode>'.
-- Idempoten.
-- STATUS: DITERAPKAN 2026-12-27 ke proyek iokhdhqnpslpwsxspvaj atas persetujuan pemilik (migrasi 'group_chat').
-- ============================================================================

-- --------------------------------------------------------------------------- Tabel

create table if not exists public.chat_messages (
  id         bigint generated always as identity primary key,
  user_id    uuid        not null references auth.users (id) on delete cascade,
  name       text        not null check (char_length(name) between 1 and 30),
  body       text        not null check (char_length(body) between 1 and 500),
  reply_to   bigint      references public.chat_messages (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_user_idx on public.chat_messages (user_id, created_at desc);
create index if not exists chat_messages_created_idx on public.chat_messages (created_at);
create index if not exists chat_messages_reply_idx on public.chat_messages (reply_to) where reply_to is not null;

create table if not exists public.chat_reads (
  user_id uuid   primary key references auth.users (id) on delete cascade,
  last_id bigint not null default 0
);

create table if not exists public.chat_blocks (
  user_id    uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  primary key (user_id, blocked_id)
);

create table if not exists public.chat_mutes (
  user_id uuid        primary key references auth.users (id) on delete cascade,
  name    text        not null,
  until   timestamptz not null
);

-- Isi pesan disalin supaya laporan tetap terbaca walau penulis menghapus pesannya.
create table if not exists public.chat_reports (
  message_id  bigint      not null,
  reporter_id uuid        not null references auth.users (id) on delete cascade,
  author_id   uuid        not null references auth.users (id) on delete cascade,
  author_name text        not null,
  body        text        not null,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  primary key (message_id, reporter_id)
);

create table if not exists public.chat_pulse (
  id  smallint primary key default 1 check (id = 1),
  rev bigint   not null default 0
);
insert into public.chat_pulse (id) values (1) on conflict (id) do nothing;

alter table public.chat_messages enable row level security;
alter table public.chat_reads    enable row level security;
alter table public.chat_blocks   enable row level security;
alter table public.chat_mutes    enable row level security;
alter table public.chat_reports  enable row level security;
alter table public.chat_pulse    enable row level security;
revoke all on public.chat_messages, public.chat_reads, public.chat_blocks, public.chat_mutes, public.chat_reports, public.chat_pulse
  from public, anon, authenticated;
grant select on public.chat_pulse to authenticated;
drop policy if exists chat_pulse_select on public.chat_pulse;
create policy chat_pulse_select on public.chat_pulse for select to authenticated using (true);

create or replace function public.chat_bump_pulse()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update chat_pulse set rev = rev + 1 where id = 1;
  return null;
end;
$$;
revoke all on function public.chat_bump_pulse() from public, anon, authenticated;
drop trigger if exists chat_messages_pulse on public.chat_messages;
create trigger chat_messages_pulse after insert or delete on public.chat_messages
  for each statement execute function public.chat_bump_pulse();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_pulse') then
    alter publication supabase_realtime add table public.chat_pulse;
  end if;
end $$;

-- --------------------------------------------------------------------------- Gerbang

create or replace function public.chat_allowed(p_user uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if p_user is null then return false; end if;
  if not monetization_public() then return true; end if;
  if exists (select 1 from admins where user_id = p_user) then return true; end if;
  return coalesce(entitlement_for(p_user)->>'access_tier', 'basic') = 'full';
end;
$$;
revoke all on function public.chat_allowed(uuid) from public, anon, authenticated;

create or replace function public.chat_require_uid()
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'chat:not_authenticated' using errcode = '42501'; end if;
  if not chat_allowed(v_uid) then raise exception 'premium_required' using errcode = '42501'; end if;
  return v_uid;
end;
$$;
revoke all on function public.chat_require_uid() from public, anon, authenticated;

create or replace function public.chat_require_admin()
returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'chat:forbidden' using errcode = '42501'; end if;
  return auth.uid();
end;
$$;
revoke all on function public.chat_require_admin() from public, anon, authenticated;

-- --------------------------------------------------------------------------- Reset harian

create or replace function public.chat_day_start()
returns timestamptz language sql stable set search_path = public as $$
  select date_trunc('day', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta'
$$;
revoke all on function public.chat_day_start() from public, anon, authenticated;

-- Hapus pesan sebelum hari ini (WIB). Laporan terbuka tetap ada sampai admin menanganinya; yang selesai dibuang setelah 7 hari.
create or replace function public.chat_purge()
returns void language plpgsql security definer set search_path = public as $$
begin
  -- Cek dulu: DELETE tanpa baris pun memicu denyut, dan denyut memicu chat_fetch lagi di semua klien.
  if exists (select 1 from chat_messages where created_at < chat_day_start()) then
    delete from chat_messages where created_at < chat_day_start();
  end if;
  delete from chat_reports where resolved_at < now() - interval '7 days';
end;
$$;
revoke all on function public.chat_purge() from public, anon, authenticated;

-- --------------------------------------------------------------------------- Pemain

-- Lencana ubin. Tidak melempar untuk akun tanpa Premium.
create or replace function public.chat_status()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_last bigint;
  v_unread int := 0;
begin
  if not chat_allowed(v_uid) then return jsonb_build_object('allowed', false, 'unread', 0, 'reports', 0); end if;
  select last_id into v_last from chat_reads where user_id = v_uid;
  -- Belum pernah membuka chat: tanpa angka, supaya tidak langsung tampil 99+.
  if v_last is not null then
    select count(*) into v_unread from (
      select 1 from chat_messages m
       where m.id > v_last and m.user_id <> v_uid and m.created_at >= chat_day_start()
         and not exists (select 1 from chat_blocks b where b.user_id = v_uid and b.blocked_id = m.user_id)
       limit 100) t;
  end if;
  return jsonb_build_object('allowed', true, 'unread', v_unread,
    'reports', case when is_admin() then (select count(distinct message_id) from chat_reports where resolved_at is null) else 0 end);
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
                        and not exists (select 1 from chat_blocks b where b.user_id = v_uid and b.blocked_id = r.user_id))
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

create or replace function public.chat_send(p_body text, p_name text default null, p_reply_to bigint default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := chat_require_uid();
  v_body text := btrim(regexp_replace(replace(coalesce(p_body, ''), E'\r', ''), E'\n{3,}', E'\n\n', 'g'), E' \n\t');
  v_name text := btrim(left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 30));
  v_id   bigint;
begin
  if v_body = '' then raise exception 'chat:empty'; end if;
  if char_length(v_body) > 500 then raise exception 'chat:too_long'; end if;
  if v_name = '' then v_name := 'Pelajar'; end if;
  perform chat_purge();
  -- Kunci per pengguna supaya batas kecepatan tidak bisa dilewati dengan permintaan paralel.
  perform pg_advisory_xact_lock(hashtext('chat_send'), hashtext(v_uid::text));
  if exists (select 1 from chat_mutes where user_id = v_uid and until > now()) then raise exception 'chat:muted'; end if;
  if (select count(*) from chat_messages where user_id = v_uid and created_at > now() - interval '10 seconds') >= 5
     or (select count(*) from chat_messages where user_id = v_uid and created_at > now() - interval '5 minutes') >= 40 then
    raise exception 'chat:too_fast';
  end if;
  insert into chat_messages (user_id, name, body, reply_to)
  values (v_uid, v_name, v_body, (select id from chat_messages where id = p_reply_to))
  returning id into v_id;
  return v_id;
end;
$$;

-- Penulis boleh menghapus pesannya sendiri walau aksesnya sudah habis.
create or replace function public.chat_delete(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'chat:not_authenticated' using errcode = '42501'; end if;
  delete from chat_messages where id = p_id and (user_id = v_uid or is_admin());
  if not found then raise exception 'chat:not_found'; end if;
end;
$$;

create or replace function public.chat_report(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := chat_require_uid();
  v_m   chat_messages;
begin
  select * into v_m from chat_messages where id = p_id;
  if v_m.id is null or v_m.user_id = v_uid then raise exception 'chat:not_found'; end if;
  if (select count(*) from chat_reports where reporter_id = v_uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'chat:too_fast';
  end if;
  insert into chat_reports (message_id, reporter_id, author_id, author_name, body)
  values (v_m.id, v_uid, v_m.user_id, v_m.name, v_m.body)
  on conflict (message_id, reporter_id) do nothing;
end;
$$;

-- Sembunyikan semua pesan penulis pesan p_id, hanya untuk pemanggil.
create or replace function public.chat_block(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := chat_require_uid();
  v_author uuid;
begin
  select user_id into v_author from chat_messages where id = p_id;
  if v_author is null or v_author = v_uid then raise exception 'chat:not_found'; end if;
  if exists (select 1 from admins where user_id = v_author) then raise exception 'chat:is_admin'; end if;
  insert into chat_blocks (user_id, blocked_id) values (v_uid, v_author) on conflict do nothing;
end;
$$;

create or replace function public.chat_unblock_all()
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from chat_blocks where user_id = chat_require_uid();
end;
$$;

-- --------------------------------------------------------------------------- Admin

create or replace function public.chat_admin_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform chat_require_admin();
  return jsonb_build_object(
    'reports', (select coalesce(jsonb_agg(to_jsonb(t) order by t.last_at desc), '[]'::jsonb) from (
        select r.message_id, r.author_id, min(r.author_name) as author_name, min(r.body) as body,
               count(*) as count, max(r.created_at) as last_at,
               exists (select 1 from chat_messages m where m.id = r.message_id) as message_exists
          from chat_reports r where r.resolved_at is null
         group by r.message_id, r.author_id order by max(r.created_at) desc limit 100) t),
    'mutes', (select coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'name', name, 'until', until) order by until), '[]'::jsonb)
                from chat_mutes where until > now()));
end;
$$;

create or replace function public.chat_admin_resolve(p_message bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform chat_require_admin();
  update chat_reports set resolved_at = now() where message_id = p_message and resolved_at is null;
end;
$$;

-- p_hours = 0 membuka bisuan; maksimal 720 jam (30 hari).
create or replace function public.chat_admin_mute(p_user uuid, p_name text, p_hours int)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform chat_require_admin();
  if coalesce(p_hours, 0) <= 0 then
    delete from chat_mutes where user_id = p_user;
    return;
  end if;
  if exists (select 1 from admins where user_id = p_user) then raise exception 'chat:is_admin'; end if;
  insert into chat_mutes (user_id, name, until)
  values (p_user, left(coalesce(nullif(btrim(p_name), ''), 'Pelajar'), 30), now() + make_interval(hours => least(p_hours, 720)))
  on conflict (user_id) do update set name = excluded.name, until = excluded.until;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'chat_status()', 'chat_fetch(bigint)', 'chat_send(text, text, bigint)', 'chat_delete(bigint)', 'chat_report(bigint)',
    'chat_block(bigint)', 'chat_unblock_all()', 'chat_admin_overview()', 'chat_admin_resolve(bigint)', 'chat_admin_mute(uuid, text, int)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
