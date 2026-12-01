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
"${PSQL[@]}" -f "$ROOT/supabase/migrations/20261201_classroom.sql"
"${PSQL[@]}" -f "$ROOT/supabase/migrations/20261201_classroom.sql"   # idempoten
"${PSQL[@]}" -f "$ROOT/supabase/tests/classroom_test.sql"
echo "classroom db tests: OK"
