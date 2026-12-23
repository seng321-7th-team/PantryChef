#!/bin/bash
# Clean-machine, restart, recovery and backup trial for S4-35 (#276), in an empty Docker engine:
#   docker run -d --privileged --name trial docker:29-dind
#   docker exec trial apk add -q bash curl jq coreutils
#   docker cp scripts/trials/clean-machine.sh trial:/trial.sh
#   docker exec trial bash /trial.sh <commit>
#   docker rm -f -v trial
set -euo pipefail
SHA=$1; B=http://localhost
say() { echo "[$(date -u +%T)] $*"; }
ok() { say "PASS $*"; }
die() { say "FAIL $*"; docker compose ps -a || true; docker compose logs --tail 30 || true; exit 1; }
now() { date +%s.%N; }
took() { awk -v a="$1" -v b="$(now)" 'BEGIN{printf "%.1f s", b-a}'; }
say "engine $(docker version -f '{{.Server.Version}}'), compose $(docker compose version --short), images $(docker images -q | wc -l), volumes $(docker volume ls -q | wc -l), containers $(docker ps -aq | wc -l)"
git clone -q https://github.com/seng321-7th-team/PantryChef.git /work; cd /work; git checkout -q "$SHA"
[ "$(git rev-parse HEAD)" = "$SHA" ] || die "wrong commit"
[ -z "$(git status --porcelain)" ] && [ ! -e .env ] && ok "clean clone at $SHA, no .env" || die "clean clone at $SHA, no .env"
sql() { docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "$1"' sh "$1"; }
sum() { docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' | grep -vE '^\\(un)?restrict ' | sha256sum | cut -c1-16; }
login() { jq -n --arg p "$PW" --arg u "$1" '{username:$u,password:$p}' | curl -fsS "$B/v1/auth/login" -H 'Content-Type: application/json' -d @- | jq -er .accessToken; }
req() { # token method path body
  curl -sS -o /tmp/r -w '%{http_code}' -X "$2" "$B/v1$3" -H "Authorization: Bearer $1" -H "Idempotency-Key: $(cat /proc/sys/kernel/random/uuid)" -H 'Content-Type: application/json' -d "$4"; }
expect() { [ "$1" = "$2" ] || die "$3: HTTP $1 instead of $2: $(cat /tmp/r)"; }
healthy() { local t; t=$(now); for _ in $(seq 1 240); do
    [ "$(curl -s -m 2 -o /dev/null -w '%{http_code}' $B/v1/health)" = 200 ] && { took "$t"; return; }; sleep 0.5; done; return 1; }

t=$(now); docker compose up -d > /tmp/up.log 2>&1 || { tail -40 /tmp/up.log; die "docker compose up -d"; }
a=$(took "$t"); healthy > /dev/null || die "no health answer"; ok "docker compose up -d: command $a, first 200 on /v1/health after $(took "$t")"
docker compose up -d --wait >/dev/null 2>&1; docker compose ps --format '{{.Service}} {{.Status}}'
PW=$(docker compose exec -T api cat secrets/demo_seed_password)
curl -fsS $B/ | grep -q '<div id="root"></div>' && ok "web app answers over http" || die "web app answers over http"
M=$(login demo_manager); W=$(login demo_waiter); C=$(login demo_chef); ok "manager, waiter and chef sign in"
diff <(find backend/src/database/migrations -name '*.ts' -exec basename {} .ts \; | sort) <(sql 'select name from kysely_migration' | sort) && ok "all migrations applied" || die "all migrations applied"

ING=$(curl -fsS $B/v1/inventory -H "Authorization: Bearer $M" | jq -er '.items[]|select(.ingredientName=="Tomato").ingredientId')
MENU=$(curl -fsS $B/v1/menu-items -H "Authorization: Bearer $W" | jq -er '.items[0].id // .items[0].menuItemId')
expect "$(req "$M" POST /inventory/adjustments "{\"ingredientId\":\"$ING\",\"quantityDelta\":50000,\"reason\":\"INITIAL_STOCK\"}")" 201 "opening stock"
for i in $(seq 1 12); do
  expect "$(req "$W" POST /orders "{\"tableLabel\":\"T$i\",\"items\":[{\"menuItemId\":\"$MENU\",\"quantity\":1}]}")" 201 "order $i"
  O=$(jq -er '.id // .orderId' /tmp/r)
  [ $((i % 4)) = 0 ] && expect "$(req "$W" PATCH "/orders/$O/status" '{"status":"CANCELLED"}')" 200 "cancel $i"
  [ $((i % 4)) = 1 ] || [ $((i % 4)) = 2 ] && expect "$(req "$C" PATCH "/orders/$O/status" '{"status":"PREPARING"}')" 200 "prepare $i"
  [ $((i % 4)) = 1 ] && expect "$(req "$C" PATCH "/orders/$O/status" '{"status":"READY"}')" 200 "ready $i"
done
counts() { sql "select 'orders '||(select string_agg(status||'='||n, ' ' order by status) from (select status, count(*) n from orders group by 1) x)||', stock movements '||(select count(*) from stock_movements)||', audit '||(select count(*) from audit_logs)||', users '||(select count(*) from users)"; }
ok "test data through the API: $(counts)"; BASE=$(sum); say "data checksum $BASE"
same() { local s; s=$(sum); [ "$s" = "$BASE" ] || die "$1: data changed, checksum $s"; ok "$1: same data"; }

t=$(now); docker compose restart >/dev/null 2>&1; healthy >/dev/null; same "docker compose restart ($(took "$t"))"
t=$(now); docker compose down >/dev/null 2>&1; docker compose up -d >/dev/null 2>&1; healthy >/dev/null; same "containers removed and created again with down and up ($(took "$t"))"
[ "$(docker compose exec -T api cat secrets/demo_seed_password)" = "$PW" ] && curl -fsS $B/v1/inventory -H "Authorization: Bearer $M" >/dev/null && ok "password and an earlier sign-in still valid" || die "password and an earlier sign-in still valid"

for s in api db web; do
  id=$(docker compose ps -q $s); n=$(docker inspect -f '{{.RestartCount}}' "$id"); kill -9 "$(docker inspect -f '{{.State.Pid}}' "$id")"
  t=$(now); until [ "$(docker inspect -f '{{.RestartCount}}' "$id")" -gt "$n" ]; do sleep 0.1; done
  healthy >/dev/null || die "$s did not recover"; same "$s killed, restarted by Docker, health 200 after $(took "$t")"
done

t=$(now); docker compose run --rm -T backup 2>/dev/null || die "backup"; ok "backup in $(took "$t")"; F=$(ls backups)
sql 'truncate users, ingredients cascade' >/dev/null; [ "$(sql 'select count(*) from orders')" = 0 ] || die "data not deleted"
t=$(now); docker compose run --rm -T backup restore "$F" 2>/dev/null || die "restore"; docker compose restart api >/dev/null 2>&1; healthy >/dev/null; same "all data deleted, then restored in $(took "$t") with the API restart"
head -c 20000 "backups/$F" > backups/damaged.dump
docker compose run --rm -T backup restore damaged.dump >/dev/null 2>&1 && die "damaged file accepted"; same "damaged backup refused"
t=$(now); docker compose down -v >/dev/null 2>&1; docker compose up -d >/dev/null 2>&1; healthy >/dev/null
docker compose run --rm -T backup restore "$F" 2>/dev/null || die "restore"; docker compose restart api >/dev/null 2>&1; healthy >/dev/null; same "volumes deleted, new start and restore in $(took "$t")"
M=$(login demo_manager); expect "$(req "$M" GET /inventory '')" 200 "inventory after the restore"; ok "sign-in with the password from the backup"
say "DONE"
