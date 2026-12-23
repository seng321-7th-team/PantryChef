# S4-12 — Final Jury Demo Runbook & Rehearsal

## 1. Document Control

- Version: 0.6
- Date: December 23, 2026
- Status: Draft — planning and coordination
- Owner: Bilgesu Nacak
- Independent reviewer: Burcu Ucuk
- Related issue: #268
- Initial develop baseline: `864c62c`
- Internal rehearsal: December 25, 2026, 15:30 TRT (planned Microsoft Teams)
- Candidate due date: December 25, 2026
- Review due date: December 26, 2026

This document defines the proposed demonstration plan.
It does not claim completed rehearsal, jury presentation
or Final product acceptance.

## 2. Objectives

- Demonstrate the actual PantryChef application.
- Explain the architecture and approved business rules.
- Present individual contributions from all six members.
- Demonstrate reproducible order and inventory behavior.
- Present traceable testing, CI and deployment evidence.
- Prepare the team for architectural defense questions.

## 3. Proposed Presentation Sequence

The following 20-minute allocation is a planning proposal.
The official presentation duration and team confirmation
must be verified before rehearsal.

| Order | Member | Responsibility | Minutes |
| --- | --- | --- | ---: |
| 1 | Burcu Ucuk | Product scope, requirements and acceptance | 3 |
| 2 | Bilgesu Nacak | Sprint coordination, fixtures and demo preparation | 3 |
| 3 | Ayse Dural | Architecture, API and backend business rules | 4 |
| 4 | Tugce Cevik | Live frontend and role-based workflows | 4 |
| 5 | Beyzanur Alpay | QA, regression, E2E and performance evidence | 3 |
| 6 | Emre Boz | Docker, CI, SonarQube and release evidence | 3 |
| | Total | Proposed presentation duration | 20 |

Questions and architectural defense are additional,
subject to the official presentation format.

