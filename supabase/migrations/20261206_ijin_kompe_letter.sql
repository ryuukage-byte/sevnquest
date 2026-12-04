-- ============================================================================
-- Toko pack diberi nama "Ijin Kompe": surat pembelian pass menyebut nama baru. Idempoten.
-- ============================================================================

create or replace function public.mail_send_pass_letter(p_user uuid, p_qty int, p_amount int, p_order uuid, p_auto boolean, p_note text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  v_body text;
  v_id uuid;
  v_balance int;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if p_user is null then return null; end if;
  perform mail_ensure_mailbox(p_user);
  select coalesce(nullif(btrim(player_name), ''), 'Petualang') into v_name from leaderboard where user_id = p_user::text;
  v_name := coalesce(v_name, 'Petualang');
  select coalesce((select balance from pass_wallets where user_id = p_user), 0) into v_balance;

  v_body := 'Halo ' || v_name || E',\n\n'
    || 'Pembelian ' || p_qty || ' Pack Pass (' || fmt_idr(p_amount) || ') sudah kami terima'
    || case when p_auto then ' dan terverifikasi otomatis' else '' end || '. '
    || 'Saldo pass-mu sekarang ' || v_balance || E'.\n\n'
    || 'Pakai pass di Ijin Kompe (Buku Saku) untuk membuka pack. Pack yang sudah dibuka menjadi milikmu selamanya.';
  if v_note is not null then
    v_body := 'Halo ' || v_name || E',\n\n' || left(v_note, 4000);
  end if;

  insert into letters (
    sender_id, from_admin, is_anonymous, sender_name, sender_address, recipient_id, to_admin,
    subject, body, category, stationery, priority, gift, gift_order_id
  ) values (
    null, true, false, 'Admin SevnQuest', 'SQ-PUSAT', p_user, false,
    left(p_qty || ' Pack Pass sudah masuk', 120), left(v_body, 5000), 'donation', 'kilat', 0,
    jsonb_build_object('kind', 'pass', 'amount', p_amount, 'auto', coalesce(p_auto, false), 'passes', p_qty, 'pass_balance', v_balance),
    p_order
  )
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.mail_send_pass_letter(uuid, int, int, uuid, boolean, text) from public, anon, authenticated;
