# PantryChef Infrastructure and Deployment Requirements

**Sprint:** Sprint 2
**Task:** S2-23 ([Issue #29](https://github.com/seng321-7th-team/PantryChef/issues/29))
**Owner:** Emre Boz (DevOps and CI/CD)
**Reviewer:** Ayşe Dural
**Status:** Merged (PR #36). Sections 3, 5 and 7 updated for the Final release in S4-35 ([#276](https://github.com/seng321-7th-team/PantryChef/issues/276)); sections 2, 4 and 6 in S4-19 ([#291](https://github.com/seng321-7th-team/PantryChef/issues/291)). The stack and versions follow the architecture decisions (S2-16, `docs/architecture/architecture-decisions.md`, PR #64).

## 1. Purpose

This document describes where and how PantryChef runs: the runtime parts, the environments, the infrastructure requirements and the CI/CD flow. It is the deployment side of the architecture. The C4 diagrams (S2-12, S2-13, S2-34) show what the system is made of; this document shows how those parts are started, configured and kept running.

## 2. Runtime components

| Component | What it does | Notes |
|---|---|---|
| Web frontend | Browser app for Waiter, Chef and Restaurant Manager | React with TypeScript (ADR-001). Built to static files and served by the `web` container. |
| Backend API | Implements [`api/openapi.yaml`](../../api/openapi.yaml) under `/v1`, checks JWT tokens and roles | NestJS with TypeScript on Node.js LTS (ADR-001), one process organised as a modular monolith (ADR-002). Listens on port 8080 in local development (see `servers` in the OpenAPI file). |
| Database | Stores orders, reservations, stock, recipes, users and audit records | PostgreSQL (ADR-001). A supported major version is pinned in Sprint 3 (ADR-011). |
| Reverse proxy | Serves the frontend and forwards `/v1` requests to the backend | nginx in the `web` container, so the browser only talks to one address. Plain HTTP forwarding is enough: the kitchen board polls `GET /v1/orders` every 15 to 30 seconds (team decision, ADR-010), so no WebSocket settings are needed. |

The three containers `web`, `api` and `db` are the same as the containers in the C4 container diagram (S2-13): Web Application, REST API and Database. `docker-compose.yml` also has a one-time `setup` service. It writes the passwords and the signing key to the `secrets` volume before `db` starts and then exits, so it is not part of the running system. The `backup` service (profile `backup`) is not started by `docker compose up` either: `docker compose run --rm backup` writes a backup and `docker compose run --rm backup restore <file>` restores one (IR-08).

## 3. Environments

| Environment | Used for | How it starts | Data |
|---|---|---|---|
| Local | Development on each laptop | `docker compose up` | Seed data, can be reset any time |
| CI | Checks on every pull request | GitHub Actions (`.github/workflows/ci.yml`) | A PostgreSQL service for the integration tests and fresh Compose containers for the Docker Compose check and each E2E job, all deleted after the run |
| Demo | Sprint demos and the final presentation | `docker compose up` on the demo machine, from the tagged release | Seed data plus demo data, backed up before each demo |

The plan for the Final jury demo is one team computer with Docker and the browser on the same computer (`http://localhost`), as in the S4-12 jury runbook ([#268](https://github.com/seng321-7th-team/PantryChef/issues/268)). The demo computer is confirmed at the rehearsal. No cloud VM is planned, so there is no public host (IR-10).

## 4. Deployment view

UML deployment view of the Docker Compose setup (ADR-011), drawn from `docker-compose.yml` and the two Dockerfiles (S4-19, #291). The Mermaid source below renders on GitHub. The draw.io source is [`deployment-view.drawio`](deployment-view.drawio); the PNG copy for the submission, [`deployment-view.png`](deployment-view.png), is exported from it.

```mermaid
flowchart LR
    user["«device»<br/>Browser<br/>(Waiter, Chef, Manager)"]
    subgraph host["«execution environment» Docker host (laptop or demo VM), Compose project pantrychef"]
        setup["«container» setup<br/>postgres:18.7, no network<br/>runs once before db, then exits:<br/>writes the passwords and the signing key"]
        web["«container» web<br/>nginx:1.30.8-alpine3.24, user nginx<br/>React build + reverse proxy for /v1<br/>port 80, the only port open to other devices"]
        api["«container» api<br/>node:26.14.0-alpine3.24, user node<br/>NestJS REST API /v1; migrations at start-up<br/>port 8080 on 127.0.0.1"]
        db[("«container» db<br/>postgres:18.7<br/>port 5432 on 127.0.0.1")]
        backup["«container» backup<br/>postgres:18.7, profile backup<br/>docker compose run --rm backup [restore file]<br/>scripts/db-backup.sh"]
        vol[("«volume» pgdata")]
        sec[("«volume» secrets")]
        bak[("«host folder» ./backups")]
    end
    gha["GitHub Actions (ci.yml)<br/>lint, test, build;<br/>integration tests with their own JUnit report;<br/>E2E: one job per browser (chromium, firefox)<br/>on fresh containers, a report each;<br/>runs on its own runner, pushes no images"]

    user -->|"HTTP"| web
    web -->|"/v1 requests to api:8080"| api
    api -->|"SQL"| db
    backup -->|"pg_dump / pg_restore"| db
    db --- vol
    backup --- bak
    setup -->|"writes"| sec
    sec -.->|"read-only: database_url, jwt_secret, demo_seed_password"| api
    sec -.->|"read-only: postgres_password"| db
    sec -.->|"read-only: postgres_password"| backup
```

Start order: `setup` must finish successfully before `db` starts; `api` starts when `db` is healthy (`pg_isready`), and `web` when `api` is healthy (`GET /v1/health`). `backup` waits for a healthy `db` and keeps its files in the host folder `./backups`, so they survive `docker compose down -v`. `web`, `api` and `db` run in UTC (IR-11).

## 5. Infrastructure requirements

| ID | Requirement | Related |
|---|---|---|
| IR-01 | The whole system starts with one command (`docker compose up`) on a clean machine that only has Docker installed. | Final demo |
| IR-02 | Seed data is loaded on the first start: at least one user per role (Waiter, Chef, Manager, Waiter with `ORDER_LATE_CANCEL`), sample ingredients and recipes. | Demo, testing |
| IR-03 | Database data is kept in a named Docker volume, so restarting or rebuilding containers does not delete it. | Persistence |
| IR-04 | All configuration comes from environment variables. The repo has a `.env.example` with every variable and no real values. `.env` is already ignored by `.gitignore`. | Security |
| IR-05 | Secrets (database password, JWT signing key) are never committed. With Docker Compose, the `setup` service generates the missing ones into the `secrets` volume on the first start. CI uses test-only values written in `ci.yml` or generated in the job, and no repository secrets; SonarQube Cloud signs in without a token (OIDC). Secret scanning and push protection are enabled on the repo. | Security |
| IR-06 | Only the `web` port can be reached from other devices. The backend and database ports are published only on `127.0.0.1`, for tools on the same machine. | Security |
| IR-07 | Each container has a Docker health check, so CI and `docker compose` can wait until the system is ready. The backend check uses the existing `GET /v1/health` endpoint from `api/openapi.yaml`, which also reports the database connection. | Availability |
| IR-08 | A backup script dumps the database with `pg_dump`. The restore steps are written down and tried at least once before the final demo. A backup is taken before every demo. Steps and trials: [`backup-restore.md`](../devops/backup-restore.md). | Backup |
| IR-09 | Containers write logs to standard output. Business audit records (late cancellations, stock adjustments) stay in the database, as defined in the API. | Traceability |
| IR-10 | Local and demo runs may use HTTP. If the system is put on a public host, HTTPS is required, because JWT tokens are sent in request headers. | Security |
| IR-11 | All containers use UTC. Timestamps in the database are stored with time zone, so audit records show the correct time. | Traceability |
| IR-12 | The demo runs the images built from the release tag (`final-v1.0.0` for the Final), not from a local working copy. | Release |

The measurable performance, security and backup targets are NFR-01, NFR-02, NFR-15, NFR-16 and NFR-17 in [`non-functional-requirements.md`](../non-functional-requirements.md) (agreed in S2-25).

## 6. CI/CD flow

**Now (Final, [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)):**

1. A feature branch is opened from `develop` for one issue (see [`docs/git-workflow.md`](../git-workflow.md)).
2. The pull request runs `OpenAPI lint`, `Frontend build and test` and `Backend build and test` (required), and `SonarQube analysis`, `Docs link check`, `Docker Compose check`, `E2E tests (chromium)` and `E2E tests (firefox)` (not required).
3. After one approval it is merged into `develop`. Since 2026-12-20 the branch must also be up to date with `develop` before the merge.
4. At the end of the sprint a release PR merges `develop` into `main`, and the `sprint-N` tag and GitHub release are created.

**Test reports (S4-32):**

- `Backend build and test` runs the PostgreSQL integration tests (`test/integration`) as a step of their own with a separate JUnit report: a table in the job summary and the artifact `integration-test-report` (#315). The summary and the artifact are also made when an integration test fails.
- The E2E job runs once per browser (chromium, firefox), each on fresh Compose containers with the Final E2E data. Each writes its own table to the job summary and uploads `e2e-report-<browser>`: JUnit XML, the HTML report, and traces and screenshots of failed tests (#330).
- A missing, empty or invalid JUnit report fails the job (`.github/scripts/junit-summary.mjs`).

The Sprint 2 plan (S2-27, `docs/devops/sprint3-readiness.md`) is in place in these jobs: build, unit tests and the 50% line coverage gate (frontend and backend), the Docker images with `docker-compose.yml`, and SonarQube.

## 7. Open decisions

| Decision | Status | Owner |
|---|---|---|
| Final demo host: team laptop or cloud VM | Planned: one team computer with Docker, browser on the same computer (section 3). To be confirmed at the rehearsal (S4-12) | Emre, Bilgesu |
| Exact Node.js and PostgreSQL versions | Decided: Node.js 26.14.0 (`.nvmrc`) and `postgres:18.7` (ADR-012, PR #149; PR #220) | Emre, Ayşe |

## 8. Related work

- S2-16 Architecture decisions (Ayşe, PR #64)
- S2-13 C4 container diagram (Ayşe, PR #62)
- S2-24 Technical review of the C4 container diagram ([Issue #33](https://github.com/seng321-7th-team/PantryChef/issues/33))
- S2-25 Performance, security and backup NFR support ([Issue #34](https://github.com/seng321-7th-team/PantryChef/issues/34))
- S2-27 Sprint 3 CI/CD and Docker readiness ([Issue #35](https://github.com/seng321-7th-team/PantryChef/issues/35))
