-- Tiruan minimal monetisasi untuk uji lokal (BUKAN untuk proyek live; di live fungsi aslinya sudah ada,
-- lihat 20261113_monetization_flag.sql). Cukup untuk gerbang Premium Ruang Kelas:
--   app_flags.monetization_public + user_subscriptions (lifetime = Full) + entitlement_for().
create table if not exists public.app_flags (
  key text primary key, enabled boolean not null default false, updated_at timestamptz not null default now()
);
insert into public.app_flags (key, enabled) values ('monetization_public', false) on conflict (key) do nothing;
create table if not exists public.user_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  tier_code text not null, starts_at timestamptz not null default now(), expires_at timestamptz
);
create or replace function public.monetization_public() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select enabled from app_flags where key = 'monetization_public'), false);
$$;
create or replace function public.entitlement_for(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('access_tier', case when exists (
    select 1 from user_subscriptions where user_id = p_user
      and (tier_code = 'lifetime' and expires_at is null or tier_code = 'full' and expires_at + interval '3 days' > now())
  ) then 'full' else 'basic' end);
$$;
revoke all on function public.monetization_public() from public, anon, authenticated;
revoke all on function public.entitlement_for(uuid) from public, anon, authenticated;
