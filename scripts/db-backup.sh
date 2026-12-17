#!/usr/bin/env bash
# Database backup and restore (IR-08, NFR-16). Runs in the "backup" service of docker-compose.yml:
#   docker compose run --rm backup                  writes backups/pantrychef-<UTC time>.dump
#   docker compose run --rm backup restore <file>   replaces the data with that backup
# Steps and recovery cases: docs/devops/backup-restore.md
set -euo pipefail

export PGHOST=db PGUSER="$POSTGRES_USER" PGDATABASE=postgres
PGPASSWORD=$(cat /secrets/postgres_password)
export PGPASSWORD
# Hides "does not exist, skipping" from dropdb --if-exists, but not its errors.
export PGOPTIONS='--client-min-messages=warning'

current=$POSTGRES_DB
restored=${POSTGRES_DB}_restore
previous=${POSTGRES_DB}_before_restore

run_sql() {
  psql --no-psqlrc --quiet --tuples-only --no-align --output=/dev/null --set=ON_ERROR_STOP=1 \
    --set=current="$current" --set=restored="$restored" --set=previous="$previous"
}

create() {
  local name
  name=pantrychef-$(date -u +%Y%m%d-%H%M%S).dump
  # Written under another name first, so a failed dump never looks like a complete one.
  trap 'rm -f /backups/*.part' EXIT
  pg_dump --format=custom --dbname="$current" --file="/backups/$name.part"
  mv "/backups/$name.part" "/backups/$name"
  echo "Backup written to backups/$name ($(stat --format=%s "/backups/$name") bytes)"
}

# Runs after every restore, also after a failed one: no half-restored database stays behind,
# and the current one accepts connections again.
clean_up_restore() {
  dropdb --if-exists --force "$restored" || true
  echo 'ALTER DATABASE :"current" ALLOW_CONNECTIONS true;' | run_sql || true
}

restore() {
  local file
  # Tab completion on Windows gives .\backups\<file>.
  file=/backups/$(basename "${1//\\//}")
  if [ ! -f "$file" ]; then
    echo "backups/$(basename "$file") does not exist" >&2
    exit 1
  fi

  trap clean_up_restore EXIT

  # The backup goes into a separate database first. If it is damaged, the script stops here
  # and the current data stays as it is.
  dropdb --if-exists --force "$restored"
  createdb "$restored"
  pg_restore --exit-on-error --single-transaction --no-owner --dbname="$restored" "$file"

  # Then the two databases change names. The old one is kept until the next restore.
  dropdb --if-exists --force "$previous"
  run_sql <<'SQL'
ALTER DATABASE :"current" ALLOW_CONNECTIONS false;
SELECT pg_terminate_backend(pid, 5000) FROM pg_stat_activity WHERE datname = :'current';
BEGIN;
ALTER DATABASE :"current" RENAME TO :"previous";
ALTER DATABASE :"restored" RENAME TO :"current";
COMMIT;
ALTER DATABASE :"previous" ALLOW_CONNECTIONS true;
SQL
  echo "Restored backups/$(basename "$file"). The data from before is in the database $previous."
  echo "Now run: docker compose restart api"
}

case "${1:-create}" in
  create) create ;;
  restore)
    if [ $# -ne 2 ]; then
      echo "Usage: docker compose run --rm backup restore <file in backups/>" >&2
      exit 2
    fi
    restore "$2"
    ;;
  *)
    echo "Unknown command: $1 (use create or restore <file>)" >&2
    exit 2
    ;;
esac
