-- Klaim pesanan yang dibatalkan (20261218_claim_cancelled_orders.sql, 20261226_claim_amount_in_use.sql). Jalankan lewat run_local.sh.
\set ON_ERROR_STOP 1
begin;
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, true) $$;
create or replace function pg_temp.check(c boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'CHECK FAILED: %', msg; end if; raise notice 'ok: %', msg; end $$;

do $$
declare
  a constant text := '00000000-0000-0000-0000-00000000000a';
  b constant text := '00000000-0000-0000-0000-00000000000b';
  v_a payment_orders; v_b payment_orders; v_r payment_orders; v_err text;
begin
  perform pg_temp.as_user(a);
  v_a := create_payment_order('monthly', 17000, false);
  perform cancel_payment_order(v_a.id);

  v_err := null;
  begin perform submit_payment_claim(v_a.id, now(), null); exception when others then v_err := sqlerrm; end;
  perform pg_temp.check(v_err = 'proof_required', 'pesanan batal tanpa bukti ditolak');

  -- Pembeli lain mendapat nominal yang baru dilepas.
  perform pg_temp.as_user(b);
  v_b := create_payment_order('monthly', 17000, false);
  perform pg_temp.check(v_b.amount_idr = v_a.amount_idr, 'nominal pesanan batal dipakai ulang');

  v_err := null;
  begin perform submit_payment_claim(v_a.id, now(), b || '/x.png'); exception when others then v_err := sqlerrm; end;
  perform pg_temp.check(v_err = 'order_not_claimable', 'pengguna lain tidak bisa mengklaim');

  perform pg_temp.as_user(a);
  v_err := null;
  begin perform submit_payment_claim(v_a.id, now(), a || '/x.png'); exception when others then v_err := sqlerrm; end;
  perform pg_temp.check(v_err = 'amount_in_use', 'nominal masih dipakai: ditolak dengan kode jelas');

  perform pg_temp.as_user(b);
  perform cancel_payment_order(v_b.id);
  perform pg_temp.as_user(a);
  v_r := submit_payment_claim(v_a.id, now(), a || '/x.png');
  perform pg_temp.check(v_r.status = 'claimed' and v_r.proof_path = a || '/x.png', 'pesanan batal berbukti menjadi claimed');
end $$;
rollback;