The merged DevOps walkthrough (#334) proposes about
six minutes, while this draft allocates three minutes.
Confirm the official presentation duration and agree
on the final allocation with all six members before
the rehearsal. No timing change is authorized yet.

## 4. Individual Contribution Demonstration

| Member | Proposed evidence |
| --- | --- |
| Burcu | Approved scope, requirements traceability and product acceptance |
| Bilgesu | Sprint planning, coordination records, S4-11 fixtures and reproducibility |
| Ayse | API contract, backend architecture, authorization and transaction rules |
| Tugce | Waiter, Chef and Manager interfaces and integration evidence |
| Beyzanur | QA acceptance matrix, test reports and measured quality results |
| Emre | Docker startup, CI workflows, static analysis and release artifacts |

Each member must confirm their own evidence and
demonstration responsibilities before rehearsal.

## 5. Environment Preparation

Use the actual application, HTTP API and PostgreSQL.

The jury environment must be isolated from E2E,
performance, development and production databases.

| Environment | Database | Tomato opening stock |
| --- | --- | ---: |
| Jury | pantrychef_s4_jury_demo | 1000 g default |
| E2E | pantrychef_s4_e2e | 30000 g |
| Performance | pantrychef_s4_performance | 540000 g |

E2E and performance capacities are QA-confirmed
initial planning values, not formal test results.

### 5.1 Preflight Checklist

- [ ] Record the exact demonstration commit SHA.
- [ ] Verify Docker and Node.js prerequisites.
- [ ] Configure the dedicated jury database in .env.
- [ ] Start the application using verified Docker instructions.
- [ ] Confirm the actual database identity.
- [ ] Confirm HTTP mode rather than mock mode.
- [ ] Verify API and database health.
- [ ] Prepare fixtures using the approved host-side loader.
- [ ] Verify demo authentication and roles.
- [ ] Confirm opening inventory and empty order baseline.
- [ ] Verify frontend connectivity.

Follow the repository README and S4-11 fixture documentation.

Persistent POSTGRES_DB configuration must be retained
across Docker restarts. Changing POSTGRES_DB does not
rename or migrate an existing database.

### 5.2 README-Aligned Docker and Fixture Preparation

The startup instructions were reconciled with merged
PR #326 and the README at develop revision `b5a4c2b`.

Use a dedicated, disposable jury environment.
The example below uses a separate Compose project
to avoid sharing existing application volumes.

In a fresh demonstration checkout, configure `.env`
before the first startup:

```dotenv
COMPOSE_PROJECT_NAME=pantrychef-jury
POSTGRES_DB=pantrychef_s4_jury_demo
VITE_ORDERS_MODE=http
```

Retain this configuration across restarts. Check that
the chosen project name and published ports do not
conflict with an existing environment.

Prerequisites: Docker Compose, Node.js 26, npm and a
Bash-compatible shell (Git Bash on Windows).

From the repository root:

```bash
docker compose -p pantrychef-jury build
docker compose -p pantrychef-jury up -d --wait
docker compose -p pantrychef-jury ps
curl -fsS http://localhost/v1/health
```

Confirm the actual PostgreSQL database identity:

```bash
docker compose -p pantrychef-jury exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT current_database();"'
```

Expected database: `pantrychef_s4_jury_demo`.

Load the Final fixtures on the host, not inside the
API container:

```bash
URL=$(docker compose -p pantrychef-jury exec -T api cat secrets/database_url | sed 's#@db:5432/#@localhost:5432/#')
PW=$(docker compose -p pantrychef-jury exec -T api cat secrets/demo_seed_password)

(
  cd backend &&
  npm ci &&
  npm run build &&
  FINAL_FIXTURE_ENV=jury   FINAL_TOMATO_OPENING_STOCK=1000   DATABASE_URL="$URL"   DEMO_SEED_PASSWORD="$PW"   JWT_SECRET="$(openssl rand -hex 32)"   node dist/seed/final-demo-seed.js
)

unset URL PW
```

Adjust the translated database URL if POSTGRES_PORT
differs from 5432. Adjust the browser and health URL
if WEB_PORT differs from 80.

After successful fixture verification, prepare a
dedicated jury backup using the same Compose project.

Retrieve demo credentials privately. Do not display
passwords, tokens or database URLs on the jury screen.

The explicit 1000 g setting matches the jury default.
Expected loader output:

```text
PASS | Final fixture preparation completed
```

This is expected output, not a recorded rehearsal result.

### 5.3 Verification and Isolation Boundaries

- Verify API health, database identity and HTTP mode.
- Verify the six jury accounts and fixture baseline.
- E2E uses 31 accounts, including 25 E2E-only fillers.
- Performance verification uses its separate database.
- E2E and performance require explicit Tomato opening stock.
- Do not display or record generated passwords or tokens.
- Repeat fixture preparation only on an unchanged baseline.
- Used or conflicting data requires an authorized clean
  environment or verified clean snapshot.
- Never remove persistent volumes belonging to another stack.
- A destructive reset is permitted only after confirming
  that the selected jury project and volumes are disposable.

LAN compatibility correction PR #332 was reviewed and
merged; S4-39 (#259) is closed. Non-loopback browser
verification was reported in the PR.

On December 23, Emre independently verified LAN access
at develop revision c1ab597 using an isolated Docker
Compose stack and an iPhone 12 with Safari 27.3.

The device connected over plain HTTP on the same Wi-Fi.

| Verified Waiter operation | HTTP result |
| --- | --- |
| Sign in | 200 |
| Create Tomato Soup order | 201 |
| Cancel pending order | 200 |

No HTTP 4xx or 5xx responses were observed on that device.

Manager and Chef screens, other browsers and the exact
Final RC were not covered by this verification.

Host-local browser execution remains the preferred fallback.
The actual jury environment and LAN behavior must still
be verified during rehearsal.

The commands above are documented but have not been
executed as part of this runbook revision.

Passwords, tokens and database credentials must not
be committed or displayed in recorded evidence.

## 6. Expected Jury Fixture Baseline

| Property | Expected value |
| --- | --- |
| Users | 6 |
| Ingredients | 54 |
| Active low-stock fixture ingredients | 51 |
| Menu items | 1 |
| Initial orders | 0 |
| Initial stock movements | 53 |
| Menu item | Tomato Soup |
| Recipe quantity | 300 g Tomato per portion |
| Menu price | 80.00 TRY |
| Tomato physical stock | 1000 g |
| Tomato reserved stock | 0 g |
| Tomato available stock | 1000 g |

These are expected fixture values derived from S4-11.
The actual rehearsal baseline must be verified separately.

### Demo Accounts

| Account | Role |
| --- | --- |
| demo_manager | MANAGER |
| demo_chef | CHEF |
| demo_waiter | WAITER |
| demo_waiter_late_cancel | WAITER with ORDER_LATE_CANCEL |

The additional active and inactive Staff fixture
accounts are documented in S4-11.

## 7. Core Live Demonstration

### Scenario A — Order Lifecycle

| Step | Order status | Physical g | Reserved g | Available g |
| --- | --- | ---: | ---: | ---: |
| Opening inventory | None | 1000 | 0 | 1000 |
| Waiter creates one Tomato Soup order | PENDING | 1000 | 300 | 700 |
| Chef starts preparation | PREPARING | 700 | 0 | 700 |
| Chef marks order ready | READY | 700 | 0 | 700 |

Expected business rules:

- Order creation reserves stock without physical deduction.
- Preparation consumes the reservation exactly once.
- READY does not cause additional stock deduction.
- Available stock equals physical minus reserved stock.
- Inventory history preserves traceable operations.

### Scenario B — Pending Cancellation

Continue from Scenario A using a second one-portion order.

| Step | Order status | Physical g | Reserved g | Available g |
| --- | --- | ---: | ---: | ---: |
| Before second order | None | 700 | 0 | 700 |
| Second order created | PENDING | 700 | 300 | 400 |
| Pending order cancelled | CANCELLED | 700 | 0 | 700 |

Cancellation releases the reservation without
deducting physical stock.

### Scenario C — Authorized Late Cancellation

Continue with a third one-portion order.

| Step | Order status | Physical g | Reserved g | Available g |
| --- | --- | ---: | ---: | ---: |
| Third order created | PENDING | 700 | 300 | 400 |
| Preparation started | PREPARING | 400 | 0 | 400 |
| Authorized cancellation | CANCELLED | 400 | 0 | 400 |

Verify that unauthorized late cancellation is rejected.
Use the authorized waiter and a valid cancellation reason.

Consumed stock must not be automatically restored.

All scenario values are expected results.
Final runtime verification remains pending.

## 8. Final Feature Demonstration

| Feature | Expected demonstration |
| --- | --- |
| Staff administration | Manager-only listing, status and Waiter permission management |
| Staff protection | Self-deactivation and last-active-Manager protection |
| Waiter workflow | Order tracking and role-appropriate feedback |
| Uncertain submission | Safe recovery without duplicate logical orders |
| Low-stock banner | Global low-stock count rather than visible-page count |
| Inventory history | Historical ingredient name and unit |
| Authorization | Server-side rejection of unauthorized operations |
| Recipe consistency | Approved version and idempotency behavior |

The final feature selection must be reconciled with
the approved scope, merged implementation and QA evidence.

Account creation, role changes, password management
and physical account deletion remain outside the
approved reduced Staff administration scope.

API contract 0.5.1 was merged through PR #335.
The standalone reservation read endpoints and
POST /users are explicitly planned, not implemented
in the Final release. Reservation business behavior
within order creation remains in scope.

## 9. Architectural Defense Question Bank

1. Why is ingredient reservation separate from consumption?
2. How is negative available stock prevented?
3. How are partial database updates prevented?
4. Why is PostgreSQL used?
5. How does the API enforce role-based authorization?
6. How does idempotency prevent duplicate effects?
7. Why are recipe versions preserved?
8. How is an uncertain order submission recovered safely?
9. How are the last active Manager and audit history protected?
10. Why are jury, E2E and performance databases isolated?
11. How does the fixture loader avoid duplicate records?
12. What is the purpose of the PostgreSQL advisory lock?
13. What is the difference between unit, integration and E2E tests?
14. How are performance p95 and error rates measured?
15. What does the SonarQube Quality Gate verify?
16. How does Docker improve reproducibility?
17. How are secrets protected?
18. How are individual contributions independently verified?

Each technical owner must confirm the answers against
the final implementation and verified evidence.

## 10. Evidence Presentation Plan

| Evidence | Responsible coordination |
| --- | --- |
| Approved requirements and product scope | S4-06 |
| Architecture and technical defense | S4-21 |
| QA reports and measured results | S4-28 |
| Docker and reproducible fixture instructions | S4-35 |
| Frontend demonstration evidence | S4-42 |
| Demo fixture baseline | S4-11 |
| Final release identity | S4-34 |

PR #330 merged automated browser testing into CI.
Develop CI #914 succeeded at b7dfa33, with 11/11
Chromium and 11/11 Firefox scenarios reported successful.

These results are interim integration evidence, not
verification of the Final release or jury rehearsal.

### 10.1 December 22 — Provisional Evidence Update

Develop CI #961 passed all eight jobs at 76b9f80.
Verified results include:

- PostgreSQL integration: 379/379 across 40 suites.
- Frontend tests: 1195/1195.
- Chromium and Firefox: 11/11 each.
- Backend unit-only line coverage: 83.04 percent.
- Sonar Quality Gate: passed.

S4-24 automated E2E and S4-25 performance verification
are complete within their approved scopes.

Formal performance evidence records 5740 successful
measured requests with zero errors at its tested
revision. RC applicability must be reconciled separately.

PR #340 History improvement was independently verified
by the Scrum Master against a real local NestJS API
and isolated PostgreSQL 18.7, with 63/63 Inventory tests
and a successful +1000 g Tomato adjustment.
This was not a jury rehearsal or Docker verification.

QA PRs #344 and #345 remain draft.
Exact-RC acceptance and release authorization remain pending.

Only verified results from the applicable revision
may be presented as Final evidence.

Historical Sprint 3 evidence must remain separately
identified and must not be added to Final test totals.

### 10.2 December 23 — Pre-Freeze Evidence Update

Develop CI #996 completed successfully with all eight
jobs at revision c1ab597.

Architecture defense PR #341 merged and S4-21 closed.
The product defense PR #348 received independent approval.
S4-41 PR #342 was independently approved after both
review findings were corrected and merged at 4d762fc;
issue #261 is closed. CI #1013 and develop CI #1015 passed.
Emre proposed RC 433090b after #353; develop CI #1010 passed.
Tugce confirmed the revision for her scope. Exact-RC identity
and QA/PO acceptance remain separate checkpoints.

These results support rehearsal preparation, but do
not establish verification of the exact Final release.

## 11. Fallback and Recovery Plan

### Primary Plan

Live demonstration using the verified Docker environment,
actual frontend, API and dedicated jury database.

### Fallback A

Use a verified local application environment connected
to the dedicated jury PostgreSQL database.

### Fallback B

Use a recorded demonstration from a verified Final
revision, supported by screenshots and test evidence.

Clearly identify recorded evidence as recorded,
not as a successful live execution.

### Safe Recovery

- Stop if database identity or opening inventory differs.
- Do not blindly retry uncertain mutations.
- Re-read order state and inventory before recovery.
- Do not rerun fixtures on a used database expecting a reset.
- Use an authorized disposable clean environment
  or a verified clean snapshot for a fresh demonstration.
- Never automatically erase existing persistent data.
- Preserve failure evidence and record the fallback used.

Concurrent first-time initialization and interrupted-load
recovery are not established by the S4-11 runtime evidence.

## 12. Internal Rehearsal — December 25

Status: SCHEDULED — NOT EXECUTED.

Friday, December 25 at 15:30 TRT, planned via Microsoft Teams.
Estimated duration: 55–60 minutes (approximately 16:30 finish).
Actual attendance and the final segment allocation remain to be
confirmed. Burcu and Bilgesu accepted three-minute segments;
Beyzanur prepared approximately three minutes.

| Time (TRT) | Planned activity |
| --- | --- |
| 15:30–15:35 | Establish participants, exact revision and demo environment |
| 15:35–15:55 | Six-member presentation sequence (Section 3) |
| 15:55–16:10 | Live demo, stock/order checks, questions |
| 16:10–16:20 | Review, retrospective feedback and findings |
| 16:20–16:25 | Record actions, owners and deadlines |
| 16:25–16:30 | Contingency if needed |

| Activity | Status |
| --- | --- |
| Confirm presentation duration | Pending |
| Confirm rehearsal time and meeting format | December 25, 15:30 TRT scheduled; Teams planned |
| Verify LAN behavior or host-local fallback | Pending |
| Confirm all six member responsibilities | Pending |
| Verify release revision and environment | Pending |
| Execute live order and inventory scenarios | Pending |
| Verify approved Final features | Pending |
| Present architecture and quality evidence | Pending |
| Practice architectural defense | Pending |
| Verify fallback recording | Pending |
| Record findings and corrective actions | Pending |
| Obtain independent reviewer approval | Pending |

Record actual participants, start and end times,
tested revision, observed results and evidence links.

## 13. Rehearsal Findings Register

| ID | Finding | Owner | Priority | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| — | No rehearsal findings recorded yet | — | — | Pending rehearsal | — |

An empty register does not establish that no risks exist.

## 14. Dependency and Coordination Register

| Task | Relationship | Current planning status |
| --- | --- | --- |
| S4-06 | Product demonstration dependency | PR #348 merged; issue closed; rehearsal alignment pending |
| S4-11 | Fixture dependency | Merged; issue closed |
| S4-21 | Architecture defense dependency | PR #341 merged; issue closed |
| S4-41 | Final implementation dependency | #340, #343 and #342 merged; issue closed; exact-RC verification separate |
| S4-28 | QA presentation coordination | Pending |
| S4-35 | Docker and fixture coordination | #334, #347, #352 and #353 merged; exact-RC operational checks pending |
| S4-42 | Frontend presentation coordination | Draft PR #355; rehearsal, fallback and exact Final release demo pending |

S4-11 merge revision:
545be84898059510add35586c1d82c38620d32bc

## 15. Acceptance Tracking

All 13 acceptance criteria remain subject to final
reconciliation against issue #268.

The current draft establishes the initial runbook,
proposed responsibilities, expected demonstration
results, question bank and fallback strategy.

Actual runtime verification, team confirmation,
rehearsal and independent approval remain pending.

Actual jury presentation: NOT YET PERFORMED.

## 16. Supporting Evidence

- [S4-12 issue](https://github.com/seng321-7th-team/PantryChef/issues/268)
- [S4-11 issue](https://github.com/seng321-7th-team/PantryChef/issues/266)
- [S4-11 merged PR](https://github.com/seng321-7th-team/PantryChef/pull/296)
- [S4-11 post-merge CI](https://github.com/seng321-7th-team/PantryChef/actions/runs/50387695469)
- [Final fixture documentation](sprint4-demo-fixtures.md)
- [Final scope decision register](sprint4-scope-decision-register.md)
- [Historical Sprint 3 demo scenario](sprint3-demo-scenario.md)
- [Final QA acceptance matrix](testing/final-acceptance-matrix.md)
- [Final QA test plan](testing/final-test-plan.md)
- [Repository README](../README.md)
- [README alignment PR #326](https://github.com/seng321-7th-team/PantryChef/pull/326)
- [Reconciled README revision](https://github.com/seng321-7th-team/PantryChef/blob/b5a4c2b1b398555bb6fb16cec2e21d27940b9993/README.md)
- [README post-merge CI](https://github.com/seng321-7th-team/PantryChef/actions/runs/50609532760)
- [LAN integration correction](https://github.com/seng321-7th-team/PantryChef/pull/332)
- [Automated E2E CI integration](https://github.com/seng321-7th-team/PantryChef/pull/330)
- [Develop CI #914](https://github.com/seng321-7th-team/PantryChef/actions/runs/50671922268)

- [Merged DevOps walkthrough #334](https://github.com/seng321-7th-team/PantryChef/pull/334)
- [API and architecture synchronization #335](https://github.com/seng321-7th-team/PantryChef/pull/335)
- [Merged architecture defense #341](https://github.com/seng321-7th-team/PantryChef/pull/341)
- [Final E2E evidence #337](https://github.com/seng321-7th-team/PantryChef/pull/337)
- [Formal performance evidence #331](https://github.com/seng321-7th-team/PantryChef/pull/331)
- [Independent History review #340](https://github.com/seng321-7th-team/PantryChef/pull/340#pullrequestreview-6449742180)
- [Develop CI #961](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607)

- [Independent LAN device verification](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7996181759)
- [Develop CI #996](https://github.com/seng321-7th-team/PantryChef/actions/runs/51344597620)
- [Product defense approval](https://github.com/seng321-7th-team/PantryChef/pull/348#pullrequestreview-6467017678)
- [UI smoke review](https://github.com/seng321-7th-team/PantryChef/pull/342#issuecomment-7999878910)
- [DevOps verification follow-up](https://github.com/seng321-7th-team/PantryChef/pull/353)

- [Formal UI smoke approval #342](https://github.com/seng321-7th-team/PantryChef/pull/342#pullrequestreview-6484593974)
- [S4-41 issue closure](https://github.com/seng321-7th-team/PantryChef/issues/261)
- [Develop CI #1010](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571)
- [Develop CI #1015](https://github.com/seng321-7th-team/PantryChef/actions/runs/51405019161)
- [Integration defense candidate #355](https://github.com/seng321-7th-team/PantryChef/pull/355)

## 17. Revision History

| Version | Date | Description |
| --- | --- | --- |
| 0.1 | December 19, 2026 | Initial runbook and rehearsal planning draft |
| 0.2 | December 20, 2026 | Reconciled Docker, README and isolated fixture preparation instructions |
| 0.3 | December 21, 2026 | Updated merged LAN correction and interim E2E CI evidence |
| 0.4 | December 22, 2026 | Reconciled pre-freeze evidence, DevOps walkthrough and Final API scope |
| 0.5 | December 23, 2026 | Reconciled independent LAN verification, current CI and rehearsal dependencies |
| 0.6 | December 23, 2026 | Record scheduled rehearsal time, meeting agenda and reviewed UI evidence |
