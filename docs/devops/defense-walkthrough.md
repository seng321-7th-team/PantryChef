# DevOps Walkthrough for the Defense

**Sprint:** Sprint 4 (Final)
**Task:** S4-35 ([Issue #276](https://github.com/seng321-7th-team/PantryChef/issues/276))
**Owner:** Emre Boz (DevOps and CI/CD)
**Reviewer:** Tuğçe Çevik

What to show the jury about Docker, CI with the automated tests, and SonarQube, in about six minutes. The order of the whole presentation is in the jury runbook (S4-12).

## 1. Before the presentation

In this order, on the demo computer:

1. Check out the release. If the demo uses the Final data, create `.env` first as in the README steps "Final demo and test data" (`POSTGRES_DB=pantrychef_s4_jury_demo`). If the jury runbook (S4-12) uses its own Compose project, for example `-p pantrychef-jury`, also put `COMPOSE_PROJECT_NAME=pantrychef-jury` in `.env`, so the commands below work on that project without `-p`.
2. Build the images from the release: `docker compose build`. Otherwise an image from an earlier start could be shown.
3. Prepare the data. With the Final data, follow the rest of the README steps; they include the first start, and existing volumes of that project have to be removed first with `docker compose down -v` (this deletes the data). Without the Final data, just start the system: `docker compose up -d --wait`. If `.env` sets `DEMO_SEED_PASSWORD`, the demo password is that value and not a generated one.
4. Take a backup, now that the data is there: `docker compose run --rm backup`.
5. Open these tabs: the last CI run on `develop` with its summary page, one merged pull request, SonarQube Cloud.

## 2. Docker: one command (about 2 minutes)

| Show | Say |
|---|---|
| `docker compose up -d` | This one command builds and starts everything. Only Docker is needed, a `.env` file is optional |
| `docker compose ps` | Three containers are healthy: `web` (nginx and the React build), `api` (NestJS), `db` (PostgreSQL 18) |
| `docker compose exec api cat secrets/demo_seed_password`, then sign in as `demo_manager` at `http://localhost` | The first start generated this password. No real password is in the repository |
| `docker compose down`, `docker compose up -d`, then reload the page | The data is still there, because it is in a volume and not in the container |

How the start works:

1. `setup` writes the passwords and the signing key to the `secrets` volume and exits.
2. `db` starts and reports healthy when it accepts connections.
3. `api` applies the open migrations, loads the demo data if there are no users yet, and only then answers on `/v1/health`.
4. `web` starts last. nginx serves the app and forwards `/v1` to the API, so the browser needs only one address.

Files: [`docker-compose.yml`](../../docker-compose.yml), [`backend/Dockerfile`](../../backend/Dockerfile), [`frontend/Dockerfile`](../../frontend/Dockerfile)

## 3. CI: every pull request is tested (about 2 minutes)

Show the CI run and its summary page with the coverage, integration test and E2E tables. Each report can be downloaded at the bottom of the run (Artifacts).

| Check | What it proves | Required to merge |
|---|---|---|
| OpenAPI lint | The API contract is valid | Yes |
| Frontend build and test | Lint, tests, at least 50% line coverage, build | Yes |
| Backend build and test | Lint, type check, build, tests with a real PostgreSQL, at least 50% line coverage, also from unit tests alone. Integration test report | Yes |
| Docker Compose check | The one-command start works on a clean machine, nginx and the API do not run as root, the data survives a restart, backup and restore work | No |
| E2E tests (chromium), E2E tests (firefox) | The main user flows work in a real browser against the real system: nginx, API and PostgreSQL in Docker, no mocks, fresh containers for each browser. HTML report, and a trace for each failed test | No |
| SonarQube analysis | The code is analyzed together with the test coverage | No |
| Docs link check | No broken links between the documents | No |

`develop` and `main` accept changes only through a pull request with the required checks and one approval. A pull request into `develop` must also be up to date with `develop`, so two changes that pass alone cannot break it together. Force pushes and deleting these branches are blocked.

Files: [`ci.yml`](../../.github/workflows/ci.yml), [`git-workflow.md`](../git-workflow.md)

## 4. SonarQube: quality and technical debt (about 1 minute)

Show the [project page](https://sonarcloud.io/project/overview?id=seng321-7th-team_PantryChef) and compare it with the baseline in [`sonarqube.md`](sonarqube.md#5-baseline). Explain the gate (`Sonar way`, agreed with QA): new code needs rating A, reviewed security hotspots, at least 80% coverage and at most 3% duplicated lines. On pull requests it is advisory. The release candidate needs a passed gate or a written exception that QA reviewed. The final numbers and the exceptions are in the technical debt report (S4-33, [#274](https://github.com/seng321-7th-team/PantryChef/issues/274)).

## 5. Backup and recovery (about 30 seconds)

Show the file in `backups/` and explain the restore: the script loads the backup into a second database and swaps the two only if that worked. A damaged file therefore never replaces good data. Steps and measured times: [`backup-restore.md`](backup-restore.md).

## 6. Likely questions

| Question | Answer |
|---|---|
| Why Docker Compose and not Kubernetes? | One restaurant, one machine and three containers. Compose gives one command, health checks and automatic restart. Kubernetes would add work without a benefit here |
| Where are the secrets? | Generated on the first start and kept in a Docker volume. The API gets them as read-only files. CI uses throwaway values for its own containers |
| What happens if a container crashes? | Docker starts it again (`restart: unless-stopped`). In the trial the system answered again after at most about 6 seconds |
| How do database changes reach a running system? | The API applies new migrations before it accepts requests. CI checks that every migration file was applied |
| Why is unit coverage measured separately? | The 50% requirement is for unit tests. The combined number also contains integration tests and would hide a low unit coverage |
| Why are the Docker, E2E and Sonar checks not required? | They depend on image downloads, a real 20-second polling wait and an external service. A failure there is looked at before the merge, but a slow runner should not block everyone |
| How do you stop two pull requests from breaking `develop` together? | A branch that is behind `develop` cannot be merged. It has to take the latest `develop` and pass the checks again |
| Are the E2E tests real? | Yes. CI starts the same `docker compose` as the demo with its own database (`pantrychef_s4_e2e`), loads the Final test data and runs Playwright in Chromium and Firefox over HTTP |
| How is CI itself protected? | Every GitHub Action is pinned to a commit, `npm ci --ignore-scripts` runs no install scripts, and CI has no stored password: SonarQube uses a short-lived GitHub identity token |
| Why SonarQube Cloud? | The jury and the team can open the results without an account, and every pull request gets a result |
| How do you avoid "works on my machine"? | Exact versions of Node.js, PostgreSQL and nginx. CI fails if the Dockerfiles or CI use another Node.js or PostgreSQL version |

## 7. My pull requests

| Topic | Pull requests |
|---|---|
| Docker | [#122](https://github.com/seng321-7th-team/PantryChef/pull/122) local database, [#171](https://github.com/seng321-7th-team/PantryChef/pull/171) `api` and `web` containers, [#278](https://github.com/seng321-7th-team/PantryChef/pull/278) one-command start, [#326](https://github.com/seng321-7th-team/PantryChef/pull/326) Final demo and test data steps |
| CI | [#121](https://github.com/seng321-7th-team/PantryChef/pull/121) frontend job, [#159](https://github.com/seng321-7th-team/PantryChef/pull/159) backend job with PostgreSQL, [#137](https://github.com/seng321-7th-team/PantryChef/pull/137) coverage gates, [#295](https://github.com/seng321-7th-team/PantryChef/pull/295) unit-only coverage, [#315](https://github.com/seng321-7th-team/PantryChef/pull/315) integration test report, [#330](https://github.com/seng321-7th-team/PantryChef/pull/330) E2E job, [#333](https://github.com/seng321-7th-team/PantryChef/pull/333) pinned actions and container user check |
| SonarQube | [#284](https://github.com/seng321-7th-team/PantryChef/pull/284) analysis in CI, [#308](https://github.com/seng321-7th-team/PantryChef/pull/308) baseline, [#316](https://github.com/seng321-7th-team/PantryChef/pull/316) fixes for the CI and Docker findings, [#329](https://github.com/seng321-7th-team/PantryChef/pull/329) agreed gate |
| Backup and recovery | [#307](https://github.com/seng321-7th-team/PantryChef/pull/307), [#314](https://github.com/seng321-7th-team/PantryChef/pull/314) |
| Backend | [#161](https://github.com/seng321-7th-team/PantryChef/pull/161) recipe versions, [#162](https://github.com/seng321-7th-team/PantryChef/pull/162) stock adjustments, [#188](https://github.com/seng321-7th-team/PantryChef/pull/188) and [#206](https://github.com/seng321-7th-team/PantryChef/pull/206) endpoints, [#313](https://github.com/seng321-7th-team/PantryChef/pull/313) stock movement names and units |
