-- ============================================================================
-- Klaim "sudah bayar" boleh diajukan untuk pesanan yang sudah dibatalkan.
--   Kasus nyata (SQ-DE5232): pemain membayar QRIS lalu menekan "Batalkan pesanan". Pesanan berstatus
--   cancelled tidak bisa diklaim (order_not_claimable) dan tidak dicocokkan otomatis, sehingga uang masuk
--   tetapi donasi tidak tercatat. Kini pemain bisa melampirkan bukti bayar; pesanan kembali ke 'claimed'
--   untuk diverifikasi admin. Bukti bayar tetap wajib (proof_required), jadi pembatalan tidak bisa
--   dipakai untuk mengklaim tanpa membayar.
--   Bila nominal uniknya sudah dipakai pesanan terbuka lain, klaim ditolak dengan amount_in_use agar notifikasi
--   pembayaran tidak pernah cocok dengan dua pesanan; pemain bisa mengulang setelah pesanan lain itu selesai.
-- Idempoten.
-- ============================================================================

create or replace function public.submit_payment_claim(p_order_id uuid, p_paid_at timestamptz, p_proof_path text default null)
returns public.payment_orders
language plpgsql security definer set search_path = public as $$
declare
  v_order payment_orders;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if p_proof_path is not null and p_proof_path not like auth.uid()::text || '/%' then
    raise exception 'invalid_proof_path';
  end if;
  -- Bukti bayar wajib (baru atau yang sudah terunggah sebelumnya) agar tidak ada klaim sebelum benar-benar membayar.
  if p_proof_path is null and not exists (
    select 1 from payment_orders where id = p_order_id and user_id = auth.uid() and proof_path is not null
  ) then
    raise exception 'proof_required';
  end if;
  begin
    update payment_orders
       set status = 'claimed',
           paid_at_reported = coalesce(p_paid_at, now()),
           proof_path = coalesce(p_proof_path, proof_path)
     where id = p_order_id and user_id = auth.uid() and status in ('pending', 'claimed', 'expired', 'cancelled')
    returning * into v_order;
  exception when unique_violation then
    -- Nominal pesanan batal dilepas dan bisa sudah dipakai pesanan terbuka lain (payment_orders_open_amount_uidx).
    raise exception 'amount_in_use';
  end;
  if v_order.id is null then raise exception 'order_not_claimable'; end if;

  -- Surat tidak boleh menggagalkan klaim.
  begin
    perform mail_send_processing_letter(
      v_order.user_id, v_order.id, v_order.order_code, v_order.tier_code, v_order.amount_idr, v_order.as_gift
    );
  exception when others then
    raise warning 'processing letter failed for order %: %', v_order.id, sqlerrm;
  end;
  return v_order;
end;
$$;
