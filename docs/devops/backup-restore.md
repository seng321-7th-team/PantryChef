# Database Backup and Recovery

**Sprint:** Sprint 4 (Final)
**Task:** S4-35 ([Issue #276](https://github.com/seng321-7th-team/PantryChef/issues/276))
**Owner:** Emre Boz (DevOps and CI/CD)
**Reviewer:** Tuğçe Çevik
**Requirements:** IR-03, IR-08, NFR-16 (at most 24 hours of lost data, at most 30 minutes to restore)

The commands need only Docker and are the same on Windows, macOS and Linux. Run them in the repository folder.

## 1. Back up

```bash
docker compose run --rm backup
```

This writes `backups/pantrychef-<UTC date>-<time>.dump` with `pg_dump` while the system keeps running. The folder is ignored by git and is not deleted by `docker compose down -v`. The file contains all data, including the password hashes of the users, so do not share it.

Take a backup before every demo and before `docker compose down -v`. If the system runs for longer, take one at least every 24 hours and copy it to another disk.

The generated passwords are not in the backup. The demo accounts keep the password they had when the backup was taken, so write it down too: `docker compose exec api cat secrets/demo_seed_password`.

## 2. Restore

Take a new backup first (section 1), then restore the file you need from `backups/`:

```bash
docker compose run --rm backup restore pantrychef-20261215-125921.dump
docker compose restart api
```

The script [`db-backup.sh`](../../scripts/db-backup.sh) loads the file into a separate database first and then swaps the two. If the file is damaged, it stops with an error and the current data does not change.

The API restart applies newer migrations when the backup is from an older version.

### Undo a restore

The data from before the restore stays in the database `pantrychef_before_restore`. The next restore replaces it, so only the last restore can be undone this way:

```bash
docker compose stop api
docker compose exec db psql -U pantrychef -d postgres -1 -c "ALTER DATABASE pantrychef RENAME TO pantrychef_undone" -c "ALTER DATABASE pantrychef_before_restore RENAME TO pantrychef"
docker compose start api
docker compose exec db dropdb -U pantrychef pantrychef_undone
```

The last command deletes the data of the undone restore. With other values for `POSTGRES_USER` or `POSTGRES_DB` in `.env`, change the names in the commands.

## 3. Recovery cases

| Case | What to do |
|---|---|
| A container crashes | Nothing, Docker starts it again (`restart: unless-stopped`). Check with `docker compose ps` |
| A container was stopped or removed | `docker compose up -d` |
| Wrong or deleted data | Restore the last good backup (section 2) |
| The volumes are lost, or a new computer | Copy the file into `backups/`, run `docker compose up -d`, then restore (section 2). Sign in with the demo password from the time of the backup |

## 4. Trials

**Trial 1, 15 December 2026.** Windows 11, Docker Engine 29.10.1, Compose v5.8.1, Core i5-10300H, 16 GB RAM. New clone of the `feature/276-backup-restore` branch in its own Compose project, started without `.env`. Test data was entered through the API: 12 orders in different states, 19 stock movements, 3 audit entries. The data was compared with a checksum of a full `pg_dump` before and after.

| Step | Result |
|---|---|
| Backup | 2 s, 52 KB |
| All users and orders deleted, then restored while the API was running | Same data, 9 s including the API restart |
| Damaged file | Error, current data unchanged |
| `docker compose down -v`, new start and restore | Same data, 34 s for all steps |
| `api`, `db` and `web` killed one after the other | Each one was started again by Docker. `GET /v1/health` answered 200 after at most about 6 s. Same data |
| `docker compose restart`, then `down` and `up` | Same data |

**Trial 2, 23 December 2026, release candidate** `433090b5889fe8b30b52ea3088033ca9344c2582`. New, empty Docker engine (29.10.2, Compose 5.8.1, no images, volumes or containers) on the same Windows 11 PC, new clone, no `.env`. It is an empty engine, not a second computer. Script: [`clean-machine.sh`](../../scripts/trials/clean-machine.sh), with 12 orders and 22 stock movements entered through the API. Times are in UTC (Türkiye is UTC+3).

| Time (UTC) | Step | Result |
|---|---|---|
| 17:33:36 | Backup `pantrychef-20261223-173336.dump` | 2.2 s, 52.6 KB |
| 17:33:42 | All data deleted, then restored | Same data, 4.4 s including the API restart |
| 17:33:45 | Damaged file | Error, current data unchanged |
| 17:34:04 | `docker compose down -v`, new start and restore | Same data, 19.3 s for all steps |
| 17:34:05 | Sign-in with the password from the time of the backup | Works |

The time is the start of the backup, and the end of the other steps. "Same data" means the same checksum of a full `pg_dump`, as in trial 1. Some of the durations were measured while the upgrade trial was running on the same PC. The other results of this trial (first start, restarts, killed containers, upgrade from Sprint 3) are in [#276](https://github.com/seng321-7th-team/PantryChef/issues/276#issuecomment-8002578608).

**Compared with NFR-16:**

| Target | Trial 2 |
|---|---|
| Restore in at most 30 minutes | 4.4 s after deleted data, 19.3 s after lost volumes, with a small database |
| At most 24 hours of lost data | The backup was less than 15 seconds old when the data was deleted, and nothing was lost |

The second row shows that a restore brings back everything up to the backup. It does not show a daily backup: there is no automatic schedule, because the system does not run all the time. The 24 hours depend on taking the backups as described in section 1.

The `Docker Compose check` in CI repeats the backup and restore on every pull request.
