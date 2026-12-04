-- ============================================================================
-- Ruang Kelas khusus akun Premium (akses Full), untuk guru DAN siswa.
--
-- Semua RPC kelas memanggil classroom_require_uid(), jadi gerbangnya cukup di sana:
--   saklar monetisasi NYALA  -> hanya akses Full (entitlement_for(...).access_tier = 'full') yang lolos.
--   saklar monetisasi MATI   -> semua pengguna login lolos (sama seperti Deck AI / Imersi).
-- Pengecualian: leave_class tetap bisa dipakai tanpa Premium supaya siswa yang masa aksesnya habis
-- tetap bisa keluar kelas (dan datanya terhapus). Data kelas tidak dihapus saat akses habis;
-- semuanya terbuka lagi begitu Premium aktif.
-- Klien mengenali pesan 'premium_required' dan membuka modal Upgrade.
-- Idempoten.
-- ============================================================================

create or replace function public.classroom_has_premium(p_user uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if not public.monetization_public() then return true; end if;
  return coalesce(public.entitlement_for(p_user)->>'access_tier', 'basic') = 'full';
end;
$$;
revoke all on function public.classroom_has_premium(uuid) from public, anon, authenticated;

create or replace function public.classroom_require_uid()
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Harus login untuk memakai fitur Kelas.' using errcode = '42501';
  end if;
  if not public.classroom_has_premium(v_uid) then
    raise exception 'premium_required' using errcode = '42501',
      hint = 'Ruang Kelas khusus akun Premium (akses Full).';
  end if;
  return v_uid;
end;
$$;
revoke all on function public.classroom_require_uid() from public, anon, authenticated;

create or replace function public.leave_class(p_class uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Harus login untuk memakai fitur Kelas.' using errcode = '42501';
  end if;
  perform public.classroom_purge_member(p_class, v_uid);
end;
$$;
revoke all on function public.leave_class(uuid) from public, anon;
grant execute on function public.leave_class(uuid) to authenticated;
