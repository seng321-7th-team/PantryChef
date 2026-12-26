# PantryChef

Restaurant inventory and order tracking system. BM 321 / SENG 321 Software Engineering project, Team 7.

PantryChef links customer orders to recipe-based ingredient reservations and stock usage, so waiters, chefs and the restaurant manager see the same order and inventory status.

## Team

| Member | GitHub | Role |
|---|---|---|
| Burcu Ücük | [@burcucuk5](https://github.com/burcucuk5) | Product Owner and Requirements Engineer |
| Bilgesu Nacak | [@BilgesuNacak](https://github.com/BilgesuNacak) | Scrum Master and Agile Process Coach |
| Ayşe Dural | [@ayseddurall](https://github.com/ayseddurall) | Lead Software Architect and Technical Lead |
| Beyzanur Alpay | [@beyzanuralpayy](https://github.com/beyzanuralpayy) | Quality Assurance and Test Automation Engineer |
| Emre Boz | [@emrboz](https://github.com/emrboz) | DevOps and CI/CD Infrastructure Engineer |
| Tuğçe Çevik | [@tucevik](https://github.com/tucevik) | Implementation and Integration Engineer |

Individual contributions are listed in [`CONTRIBUTIONS.md`](CONTRIBUTIONS.md).

## Final release

The Final release is the complete product: the Sprint 3 MVP with staff administration, the separate Orders screen for waiters, low stock counted over all ingredients, a start with one command, and automated integration and browser tests. All Final issues and pull requests are in the [Final milestone](https://github.com/seng321-7th-team/PantryChef/milestone/4).

| What | Where |
|---|---|
| Submitted version | Tag `final-v1.0.0`, [GitHub Release](https://github.com/seng321-7th-team/PantryChef/releases/tag/final-v1.0.0) with the source ZIP and the reports |
| How to run it | `docker compose up -d`, see [Run everything with Docker](#run-everything-with-docker). It runs locally, there is no public deployment |
| Architecture diagrams | [C4, UML, ER and deployment view](docs/architecture/README.md) |
| Integration and E2E test reports | Attached to the GitHub Release. Every [CI run](https://github.com/seng321-7th-team/PantryChef/actions/workflows/ci.yml?query=branch%3Adevelop) also keeps `integration-test-report`, `e2e-report-chromium` and `e2e-report-firefox` as artifacts |
| Coverage | Attached to the GitHub Release. CI fails below 50% line coverage for the frontend, the backend, and the backend unit tests alone |
| SonarQube and technical debt | Export attached to the GitHub Release, [project on SonarQube Cloud](https://sonarcloud.io/project/overview?id=seng321-7th-team_PantryChef), [setup, quality gate and baseline](docs/devops/sonarqube.md) |

| Deliverable | Owner | Location |
|---|---|---|
| Final scope and decision register | Burcu Ücük | [`sprint4-scope-decision-register.md`](docs/sprint4-scope-decision-register.md) |
| Requirements freeze and requirements traceability | Burcu Ücük | [`sprint4-requirements-freeze.md`](docs/sprint4-requirements-freeze.md), [`sprint4-requirements-traceability.md`](docs/testing/sprint4-requirements-traceability.md) |
| Manager and staff form quality | Burcu Ücük | [`sprint4-manager-staff-form-quality.md`](docs/ui-ux/sprint4-manager-staff-form-quality.md) |
| Product demo and defense content | Burcu Ücük | [`sprint4-product-demo-defense.md`](docs/sprint4-product-demo-defense.md) |
| UI and business rule acceptance | Burcu Ücük | [`sprint4-ui-business-rule-acceptance.md`](docs/ui-ux/sprint4-ui-business-rule-acceptance.md) |
| Final product acceptance, package authorization | Burcu Ücük | [#285](https://github.com/seng321-7th-team/PantryChef/issues/285), [#289](https://github.com/seng321-7th-team/PantryChef/issues/289) |
| Task register, RACI, dependency matrix and working agreement | Bilgesu Nacak | [`sprint4-task-register.md`](docs/sprint4-task-register.md), [`sprint4-raci.md`](docs/sprint4-raci.md), [`sprint4-dependency-matrix.md`](docs/sprint4-dependency-matrix.md), [`sprint4-working-agreement.md`](docs/sprint4-working-agreement.md) |
| Final demo and test data | Bilgesu Nacak | [`sprint4-demo-fixtures.md`](docs/sprint4-demo-fixtures.md), [`backend/src/seed/`](backend/src/seed) |
| Meeting notes, progress and blockers, jury demo runbook | Bilgesu Nacak | [`sprint4-meeting-notes.md`](docs/sprint4-meeting-notes.md), [`sprint4-progress-impediments.md`](docs/sprint4-progress-impediments.md), [`sprint4-jury-demo-runbook.md`](docs/sprint4-jury-demo-runbook.md) |
| Consistency and contribution audit, submission package | Bilgesu Nacak | [`sprint4-deliverables-consistency-review.md`](docs/sprint4-deliverables-consistency-review.md), [`CONTRIBUTIONS.md`](CONTRIBUTIONS.md), [`sprint4-submission.md`](docs/sprint4-submission.md) |
| OpenAPI contract v0.5.1 | Ayşe Dural | [`api/openapi.yaml`](api/openapi.yaml), [`api/README.md`](api/README.md) |
| Staff administration API and account checks on every request | Ayşe Dural | [`backend/src/users/`](backend/src/users), [`backend/src/auth/`](backend/src/auth) |
| API compatibility with the contract, shared validation and negative authorization tests | Ayşe Dural | [`backend/test/negative-authorization.spec.ts`](backend/test/negative-authorization.spec.ts), [`backend/src/common/`](backend/src/common) |
| Order lifecycle and idempotency hardening | Ayşe Dural | [`backend/src/orders/`](backend/src/orders), [`idempotency-cleanup-module.md`](docs/architecture/idempotency-cleanup-module.md) |
| C4, UML and ER diagrams, database schema and ADR-001 to ADR-014 | Ayşe Dural | [`docs/architecture/README.md`](docs/architecture/README.md), [`database-schema.md`](docs/architecture/database-schema.md), [`architecture-decisions.md`](docs/architecture/architecture-decisions.md) |
| Backend debt decisions and architecture defense | Ayşe Dural | [`backend-debt-register.md`](docs/architecture/backend-debt-register.md), [`architecture-defense.md`](docs/architecture/architecture-defense.md) |
| Final test plan and acceptance matrix | Beyzanur Alpay | [`final-test-plan.md`](docs/testing/final-test-plan.md), [`final-acceptance-matrix.md`](docs/testing/final-acceptance-matrix.md) |
| PostgreSQL integration regression | Beyzanur Alpay | [`final-integration-regression.md`](docs/testing/final-integration-regression.md), [`backend/test/integration/`](backend/test/integration) |
| Browser E2E tests with Playwright | Beyzanur Alpay | [`final-e2e-testing.md`](docs/testing/final-e2e-testing.md), [`frontend/e2e/`](frontend/e2e) |
| Performance verification | Beyzanur Alpay | [`final-performance-verification.md`](docs/testing/final-performance-verification.md), [`tests/performance/`](tests/performance) |
| Final test reports and traceability index | Beyzanur Alpay | [`final-test-reports.md`](docs/testing/final-test-reports.md) |
| Release candidate quality gate, QA defense | Beyzanur Alpay | [#301](https://github.com/seng321-7th-team/PantryChef/issues/301), [#303](https://github.com/seng321-7th-team/PantryChef/issues/303) |
| Start with one Docker Compose command | Emre Boz | [`docker-compose.yml`](docker-compose.yml), [Run everything with Docker](#run-everything-with-docker) |
| SonarQube analysis and export | Emre Boz | [`sonarqube.md`](docs/devops/sonarqube.md), [`sonar-report.mjs`](.github/scripts/sonar-report.mjs) |
| Ingredient name and unit in the stock history API, stable inventory order, recipe idempotency | Emre Boz | [`backend/src/inventory/`](backend/src/inventory), [`backend/src/catalog/recipes/`](backend/src/catalog/recipes) |
| CI: E2E job, integration report and unit-only coverage gate | Emre Boz | [`ci.yml`](.github/workflows/ci.yml) |
| Backup and restore, clean-machine and upgrade trials | Emre Boz | [`backup-restore.md`](docs/devops/backup-restore.md), [`scripts/trials/`](scripts/trials), results in [#276](https://github.com/seng321-7th-team/PantryChef/issues/276) |
| Infrastructure requirements and DevOps defense walkthrough | Emre Boz | [`infrastructure-requirements.md`](docs/architecture/infrastructure-requirements.md), [`defense-walkthrough.md`](docs/devops/defense-walkthrough.md) |
| Final release, tag and evidence assets | Emre Boz | [GitHub Release](https://github.com/seng321-7th-team/PantryChef/releases/tag/final-v1.0.0), [#275](https://github.com/seng321-7th-team/PantryChef/issues/275) |
| Waiter Orders screen and order retry | Tuğçe Çevik | [`frontend/src/features/waiter/`](frontend/src/features/waiter), [`frontend/src/features/orders/`](frontend/src/features/orders) |
| Low stock over all ingredients, stock history and Staff permissions screens | Tuğçe Çevik | [`frontend/src/features/manager/`](frontend/src/features/manager) |
| Real-stack integration, use over plain HTTP in the local network | Tuğçe Çevik | [`frontend/src/api/randomUuid.ts`](frontend/src/api/randomUuid.ts), [#259](https://github.com/seng321-7th-team/PantryChef/issues/259) |
| Frontend debt decisions | Tuğçe Çevik | [`frontend-debt-register.md`](docs/architecture/frontend-debt-register.md) |
| User guide and UI smoke record | Tuğçe Çevik | [`sprint4-user-guide-and-smoke-record.md`](docs/ui-ux/sprint4-user-guide-and-smoke-record.md) |
| Integration defense notes | Tuğçe Çevik | [`integration-defense-notes.md`](docs/ui-ux/integration-defense-notes.md) |

## Sprint 1 deliverables

| Deliverable | Owner | Location |
|---|---|---|
| Project proposal and license decision | Burcu Ücük | [`docs/project-proposal.md`](docs/project-proposal.md), [`LICENSE`](LICENSE) |
| System vision and boundary, with context and order state diagrams | Burcu Ücük | [`docs/system-vision.md`](docs/system-vision.md) |
| Initial product backlog | Burcu Ücük | [`docs/product-backlog.md`](docs/product-backlog.md) |
| OpenAPI draft | Ayşe Dural | [`api/openapi.yaml`](api/openapi.yaml) |
| Team roles and RACI matrix | Bilgesu Nacak | [`docs/team-roles-raci.md`](docs/team-roles-raci.md) |
| Meeting notes and decision log | Bilgesu Nacak | [`docs/sprint1-meeting-notes.md`](docs/sprint1-meeting-notes.md) |
| Sprint 1 task board | Bilgesu Nacak | [`docs/sprint1-task-board.md`](docs/sprint1-task-board.md) |
| Repository workflow (Git-Flow) | Bilgesu Nacak, Emre Boz | [`docs/git-workflow.md`](docs/git-workflow.md) |
| Repository setup, branch protection and CI | Emre Boz | `.github/`, repo rulesets |
| Individual contributions | All members | [`CONTRIBUTIONS.md`](CONTRIBUTIONS.md) |

Beyzanur Alpay (QA) and Tuğçe Çevik (implementation and integration) review the Sprint 1 documents. Test cases are planned for Sprint 2.

Each deliverable is added through its own issue and pull request.

## Sprint 2 deliverables

Sprint 2 covers the requirements and the architecture. The table below links to the Sprint 2 deliverables.

| Deliverable | Owner | Location |
|---|---|---|
| Software requirements specification (SRS) | Burcu Ücük | [`docs/srs.md`](docs/srs.md) |
| Refined product backlog, user stories and acceptance criteria | Burcu Ücük | [`docs/product-backlog.md`](docs/product-backlog.md) |
| Functional and non-functional requirements | Burcu Ücük | [`docs/non-functional-requirements.md`](docs/non-functional-requirements.md) |
| Test plan and test cases | Beyzanur Alpay | [`test-plan.md`](docs/testing/test-plan.md), [`test-cases.md`](docs/testing/test-cases.md) |
| Quality metrics and traceability matrix | Beyzanur Alpay | [`quality-metrics.md`](docs/testing/quality-metrics.md), [`traceability-matrix.md`](docs/testing/traceability-matrix.md) |
| Figma prototype links, screen exports and demo scenario | Tuğçe Çevik | [`figma-links.md`](docs/ui-ux/figma-links.md), [`ui-prototype.md`](docs/ui-ux/ui-prototype.md), [`demo-scenario.md`](docs/ui-ux/demo-scenario.md) |
| User-flow diagrams | Tuğçe Çevik | [`docs/ui-ux/user-flows.md`](docs/ui-ux/user-flows.md) |
| UI design and user story consistency review | Tuğçe Çevik | [`docs/ui-ux/ui-user-story-review.md`](docs/ui-ux/ui-user-story-review.md) |
| Frontend UI skeleton (React + TypeScript, mock data, stretch goal) | Tuğçe Çevik | [`frontend/README.md`](frontend/README.md) |
| C4 (context, container, component), UML (use case, sequence, state, class) and ER diagrams | Ayşe Dural | [`docs/architecture/README.md`](docs/architecture/README.md) |
| Database schema | Ayşe Dural | [`docs/architecture/database-schema.md`](docs/architecture/database-schema.md) |
| Architecture decision records (ADR-001 to ADR-011 in Sprint 2, now up to ADR-014) | Ayşe Dural | [`docs/architecture/architecture-decisions.md`](docs/architecture/architecture-decisions.md) |
| Architecture, SRS and OpenAPI consistency review | Ayşe Dural | [`docs/architecture/consistency-review.md`](docs/architecture/consistency-review.md) |
| OpenAPI contract (v0.2.1 in Sprint 2, now v0.5.1) | Ayşe Dural | [`api/openapi.yaml`](api/openapi.yaml) |
| Infrastructure and deployment requirements, deployment view | Emre Boz | [`infrastructure-requirements.md`](docs/architecture/infrastructure-requirements.md), [`deployment-view.png`](docs/architecture/deployment-view.png) |
| Sprint 3 CI/CD and Docker readiness | Emre Boz | [`docs/devops/sprint3-readiness.md`](docs/devops/sprint3-readiness.md) |
| Repository setup for Sprint 2 and docs link check | Emre Boz | [`.github/workflows/ci.yml`](.github/workflows/ci.yml) |
| Task board, RACI and meeting notes | Bilgesu Nacak | [`sprint2-task-board.md`](docs/sprint2-task-board.md), [`sprint2-raci.md`](docs/sprint2-raci.md), [`sprint2-meeting-notes.md`](docs/sprint2-meeting-notes.md) |
| Progress and impediment tracking | Bilgesu Nacak | [`docs/sprint2-progress-impediments.md`](docs/sprint2-progress-impediments.md) |
| Deliverables consistency review and retrospective agenda | Bilgesu Nacak | [`sprint2-deliverables-consistency-review.md`](docs/sprint2-deliverables-consistency-review.md), [`sprint2-review-retrospective-agenda.md`](docs/sprint2-review-retrospective-agenda.md) |
| Submission package | Bilgesu Nacak | [`docs/sprint2-submission.md`](docs/sprint2-submission.md) |

## Sprint 3 deliverables

Sprint 3 builds the first working version of the MVP. All Sprint 3 issues and pull requests are in the [Sprint 3 milestone](https://github.com/seng321-7th-team/PantryChef/milestone/3).

| What | Where |
|---|---|
| How to run the MVP | [Local development](#local-development), with Docker or with npm |
| CI pipeline | [`.github/workflows/ci.yml`](.github/workflows/ci.yml), [CI runs on `develop`](https://github.com/seng321-7th-team/PantryChef/actions/workflows/ci.yml?query=branch%3Adevelop) |
| Tests and coverage in CI | The `Backend build and test` and `Frontend build and test` jobs fail below 50% line coverage. Each run shows a coverage table in its summary and keeps the `backend-coverage` and `frontend-coverage` reports as artifacts. The backend number combines unit and PostgreSQL integration tests |
| Backend unit-only coverage | The release requirement of at least 50% line coverage from unit tests alone. It is measured separately on the `sprint-3` commit, and the report is attached to the GitHub Release. Scope and command: [`quality-metrics.md`](docs/testing/quality-metrics.md#coverage-scope-and-evidence) |
| Submitted version | Tag `sprint-3`, [GitHub Release](https://github.com/seng321-7th-team/PantryChef/releases/tag/sprint-3) |

| Deliverable | Owner | Location |
|---|---|---|
| Product backlog, SRS and non-functional requirements refined for Sprint 3 | Burcu Ücük | [`product-backlog.md`](docs/product-backlog.md), [`srs.md`](docs/srs.md), [`non-functional-requirements.md`](docs/non-functional-requirements.md) |
| Ingredient, recipe and stock adjustment form validation | Burcu Ücük | [`ingredientForm.ts`](frontend/src/features/manager/ingredientForm.ts), [`recipeForm.ts`](frontend/src/features/manager/recipeForm.ts), [`adjustmentForm.ts`](frontend/src/features/manager/adjustmentForm.ts) |
| Figma and user story consistency review | Burcu Ücük | [`docs/ui-ux/sprint3-ui-user-story-review.md`](docs/ui-ux/sprint3-ui-user-story-review.md) |
| MVP acceptance review before the release (final acceptance is recorded in [#155](https://github.com/seng321-7th-team/PantryChef/issues/155)) | Burcu Ücük | [`docs/testing/sprint3-mvp-acceptance-review.md`](docs/testing/sprint3-mvp-acceptance-review.md) |
| Test plan and order reservation unit test evidence | Beyzanur Alpay | [`docs/testing/test-plan.md`](docs/testing/test-plan.md) |
| PostgreSQL order test cases | Beyzanur Alpay | [`docs/testing/test-cases.md`](docs/testing/test-cases.md#sprint-3-postgresql-order-cases) |
| Quality metrics, coverage scope and NFR checks | Beyzanur Alpay | [`docs/testing/quality-metrics.md`](docs/testing/quality-metrics.md) |
| Requirements–test traceability matrix | Beyzanur Alpay | [`docs/testing/traceability-matrix.md`](docs/testing/traceability-matrix.md) |
| MVP smoke test | Beyzanur Alpay | [`docs/testing/sprint3-smoke-test.md`](docs/testing/sprint3-smoke-test.md) |
| Frontend app shell, sign-in and role routing | Tuğçe Çevik | [`frontend/README.md`](frontend/README.md) |
| Waiter screen: new order from the menu, Send to kitchen, My open orders with cancel and late cancel, retry window and recovery for unconfirmed orders, menu refresh after a created or replayed order and after an insufficient-stock or unavailable-item rejection | Tuğçe Çevik | [`frontend/src/features/waiter/`](frontend/src/features/waiter) |
| Chef screen: kitchen board with date filters and pagination | Tuğçe Çevik | [`frontend/src/features/kitchen/`](frontend/src/features/kitchen) |
| Manager screen: stock levels and history, new ingredient, ingredient editing and deactivation, stock adjustments, recipes with versions and editing, menu items (new, edit, archive, restore), active and today's orders with cancel and late cancel, and the audit log | Tuğçe Çevik | [`frontend/src/features/manager/`](frontend/src/features/manager) |
| UI flows, Figma links and differences from the prototype | Tuğçe Çevik | [`user-flows.md`](docs/ui-ux/user-flows.md), [`figma-links.md`](docs/ui-ux/figma-links.md), [`ui-prototype.md`](docs/ui-ux/ui-prototype.md) |
| Ingredient and menu item API | Tuğçe Çevik | [`backend/src/catalog/`](backend/src/catalog) |
| OpenAPI contract v0.4.0 and architecture, SRS and OpenAPI consistency review | Ayşe Dural | [`api/openapi.yaml`](api/openapi.yaml), [`consistency-review.md`](docs/architecture/consistency-review.md) |
| Architecture decisions (ADRs) updated for Sprint 3 | Ayşe Dural | [`architecture-decisions.md`](docs/architecture/architecture-decisions.md) |
| C4, UML and ER diagrams updated to contract v0.4.0 | Ayşe Dural | [`docs/architecture/README.md`](docs/architecture/README.md) |
| Backend project skeleton (NestJS, Kysely, PostgreSQL) | Ayşe Dural | [`backend/README.md`](backend/README.md) |
| Database schema and migrations | Ayşe Dural | [`database-schema.md`](docs/architecture/database-schema.md), [`backend/src/database/`](backend/src/database) |
| Sign-in and role guard | Ayşe Dural | [`backend/src/auth/`](backend/src/auth) |
| Orders: creation with ingredient reservation and idempotency, status changes with stock deduction, cancellation | Ayşe Dural | [`backend/src/orders/`](backend/src/orders) |
| Recipe API with versions, stock adjustments and available portions | Emre Boz | [`backend/src/catalog/recipes/`](backend/src/catalog/recipes), [`backend/src/inventory/`](backend/src/inventory) |
| Low-stock alerts, stock movements and audit log | Emre Boz | [`backend/src/inventory/`](backend/src/inventory), [`backend/src/audit/`](backend/src/audit) |
| CI pipeline: frontend, backend with PostgreSQL, OpenAPI lint, Docker Compose and docs link checks | Emre Boz | [`.github/workflows/ci.yml`](.github/workflows/ci.yml) |
| Coverage gate (at least 50% of lines) | Emre Boz | [`backend/package.json`](backend/package.json), [`frontend/vite.config.ts`](frontend/vite.config.ts) |
| Required checks and branch rules | Emre Boz | [`docs/git-workflow.md`](docs/git-workflow.md), [`docs/devops/sprint3-readiness.md`](docs/devops/sprint3-readiness.md) |
| Docker images and docker compose (web, api, db) | Emre Boz | [`docker-compose.yml`](docker-compose.yml), [`backend/Dockerfile`](backend/Dockerfile), [`frontend/Dockerfile`](frontend/Dockerfile) |
| Seed data, demo scenario and its verification against the API | Bilgesu Nacak | [`backend/src/seed/`](backend/src/seed), [`docs/sprint3-demo-scenario.md`](docs/sprint3-demo-scenario.md) |
| RACI and meeting notes | Bilgesu Nacak | [`sprint3-raci.md`](docs/sprint3-raci.md), [`sprint3-meeting-notes.md`](docs/sprint3-meeting-notes.md) |
| Issue, pull request and blocker tracking | Bilgesu Nacak | [#139](https://github.com/seng321-7th-team/PantryChef/issues/139) |
| Deliverable consistency review and submission package | Bilgesu Nacak | [#167](https://github.com/seng321-7th-team/PantryChef/issues/167), [#168](https://github.com/seng321-7th-team/PantryChef/issues/168) |

## Repository layout

```text
api/                OpenAPI contract (api/openapi.yaml)
docs/               Project documents
docs/diagrams/      Diagram files (Sprint 1 diagrams are in docs/system-vision.md)
docs/architecture/  C4, UML, database schema, ADRs, infrastructure requirements and debt registers
docs/testing/       Test plans, test cases, quality metrics and performance evidence
docs/ui-ux/         Figma links, user flows, user guide and screen exports
docs/devops/        SonarQube, backup and restore, CI/CD notes
backend/            NestJS API (see backend/README.md)
frontend/           React + TypeScript frontend (see frontend/README.md)
tests/performance/  k6 performance test
scripts/            Database backup, clean-machine and upgrade trials
.github/            Issue and pull request templates, CI workflows and report scripts
docker-compose.yml  Starts web, api and db (see Local development)
.env.example        Environment variables with dummy values, copy to .env (optional with Docker)
```

## Local development

### Run everything with Docker

Only Docker is needed. One command in the repository folder starts the whole system:

```bash
docker compose up -d
```

The first start builds the images, which takes a few minutes. It also generates the passwords and the signing key, applies the database migrations and loads the demo data. The three containers (ADR-011) are `web` (nginx with the React build), `api` (NestJS) and `db` (PostgreSQL 18). A fourth one, `setup`, only writes the passwords and exits.

1. Check that all three are `healthy`: `docker compose ps`
2. Show the password of the demo accounts: `docker compose exec api cat secrets/demo_seed_password`
3. Open `http://localhost/` and sign in as `demo_manager`, `demo_chef`, `demo_waiter` or `demo_waiter_late_cancel`. nginx forwards `/v1` to the API, so `http://localhost/v1/health` should return `"status": "UP"`.
4. Stop with `docker compose down`. The data stays in the `pgdata` volume and the passwords in the `secrets` volume. `docker compose down -v` deletes both, and the next start begins from zero.

After a code change, start with `docker compose up -d --build`.

**Backup.** `docker compose run --rm backup` saves the database to `backups/`. How to restore it: [`docs/devops/backup-restore.md`](docs/devops/backup-restore.md).

**Platforms.** The command is the same everywhere:

- Windows: Docker Desktop with the WSL 2 backend. If WSL is missing, run `wsl --install` in an administrator terminal and restart first. PowerShell, cmd and Git Bash all work. To run it inside a WSL distribution, turn on WSL integration for it in the Docker Desktop settings.
- macOS: Docker Desktop, on Intel and Apple silicon.
- Linux: Docker Engine with the Compose plugin (`docker compose`, not the old `docker-compose`). CI runs this start on Ubuntu for every pull request.

**Own passwords and ports (optional).** Copy `.env.example` to `.env` before the first start and set `POSTGRES_PASSWORD` (letters and digits), `JWT_SECRET` and `DEMO_SEED_PASSWORD` (8-128 characters). An empty value is generated. If a port is already used on your machine, set `WEB_PORT` (80, for example IIS or Apache/XAMPP), `API_PORT` (8080) or `POSTGRES_PORT` (5432, a local PostgreSQL). With `WEB_PORT=8081` the address is `http://localhost:8081/`. PostgreSQL and the demo accounts keep the password of the first start, so to change those later, run `docker compose down -v` first (this deletes the data).

**Demo data.** The seed adds the Tomato ingredient with no stock and the Tomato Soup menu item with its recipe. It runs by itself only when the database has no users yet, and `SEED_DEMO_DATA=false` in `.env` turns that off. `docker compose exec api npm run seed` runs it by hand and keeps existing data. The opening stock is entered by the manager in the demo, see [`docs/sprint3-demo-scenario.md`](docs/sprint3-demo-scenario.md).

**Final demo and test data.** The jury demo, the E2E tests and the performance tests each use their own database with extra data: low-stock ingredients, Tomato opening stock and more staff accounts. The loader runs on your machine, so Node.js 26 is also needed. On Windows, use Git Bash.

1. Before the first start, copy `.env.example` to `.env` and set `POSTGRES_DB=pantrychef_s4_jury_demo` (or `pantrychef_s4_e2e`, `pantrychef_s4_performance`). Leave it in `.env`: every start reads it, and without it the API looks for `pantrychef` and does not start. If the volumes already exist, run `docker compose down -v` first (this deletes the data).
2. Start with `docker compose up -d --wait`.
3. Load the data, with `FINAL_FIXTURE_ENV` set to `jury`, `e2e` or `performance` to match the database. If you changed `POSTGRES_PORT`, write it after `localhost:` instead of 5432. For `e2e` and `performance`, also set `FINAL_TOMATO_OPENING_STOCK` in grams (the QA values are 30000 and 540000), or the loader stops before it changes anything; `jury` uses 1000 g when it is not set.

   ```bash
   URL=$(docker compose exec -T api cat secrets/database_url | sed 's#@db:5432/#@localhost:5432/#')
   PW=$(docker compose exec -T api cat secrets/demo_seed_password)
   cd backend && npm ci && npm run build
   FINAL_FIXTURE_ENV=jury DATABASE_URL="$URL" DEMO_SEED_PASSWORD="$PW" \
     JWT_SECRET="$(openssl rand -hex 32)" node dist/seed/final-demo-seed.js
   ```

   It ends with `PASS | Final fixture preparation completed`. Running it again is fine while the data is unused. After a rehearsal or a test run (orders, stock changes) it stops with a conflict such as `Tomato opening stock conflict.`: for a clean start, run `docker compose down -v` (this deletes the data) and repeat steps 2 and 3. Opening stock, accounts and the performance data: [`docs/sprint4-demo-fixtures.md`](docs/sprint4-demo-fixtures.md).

**Screens.** The web container calls the API (`VITE_ORDERS_MODE=http` in `.env`). For the sample-data demo without sign-in, set `VITE_ORDERS_MODE=mock` and run `docker compose up -d --build` again. An `.env` copied from an older `.env.example` may still say `VITE_ORDERS_MODE=mock`: change it to `http` (or delete the line) and run `docker compose up -d --build`.

### Run the API with npm

For backend work, start only the database in Docker and the API on your machine:

1. Install Node.js 26 (the version in `.nvmrc`).
2. Copy `.env.example` to `.env` and set your own `POSTGRES_PASSWORD` (also in `DATABASE_URL`), `JWT_SECRET` and `DEMO_SEED_PASSWORD`.
3. Start the database: `docker compose up -d db`, and check that it is healthy with `docker compose ps`.
4. Start the API: `cd backend`, `npm ci`, then `npm run start:dev`. It reads the root `.env`, applies the migrations and listens on `PORT` (8080). If the `api` container runs, stop it first with `docker compose stop api`, since both use port 8080.
5. Check it: `http://localhost:8080/v1/health` should return `"status": "UP"`.
6. Load the demo data, also in `backend`: `npm run build`, then `npm run seed`. It reads the same `.env`.

More about the API is in [`backend/README.md`](backend/README.md). The frontend runs on its own, see [`frontend/README.md`](frontend/README.md).

## How to contribute

1. Start from an issue. Use one of the issue templates.
2. Branch from `develop`: `feature/<issue-number>-<short-name>`.
3. Open a pull request into `develop` and request a teammate's review. Use `Closes #<number>` when the PR completes the issue, and `Refs #<number>` when the issue stays open.
4. Merge after one approval and passing checks. If the branch is behind `develop`, press "Update branch" first and wait for the checks again. Direct pushes to `main` and `develop` are blocked.

The full rules are in [`docs/git-workflow.md`](docs/git-workflow.md).

## License

MIT, see [LICENSE](LICENSE). The choice is explained in the project proposal (S1-03).
