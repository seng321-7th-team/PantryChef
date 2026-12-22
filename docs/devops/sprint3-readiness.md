# Sprint 3 CI/CD and Docker Readiness

**Sprint:** Sprint 2
**Task:** S2-27 ([Issue #35](https://github.com/seng321-7th-team/PantryChef/issues/35))
**Owner:** Emre Boz (DevOps and CI/CD)
**Reviewer:** Ayşe Dural
**Status:** Ready for review. The stack and deployment follow the architecture decisions (S2-16, `docs/architecture/architecture-decisions.md`, PR #64): React, NestJS (TypeScript) and PostgreSQL (ADR-001), Docker Compose with versions pinned in Sprint 3 (ADR-011).

## 1. Goal

In Sprint 3 the team delivers the first working MVP. On the DevOps side this means a GitHub Actions pipeline that builds and tests the code and blocks merges when unit test coverage is under 50%. Docker images, `docker-compose`, SonarQube and the technical debt report follow in the final stage. This document lists what we already have, what we will add and what can go wrong, so Sprint 3 can start without setup delays.

## 2. What we already have

| Item | Status |
|---|---|
| `main` and `develop` protected by rulesets: PR, 1 approval, no force push, no deletion | Active |
| Required check `OpenAPI lint` (Redocly) on every PR | Active |
| Required check `Frontend build and test` (lint, unit tests, build) on every PR | Active since S3-28 (job added in PR #121) |
| Required check `Backend build and test` (lint, build, unit and PostgreSQL integration tests, API start) on every PR | Active since S3-28 (job added in PR #159) |
| `Docs link check` on every PR (not required) | Added by S2-26 (PR #32) |
| `develop`: a PR branch must be up to date with `develop` before merging | Active since S4-32 (Final) |
| `sprint-*`, `final-*` and `v*` tags protected | Active (`final-*` since the Final sprint) |
| Every GitHub Action in `ci.yml` pinned to a full commit SHA | Done (S4-30 PR #316, S4-32) |
| Secret scanning and push protection | Enabled |
| `.gitignore` ignores `.env` files but keeps `.env.example` | Done |

## 3. Planned pipeline

| Job | Runs on | What it does | Required check |
|---|---|---|---|
| OpenAPI lint | Every PR | Already exists | Yes |
| Docs link check | Every PR | Already exists | No |
| Backend build and test | Every PR | `npm ci`, ESLint, type check (`npm run typecheck`, tests included), `npm run build` and Jest tests in `backend/` (the PostgreSQL integration tests run too, through `TEST_DATABASE_URL`), then starts the API against a PostgreSQL 18 service container (migrations run on start) and waits for `GET /v1/health` to return 200 | Yes (S3-26 PR #159, required in S3-28) |
| Backend coverage gate | Every PR | Step in `Backend build and test`: `npm run test:cov` (unit and PostgreSQL integration tests); fails if line coverage of `backend/src` is under 50% | Yes, as part of `Backend build and test` (S3-27, PR #137) |
| Backend unit-only coverage gate | Every PR | Step in `Backend build and test`: `npm run test:unit:cov` (only the specs in `backend/src`, no database); fails if line coverage of `backend/src` is under 50%. Report: `backend-unit-coverage` artifact | Yes, as part of `Backend build and test` (S4-32) |
| Frontend build and test | Every PR | `npm ci`, ESLint, Vitest unit tests and `npm run build` in `frontend/` | Yes (S3-26 PR #121, required in S3-28) |
| Frontend coverage gate | Every PR | Step in the job above: Vitest `--coverage` (v8); fails if line coverage of `frontend/src` is under 50% | Yes, as part of `Frontend build and test` (S3-27) |
| Integration tests | Every PR | Part of `Backend build and test`: the Jest suites that need a database run against its PostgreSQL 18 service container through `TEST_DATABASE_URL`, each in its own schema. The step `npm run test:integration` runs only these suites; the job fails if none of them ran or if the report is missing or not a valid JUnit report (`.github/scripts/junit-summary.mjs`: well-formed XML, counts that are whole numbers, add up and match the test cases, tested in the step before). A test file that cannot run is in the report as a failed test (`reportTestSuiteErrors`). Report: `integration-test-report` artifact (JUnit XML and a readable table) | Yes, with the backend job (S3-26, report since S4-32) |
| Docker Compose check | Every PR | Builds and starts the system with `docker compose up` and no `.env`, checks that every migration was applied, calls `/v1/health` and the web app through nginx and signs in as `demo_manager`, and checks that nginx and the API do not run as root. Then it runs the seed again, restarts the containers, restores a database backup ([`backup-restore.md`](backup-restore.md)), starts once more with values from `.env` and repeats the sign-in | No (S3-29, PRs #122, #171) |
| E2E tests (chromium, firefox) | Every PR | The Playwright suite in `frontend/e2e` (S4-24) against the real system: `docker compose up` with the `pantrychef_s4_e2e` database, the Final E2E data loaded from the runner as in the README, then one browser per job on fresh containers. Report: `e2e-report-<browser>` artifact (JUnit XML, table, HTML report, traces of failed tests), checked with `junit-summary.mjs` like the integration report; the job also fails without the HTML report | No (S4-32). Advisory like the Docker Compose check: it pulls images and has a real-clock polling test, so a slow runner can fail it without a code change |
| Docker image build | Tags | Builds the images that the demo runs | Final |
| SonarQube analysis | Every PR | Code smells, duplication, technical debt and coverage on SonarQube Cloud, see [`sonarqube.md`](sonarqube.md) | No (S4-30) |

New jobs become required only after they pass once on `develop`. Otherwise every open PR would be blocked by a job that cannot pass yet. The OpenAPI lint job worked the same way in Sprint 1: it skipped until `api/openapi.yaml` existed.

**Tools.** Both sides are TypeScript on Node.js (ADR-001), so CI uses one toolchain:

| Part | Build and test | Coverage | Lint |
|---|---|---|---|
| Backend (NestJS) | npm, Jest (the NestJS default test runner) | Jest coverage with `coverageThreshold` set to 50% lines | ESLint |
| Frontend (React) | npm, Vitest | Vitest coverage (v8) with `coverage.thresholds.lines` set to 50% in `vite.config.ts` | ESLint |

On both sides the gate is a threshold in the test config (`coverageThreshold` in the backend Jest config, `coverage.thresholds` in `frontend/vite.config.ts`), so the test command fails by itself when coverage drops. CI only adds a summary table to the job page and uploads the HTML report as an artifact.

The frontend gate is active since S3-27. It counts every file under `frontend/src` except tests and `src/test/`, so the mock services and sample data are included for now. The backend gate is active since S3-27 too. It counts every file under `backend/src` except tests, including `main.ts` and the modules, and the PostgreSQL integration tests count towards it. The final scope and metric come from S3-23.

**Why integration tests need a real database.** Order creation and "start preparation" use row locks and `CHECK` constraints (ADR-004). Mocks or an in-memory database cannot show that two parallel orders for the last portion behave correctly. These tests run against the same PostgreSQL image tag as `docker-compose.yml`.

## 4. Docker plan

| File | Purpose |
|---|---|
| `backend/Dockerfile` | Multi-stage build: `npm ci` and `npm run build`, then a small Node.js runtime image with production dependencies only, running as a non-root user |
| `frontend/Dockerfile` | Builds the React app to static files, then serves them with nginx, which also forwards `/v1` to the backend |
| `docker-compose.yml` | `web`, `api` and `db` (PostgreSQL) with a named volume, the same three containers as ADR-011. A one-time `setup` service generates missing passwords, and the API loads the demo data (S3-11) on the first start |
| `.env.example` | Every variable the containers need, with dummy values |

Two backend jobs run inside the `api` container, so no extra container is needed:

- Database migrations run when the `api` container starts, before its health check reports ready. The migration tool comes with the ORM choice in the Sprint 3 skeleton (ADR-001).
- The cleanup of idempotency records older than 24 hours (ADR-005) runs as a scheduled task in the backend.

The runtime parts, ports and infrastructure requirements are described in `docs/architecture/infrastructure-requirements.md` (S2-23).

## 5. Versions

ADR-011 pins the versions once, in the Sprint 3 project skeleton. They are recorded here when that PR is merged.

| What | Rule (ADR-011) | Pinned in | Version |
|---|---|---|---|
| Node.js | Active LTS at the start of Sprint 3 | `.nvmrc`, read by CI (`actions/setup-node`) and used as the base image tag in both Dockerfiles | 26.14.0 (ADR-012, `.nvmrc`) |
| PostgreSQL | A major version still supported by the PostgreSQL project, exact image tag | `docker-compose.yml` and the CI service container; the `Docker Compose check` job fails if the two tags differ | 18.7 (`postgres:18.7`, S3-29) |
| npm packages | Exact versions from the lock file | `package-lock.json` in `backend/` and `frontend/`, installed with `npm ci` | Sprint 3 |
| nginx | A current stable release | `frontend/Dockerfile` (web container) | 1.30.8 (`nginx:1.30.8-alpine3.24`, S3-29) |
| GitHub Actions | A full commit SHA, the version in a comment | `.github/workflows/ci.yml` | `actions/checkout` v7.0.1, `actions/setup-node` v7.2.0, `actions/upload-artifact` v7.0.2, `actions/download-artifact` v8.0.2 and the SonarQube and lychee actions (S4-32) |
| Base images | Exact tags, the same Alpine release for all | `backend/Dockerfile`, `frontend/Dockerfile` | `node:26.14.0-alpine3.24` (build and api), `nginx:1.30.8-alpine3.24` (web) |

Keeping the Node.js version in one file means CI and Docker cannot drift apart.

## 6. Steps for Sprint 3

1. Agree on the folder layout with Ayşe and Tuğçe: `backend/` and `frontend/` at the repo root.
2. Add `.nvmrc`, `.env.example` and a `docker-compose.yml` with only the database, so everyone can run PostgreSQL locally from day one. Fill in section 5.
3. Add the backend build and unit test job. Make it required after the first green run.
4. Add the coverage threshold and the 50% gate.
5. Add the frontend build and lint job.
6. Add the integration test job with a PostgreSQL service container.
7. Write the Dockerfiles and complete `docker-compose.yml` with seed data.
8. Test `docker compose up` on at least two team laptops.

## 7. Risks

| Risk | Effect | What we do |
|---|---|---|
| Versions or the ORM are picked late in Sprint 3 | The pipeline and Dockerfiles wait for them | Pin them in the first skeleton PR (step 2); section 5 already lists where each version goes |
| A new required check is added before the code exists | All PRs are blocked | Make a job required only after its first green run on `develop` |
| Coverage stays under 50% near the deadline | The gate blocks merges at the last moment | Write tests together with each feature; Beyzanur follows coverage every week |
| Locking logic passes unit tests but fails on a real database | Stock errors show up only in the demo | Integration tests on a PostgreSQL service container (section 3) |
| Integration tests fail randomly because the database is not ready | Red CI without a real bug | Use a health check on the PostgreSQL service and keep unit tests separate |
| A secret is committed | Leaked password or JWT key | `.env` is ignored, CI uses GitHub Secrets, push protection is on |
| Docker behaves differently on team laptops (Windows line endings, Docker Desktop) | "Works on my machine" problems in the demo | `.gitattributes` already normalizes line endings; test on two laptops (step 8) |
| Reviews are slow | PRs wait for approval, as in the Sprint 1 release night | The rule stays at 1 approval, but we request at least two reviewers on each PR so one absent person does not block it. Reviews within 24 hours. |

## 8. Open decisions

| Decision | Owner |
|---|---|
| ORM and migration tool | Ayşe, in the Sprint 3 skeleton |
| Coverage scope for the 50% gate: folders, metric, whether mock and sample files count. For now `frontend/src` and `backend/src` with line coverage (S3-27) | Beyzanur (S3-23), Emre |
| SonarQube: SonarCloud (free for public repos) or a local SonarQube container. Decided in S4-30: SonarQube Cloud, see [`sonarqube.md`](sonarqube.md) | Emre |
