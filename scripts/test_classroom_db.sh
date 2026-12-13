#!/usr/bin/env bash
# Uji migrasi Ruang Kelas di PostgreSQL lokal sementara (tidak menyentuh Supabase).
# Pakai: bash scripts/test_classroom_db.sh   (butuh PostgreSQL 15+ terpasang; dijalankan sebagai root memakai user postgres)
set -euo pipefail
export PGOPTIONS="--client-min-messages=warning"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"   # classroom_test.sql membaca supabase/tests/classroom_grading_cases.json relatif ke sini
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
WORK="$(mktemp -d)"; chmod 777 "$WORK"
RUN=(); [ "$(id -u)" = 0 ] && RUN=(runuser -u postgres --)
cleanup() { "${RUN[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT
"${RUN[@]}" "$PGBIN/initdb" -D "$WORK/data" -U postgres -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
"${RUN[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -o "-k $WORK -p 54329 -c listen_addresses=''" -l "$WORK/log" -w start >/dev/null
export PGCLIENTENCODING=UTF8
PSQL=("${RUN[@]}" "$PGBIN/psql" -h "$WORK" -p 54329 -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X -t -o /dev/null)
"${PSQL[@]}" -f "$ROOT/supabase/tests/supabase_shim.sql"
"${PSQL[@]}" -f "$ROOT/supabase/tests/monetization_stub.sql"
"${PSQL[@]}" -f "$ROOT/supabase/migrations/20261201_classroom.sql"
"${PSQL[@]}" -f "$ROOT/supabase/migrations/20261201_classroom.sql"   # idempoten
"${PSQL[@]}" -f "$ROOT/supabase/migrations/20261202_classroom_custom.sql"
"${PSQL[@]}" -f "$ROOT/supabase/migrations/20261202_classroom_custom.sql"   # idempoten
"${PSQL[@]}" -f "$ROOT/supabase/migrations/20261203_classroom_student_items.sql"
"${PSQL[@]}" -f "$ROOT/supabase/migrations/20261203_classroom_student_items.sql"   # idempoten
"${PSQL[@]}" -f "$ROOT/supabase/migrations/20261204_classroom_checklist.sql"
"${PSQL[@]}" -f "$ROOT/supabase/migrations/20261204_classroom_checklist.sql"   # idempoten
"${PSQL[@]}" -f "$ROOT/supabase/migrations/20261205_classroom_premium.sql"
"${PSQL[@]}" -f "$ROOT/supabase/migrations/20261205_classroom_premium.sql"   # idempoten
"${PSQL[@]}" -f "$ROOT/supabase/migrations/20261207_classroom_cloze.sql"
"${PSQL[@]}" -f "$ROOT/supabase/migrations/20261207_classroom_cloze.sql"   # idempoten
"${PSQL[@]}" -f "$ROOT/supabase/tests/classroom_test.sql"
# Uji asap (dipakai saat deploy ke Supabase sungguhan) di database bersih: migrasi + uji + bersih, lalu rollback.
"${PSQL[@]}" -c "create database smoke"
PSQL_SMOKE=("${RUN[@]}" "$PGBIN/psql" -h "$WORK" -p 54329 -U postgres -d smoke -v ON_ERROR_STOP=1 -q -X -t -o /dev/null)
"${PSQL_SMOKE[@]}" -f "$ROOT/supabase/tests/supabase_shim.sql"
"${PSQL_SMOKE[@]}" -f "$ROOT/supabase/tests/monetization_stub.sql"
"${PSQL_SMOKE[@]}" -c "alter table auth.users add column if not exists aud text, add column if not exists role text, add column if not exists email text"
{ echo "begin;"; cat "$ROOT/supabase/migrations/20261201_classroom.sql" "$ROOT/supabase/migrations/20261202_classroom_custom.sql" "$ROOT/supabase/tests/classroom_live_smoke.sql" "$ROOT/supabase/tests/classroom_custom_live_smoke.sql" "$ROOT/supabase/migrations/20261203_classroom_student_items.sql" "$ROOT/supabase/tests/classroom_student_items_smoke.sql" "$ROOT/supabase/migrations/20261204_classroom_checklist.sql" "$ROOT/supabase/tests/classroom_checklist_smoke.sql" "$ROOT/supabase/migrations/20261205_classroom_premium.sql" "$ROOT/supabase/tests/classroom_premium_smoke.sql" "$ROOT/supabase/migrations/20261207_classroom_cloze.sql" "$ROOT/supabase/tests/classroom_cloze_smoke.sql"; echo "rollback;"; } > "$WORK/smoke.sql"
chmod 644 "$WORK/smoke.sql"
"${PSQL_SMOKE[@]}" -f "$WORK/smoke.sql"
echo "classroom db tests: OK"
