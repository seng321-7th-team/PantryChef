#!/bin/bash
# Upgrade trial for S4-35 (#276): sprint-3 with data, then <commit> on the same volumes.
# Runs like clean-machine.sh, after it or in its own empty engine.
set -euo pipefail
SHA=$1; B=http://localhost
(cd /work && docker compose down -v >/dev/null 2>&1) || true
rm -rf /up; git clone -q https://github.com/seng321-7th-team/PantryChef.git /up; cd /up; git checkout -q sprint-3
say() { echo "[$(date -u +%T)] $*"; }; ok() { say "PASS $*"; }; die() { say "FAIL $*"; docker compose logs --tail 40 api; exit 1; }
PW=$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n')
sed -e "s/change-me-local-only/$PW/" -e "s/^JWT_SECRET=.*/JWT_SECRET=$(head -c 48 /dev/urandom | od -An -v -tx1 | tr -d ' \n')/" -e "s/^DEMO_SEED_PASSWORD=.*/DEMO_SEED_PASSWORD=$PW/" .env.example > .env
sql() { docker compose exec -T db psql -U pantrychef -d pantrychef -tAc "$1"; }
login() { curl -fsS $B/v1/auth/login -H 'Content-Type: application/json' -d "{\"username\":\"$1\",\"password\":\"$PW\"}" | jq -er .accessToken; }
req() { local c; c=$(curl -sS -o /tmp/r -w '%{http_code}' -X "$2" "$B/v1$3" -H "Authorization: Bearer $1" -H "Idempotency-Key: $(cat /proc/sys/kernel/random/uuid)" -H 'Content-Type: application/json' -d "$4"); [ "$c" = "$5" ] || die "$2 $3: HTTP $c $(cat /tmp/r)"; }
docker compose up -d --build --wait >/tmp/old.log 2>&1 || { tail -30 /tmp/old.log; die "sprint-3 start"; }
docker compose exec -T api npm run seed >/dev/null; ok "sprint-3 ($(git rev-parse --short HEAD)) running"
M=$(login demo_manager); W=$(login demo_waiter); C=$(login demo_chef)
ING=$(curl -fsS $B/v1/inventory -H "Authorization: Bearer $M" | jq -er '.items[]|select(.ingredientName=="Tomato").ingredientId')
MENU=$(curl -fsS $B/v1/menu-items -H "Authorization: Bearer $W" | jq -er '.items[0].id // .items[0].menuItemId')
req "$M" POST /inventory/adjustments "{\"ingredientId\":\"$ING\",\"quantityDelta\":50000,\"reason\":\"INITIAL_STOCK\"}" 201
for i in 1 2 3 4 5 6 7 8; do
  req "$W" POST /orders "{\"tableLabel\":\"T$i\",\"items\":[{\"menuItemId\":\"$MENU\",\"quantity\":1}]}" 201; O=$(jq -er '.id // .orderId' /tmp/r)
  case $((i % 4)) in 0) req "$W" PATCH "/orders/$O/status" '{"status":"CANCELLED"}' 200;; 1) req "$C" PATCH "/orders/$O/status" '{"status":"PREPARING"}' 200; req "$C" PATCH "/orders/$O/status" '{"status":"READY"}' 200;; 2) req "$C" PATCH "/orders/$O/status" '{"status":"PREPARING"}' 200;; esac
done
# One line per table: rows and a checksum of the columns that sprint-3 has
sql "select format('select %L, count(*), coalesce(md5(string_agg(x::text, chr(10) order by x::text)), %L) from (select %s from %I) x', table_name, '-', string_agg(quote_ident(column_name), ',' order by ordinal_position), table_name) from information_schema.columns where table_schema='public' and table_name not like 'kysely%' group by table_name order by table_name" > /tmp/q
[ "$(wc -l < /tmp/q)" -ge 10 ] || die "tables not found"
snap() { while read -r q; do sql "$q" < /dev/null; done < /tmp/q; }
snap > /tmp/before; cat /tmp/before; ok "test data in sprint-3"
git checkout -q "$SHA"; docker compose up -d --build --wait >/tmp/new.log 2>&1 || { tail -30 /tmp/new.log; die "start after the upgrade"; }
snap > /tmp/after; diff /tmp/before /tmp/after || die "data changed"; ok "upgraded to $(git rev-parse --short HEAD): $(wc -l < /tmp/after) tables, same rows and values in all sprint-3 columns"
sql 'select name from kysely_migration order by 1' | tail -2
[ "$(sql 'select count(*) from stock_movements where unit_snapshot is null')" = 0 ] && ok "unit_snapshot filled for the old movements" || die "unit_snapshot"
M=$(login demo_manager); req "$M" GET /inventory/movements '' 200; req "$M" GET /orders '' 200
W=$(login demo_waiter); req "$W" POST /orders "{\"tableLabel\":\"N1\",\"items\":[{\"menuItemId\":\"$MENU\",\"quantity\":1}]}" 201; ok "sign-in, reads and a new order after the upgrade"
docker compose down -v >/dev/null 2>&1; say "DONE"
