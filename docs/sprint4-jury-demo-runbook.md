# S4-12 — Final Jury Demo Runbook & Rehearsal

## 1. Document Control

- Version: 0.10
- Date: December 26, 2026
- Status: Draft — reviewer findings reconciled; Final verification and formal approval pending
- Owner: Bilgesu Nacak
- Independent reviewer: Burcu Ucuk
- Related issue: #268
- Initial develop baseline: `864c62c`
- Internal rehearsal: December 25, 2026, 16:00–17:30 TRT (completed via Microsoft Teams)
- Candidate due date: December 25, 2026
- Review due date: December 26, 2026

This document defines the jury demonstration plan
and records the completed December 25 team rehearsal.

Actual jury presentation, exact Final revision verification
and formal product acceptance remain separate activities.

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
remain subject to confirmation for the actual jury presentation.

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
the actual jury presentation. Exact individual rehearsal
segment durations were not recorded here.

## 4. Individual Contribution Demonstration

| Member | Proposed evidence |
| --- | --- |
| Burcu | Approved scope, requirements traceability and product acceptance |
| Bilgesu | Sprint planning, coordination records, S4-11 fixtures and reproducibility |
| Ayse | API contract, backend architecture, authorization and transaction rules |
| Tugce | Waiter, Chef and Manager interfaces and integration evidence |
| Beyzanur | QA acceptance matrix, test reports and measured quality results |
| Emre | Docker startup, CI workflows, static analysis and release artifacts |

All six members completed their individual presentation
rehearsals on December 25.

Each member will prepare a concise jury presentation
covering their contributions across all four sprints,
using approximately two sentences per sprint.

The final presentation allocation and supporting evidence
remain subject to final coordination.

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
Use an authorized Manager or a Waiter with the
ORDER_LATE_CANCEL permission and a valid cancellation reason.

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

Status: EXECUTED — TEAM REHEARSAL COMPLETED.

### 12.1 Actual Meeting Information

| Attribute | Recorded result |
| --- | --- |
| Date | December 25, 2026 |
| Platform | Microsoft Teams |
| Actual start | 16:00 TRT |
| Actual end | 17:30 TRT |
| Duration | 90 minutes |
| Coordinator | Bilgesu Nacak |
| Attendance | 6/6 |
| Meeting recording | Captured |
| Individual presentations | 6/6 completed |
| Live demonstration | Conducted by Tugce |

The previously planned 15:30 start was revised
to 16:00 TRT.

The actual meeting duration was 90 minutes.
Individual segment durations were not recorded here.

### 12.2 Attendance

| Member | Role | Attendance |
| --- | --- | --- |
| Burcu Ucuk | Product Owner | Present |
| Bilgesu Nacak | Scrum Master | Present |
| Ayse Dural | Technical Lead | Present |
| Tugce Cevik | Implementation and Integration | Present |
| Beyzanur Alpay | QA Lead | Present |
| Emre Boz | DevOps and CI/CD | Present |

### 12.3 Individual Pre-Rehearsal Verification

Before the team meeting, Bilgesu conducted an
individual application dry run on macOS.

The individual demo worktree was prepared at
revision 26494fa.

A screenshot-supported PDF guide was prepared
and shared with the team.

The guide was used as a reference for the official
team rehearsal conducted by Tugce.

Individual dry-run observations included:

- Normal order progression through preparation and readiness.
- Pending order cancellation.
- Manager-authorized late cancellation with a reason.
- Tomato inventory remaining at 400 g physical,
  0 g reserved and 400 g available after late cancellation.
- Normal Waiter UI restriction on late cancellation.
- Manager Audit Log entries visible after refreshing
  or reopening the relevant view.

The individual dry run is separate from the team rehearsal.

The worktree revision alone does not establish the exact
revision of every running application component.

The individual dry run does not establish successful
late cancellation by the specially authorized Waiter.

### 12.4 Actual Team Demonstration Results

| Scenario | Expected behavior | Reported result |
| --- | --- | --- |
| A | Normal order lifecycle and inventory consumption | PASS |
| B | Pending cancellation and reservation release | PASS |
| C | Authorized late cancellation without automatic restock | PASS |

All three scenarios were reported successful by
the meeting coordinator.

The exact application revision, runtime environment
and opening fixture counts were subsequently confirmed
by Tugce.

Detailed actual per-step and final stock measurements
remain pending supporting evidence.

See Section 12.4.1 for the technical confirmation.

The numerical tables in Sections 6 and 7 remain
expected fixture and scenario reference values.

The team rehearsal results are not a substitute
for formal exact-RC or Final release verification.

#### 12.4.1 Technical Runtime and Fixture Confirmation

Tugce Cevik supplied the post-rehearsal technical
confirmation on December 25, 2026.

| Runtime control | Presenter-confirmed result |
| --- | --- |
| Rehearsal revision | 9b2834ba202d19e869d00b7173af8b89676d743f |
| Working tree | Clean, detached HEAD |
| Runtime environment | Docker Compose |
| Docker image build source | 9b2834b |
| Database | pantrychef_s4_jury_demo |
| Web port | 8088 |
| Order mode | HTTP |
| Fresh database preparation | 15:33 TRT |
| Jury fixture loader | PASS |
| Initial accounts | 6 |
| Initial ingredients | 54 |
| Initial Tomato stock (physical/reserved/available) | 1000/0/1000 g |
| Initial orders | 0 |
| Post-rehearsal revision changes | None reported |

| Scenario | Reported actual outcome | Time (TRT) |
| --- | --- | --- |
| A | Order #1 reached READY | 16:58 |
| B | Order #2 cancelled while PENDING; ORDER_CANCELLED | 17:01 |
| C | Order #3 cancelled while PREPARING; ORDER_LATE_CANCELLED | 17:03 |

Bilgesu independently compared the designated RC
433090b5889fe8b30b52ea3088033ca9344c2582
with rehearsal revision
9b2834ba202d19e869d00b7173af8b89676d743f.

Both revisions were verified as valid Git commits.

The comparison returned 37 changed files,
1391 text insertions and 22 text deletions.

All changed paths were restricted to CONTRIBUTIONS.md,
README.md, frontend/README.md and docs/.

No backend or frontend application source,
Docker configuration or migration changes were found.

The tracked application source code comparison passed.
The commit identities remain distinct.

Detailed actual per-step and final stock measurements
remain pending supporting evidence.

Docker image digest equivalence, formal exact-RC QA
acceptance, Product Owner acceptance and Final release
authorization are not established by this comparison.

Supporting audit evidence:

- https://github.com/seng321-7th-team/PantryChef/commit/433090b
- https://github.com/seng321-7th-team/PantryChef/commit/9b2834b
- https://github.com/seng321-7th-team/PantryChef/commit/a112523

No credentials or private meeting access links are recorded.


#### 12.4.2 Observed Results and Stock Evidence Boundary

The December 25 team rehearsal was executed against
the presenter-confirmed Docker Compose jury environment
at revision 9b2834b.

| Evidence item | Reported observation | Verification boundary |
| --- | --- | --- |
| Opening Tomato stock | Physical 1000 g, reserved 0 g, available 1000 g | Presenter-confirmed opening fixture |
| Scenario A | Order #1 reached READY at 16:58 TRT | Outcome reported; intermediate stock readings not independently recorded |
| Scenario B | Order #2 received ORDER_CANCELLED at 17:01 TRT | Cancellation outcome reported; reservation-release quantity not independently recorded |
| Scenario C | Order #3 received ORDER_LATE_CANCELLED at 17:03 TRT | Late-cancellation outcome reported; final stock reading not independently recorded |
| Team rehearsal closing stock | Not independently established | Supporting measurement evidence pending |

The numerical transitions in Sections 6 and 7 are
expected scenario values, not independently measured
results from every stage of the team rehearsal.

The separate macOS individual dry run observed
400/0/400 g after Manager-authorized late cancellation.
That observation is documented in Section 12.3 and
must not be attributed to the team rehearsal.

The Teams recording was captured but has not been
independently reconciled frame by frame with every
inventory transition.

Consequently, 3/3 reported successful scenarios
does not imply that every expected stock value was
independently measured.

Formal exact-RC and Final release verification remain
separate from the rehearsal outcomes.

### 12.5 Individual Presentation Rehearsal

All six members completed their individual presentations.

The team agreed to prepare concise jury presentation
texts covering individual contributions across all
four sprints.

Each sprint should be summarized in approximately
two sentences.

The merged contribution register provides supporting
evidence for this preparation.

### 12.6 Product and Interface Decisions

The team considered the current interface clean,
understandable and appropriate for the approved
Final project scope.

Potential future improvements include:

- Restaurant revenue tracking.
- Enhanced presentation of price information.
- Restaurant-specific interface customization.

These are future enhancement opportunities,
not additional Final release requirements.

The team reaffirmed individual staff accounts,
role-based access and assigned permissions.


### 12.6.1 Additional Features, Architecture and Fallback Status

The December 25 rehearsal included six individual
presentations and three reported successful core
application scenarios.

| Area | Recorded status | Remaining evidence |
| --- | --- | --- |
| Core scenarios A/B/C | 3/3 reported PASS | Detailed stock measurements pending |
| Additional Final features | Prepared scope in Section 8 | Individual live execution evidence pending |
| Architecture question bank | 18 questions prepared | Actual rehearsal coverage not separately recorded |
| Architecture defense | PR #341 merged | Full live coverage not independently verified |
| Individual presentations | 6/6 completed | Exact segment durations not recorded |
| Teams meeting recording | Captured | Restricted internal rehearsal evidence |
| Dedicated fallback video | Recording linked in #262 by Tugce; revision fc4cb47 | Independent playback and exact Final-tag comparison pending |
| Official jury duration | Not confirmed | Proposed speaking times remain provisional |

The dedicated fallback demonstration video is
coordinated by Tugce under S4-42 (#262).

The Teams meeting recording is separate from the
dedicated fallback video.

Additional features without attributable execution
evidence are not marked as live-demo PASS.

The actual jury presentation has not yet occurred.

Formal QA, Product Owner acceptance and exact Final
release verification remain separate activities.

### 12.6.2 December 26 — Dedicated Demo Recording Update

Tugce reported successful execution of scenarios A,
B and C on revision fc4cb47 using Docker Compose
and an isolated jury database.

Reported opening Tomato stock: 1000/0/1000 g.
Reported closing Tomato stock: 400/0/400 g
(physical/reserved/available).

A dedicated 4-minute 12-second recording is linked
in the following evidence:

- https://github.com/seng321-7th-team/PantryChef/issues/262#issuecomment-8093008791

This recording concerns the separate December 26
verification, not the December 25 team rehearsal.

Independent playback verification and comparison
against the eventual Final release tag remain pending.

### 12.7 Rehearsal Activity Tracking

| Activity | Recorded status |
| --- | --- |
| Confirm rehearsal time and platform | Completed |
| Confirm actual attendance | 6/6 |
| Execute core live scenarios | 3/3 reported PASS |
| Conduct individual presentations | 6/6 completed |
| Record meeting | Captured |
| Record findings and team decisions | Completed |
| Confirm exact rehearsal revision and runtime | Presenter confirmed; Git comparison PASS |
| Confirm opening fixture baseline | Presenter confirmed |
| Verify detailed actual per-step and final stock measurements | Pending supporting evidence |
| Confirm additional Final feature demonstrations | Pending evidence |
| Confirm architectural defense coverage | Pending evidence |
| Verify dedicated fallback recording | Recording reported and linked in #262; independent playback and Final-tag verification pending |
| Confirm official jury presentation duration | Pending |
| Obtain independent reviewer approval | Pending |

The Teams meeting recording is supporting evidence.
It is not automatically classified as a verified
Final-revision fallback demonstration.

## 13. Rehearsal Findings Register

| ID | Finding | Owner / follow-up | Assessment | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| S4-OBS-25-01 | ORDER_LATE_CANCELLED audit entry visible after page re-entry | Tugce / QA / PO coordination if required | Team-assessed non-blocking | Recorded; no immediate change requested | December 25 rehearsal and S4-09 |

The team considered the observed refresh behavior
acceptable for the current operational review workflow.

Managers can retrieve updated audit entries when
reopening the relevant page.

No immediate implementation change was requested.

This is a team assessment, not a claim that automatic
refresh behavior was technically corrected.

Formal QA and Product Owner acceptance remain separate.

## 14. Dependency and Coordination Register

| Task | Relationship | Current recorded status |
| --- | --- | --- |
| S4-06 | Product demonstration dependency | PR #348 merged; issue closed; checklist reconciled to 6/6 |
| S4-11 | Fixture dependency | Merged; issue closed |
| S4-21 | Architecture defense dependency | PR #341 merged; issue closed |
| S4-41 | Final implementation dependency | #340, #343 and #342 merged; issue closed |
| S4-28 | QA presentation coordination | Individual rehearsal completed; final evidence pending |
| S4-35 | Docker and fixture coordination | PR #360 merged; exact Final verification separate |
| S4-42 | Frontend presentation coordination | PR #355 merged; live rehearsal completed; runtime confirmed |
| S4-27 | Final test reports | PR #345 merged at fc4cb47 |
| S4-34 | Final README and release | PR #357 merged; release PR #356 pending |
| S4-13 | Contribution and consistency evidence | PR #359 merged; updated audit a112523; independent approval pending |
| S4-09 | Meeting and decision evidence | Rehearsal recorded at c60a12f |
| S4-10 | Progress and impediment evidence | Rehearsal monitoring recorded at 22a683a |

S4-11 merge revision:

545be84898059510add35586c1d82c38620d32bc

The observed develop checkpoint is fc4cb47.

The designated RC and rehearsal revision have
distinct commit identities.

Independent Git comparison confirmed identical tracked
application source code. The differences consist of
documentation and screenshot evidence.

Formal exact-RC and Final release verification remain
separate activities.

## 15. Acceptance Tracking

The December 25 team rehearsal has been completed
with 6/6 attendance, 6/6 individual presentations
and 3/3 reported successful core demo scenarios.

The runbook, expected scenario values, fallback strategy,
meeting findings and supporting evidence are documented.

All 13 acceptance criteria remain subject to final
reconciliation against issue #268.

Outstanding verification includes:

- Detailed actual per-step and final stock measurements.
- Supporting evidence for individual scenario assertions.
- Additional Final feature and defense evidence.
- Official jury presentation duration.
- Verified fallback demonstration availability.
- Independent reviewer approval.
- Applicable exact Final release verification.

Formal QA and Product Owner acceptance remain separate.

Actual jury presentation: NOT YET PERFORMED.


### 15.1 December 26 — Acceptance Criteria Reconciliation

The following reconciliation addresses all 13 acceptance
criteria in issue #268 and the independent review
of runbook v0.8 at revision 2ea49c5.

| ID | Acceptance criterion | Assessment | Evidence and limitations |
| --- | --- | --- | --- |
| AC-01 | Structured jury demonstration runbook | Supported | Sections 2-11 document the demonstration sequence, preparation and recovery strategy. |
| AC-02 | Responsibilities and speaking order for six members | Supported | Section 3 defines the proposed sequence. Official presentation duration remains provisional. |
| AC-03 | Individual contribution demonstration plans | Supported | Section 4 and Section 12.5; all six individual presentations completed during rehearsal. |
| AC-04 | Actual application, API and database | Supported | Sections 12.4 and 12.4.1; presenter-confirmed Docker Compose runtime and isolated jury database. |
| AC-05 | Expected lifecycle and inventory results | Supported | Sections 6-7 document expected values. Actual detailed team stock measurements remain pending. |
| AC-06 | Approved Final product scope coverage | Partially supported | Section 8 defines approved feature coverage. Core scenarios reported PASS; additional feature demonstration evidence remains pending. |
| AC-07 | Architecture, testing, CI, Docker and SonarQube evidence | Supported for presentation planning | Sections 9-10 and 16 identify supporting evidence. Actual rehearsal coverage and exact Final evidence remain separate. |
| AC-08 | Architectural defense question bank | Supported | Section 9 contains 18 questions; architecture defense PR #341 provides additional evidence. |
| AC-09 | Local and recorded fallback plans | Supported; recording linked | Section 11 and #262. Recording revision fc4cb47; independent playback and exact Final verification pending. |
| AC-10 | December 25 rehearsal conducted and recorded | Supported | Sections 12.1-12.7; 90-minute Teams meeting, 6/6 attendance, recording captured and 3/3 core scenarios reported PASS. |
| AC-11 | Findings, corrective actions and outstanding risks | Supported | Sections 13-14 record the audit refresh observation, team disposition and remaining dependencies. No technical correction is claimed. |
| AC-12 | Actual jury status distinguished from rehearsal | Supported | Sections 12 and 15 distinguish completed internal rehearsal from the jury presentation, which has not yet occurred. |
| AC-13 | Independent reviewer approval | Pending approval | Burcu's review findings require reconciliation and subsequent formal approval. |

The assessments above describe the available evidence.
They do not constitute independent reviewer approval
or automatic completion of the issue checklist.

Expected stock values are not substituted for missing
actual team rehearsal measurements.

The internal rehearsal, exact Final verification,
formal QA acceptance and Product Owner acceptance
remain distinct activities.

Review evidence:

- https://github.com/seng321-7th-team/PantryChef/issues/268
- https://github.com/seng321-7th-team/PantryChef/pull/327#pullrequestreview-6514195724
- https://github.com/seng321-7th-team/PantryChef/pull/341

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

### December 25 Rehearsal Evidence

- [Meeting and decision record](https://github.com/seng321-7th-team/PantryChef/commit/c60a12f)
- [Progress and impediment record](https://github.com/seng321-7th-team/PantryChef/commit/22a683a)
- [Individual dry-run worktree revision](https://github.com/seng321-7th-team/PantryChef/commit/26494fa)
- [Merged integration defense](https://github.com/seng321-7th-team/PantryChef/pull/355)
- [Merged backup trial documentation](https://github.com/seng321-7th-team/PantryChef/pull/360)
- [Merged contribution register](https://github.com/seng321-7th-team/PantryChef/pull/359)
- [Merged Final README](https://github.com/seng321-7th-team/PantryChef/pull/357)
- [Merged Final Test Reports](https://github.com/seng321-7th-team/PantryChef/pull/345)
- [Designated RC revision](https://github.com/seng321-7th-team/PantryChef/commit/433090b)
- [Team rehearsal revision](https://github.com/seng321-7th-team/PantryChef/commit/9b2834b)
- [Updated consistency audit](https://github.com/seng321-7th-team/PantryChef/commit/a112523)
- [S4-06 checklist reconciliation](https://github.com/seng321-7th-team/PantryChef/issues/287#issuecomment-8062827328)

Internal evidence:

- Microsoft Teams meeting, December 25, 16:00–17:30 TRT.
- Microsoft Teams meeting recording.
- Bilgesu's screenshot-supported pre-rehearsal PDF guide.
- Tugce Cevik's post-rehearsal technical confirmation.
- Independent Git revision comparison output.

Private recording links and credentials are not included.

### December 26 Review Reconciliation Evidence

- [S4-12 independent review findings](https://github.com/seng321-7th-team/PantryChef/pull/327#pullrequestreview-6514195724)
- [Updated S4-09 meeting and retrospective record](https://github.com/seng321-7th-team/PantryChef/commit/4b090ee)
- [Updated S4-10 progress, impediment and review-SLA record](https://github.com/seng321-7th-team/PantryChef/commit/7b07c4f)
- [S4-42 fallback and Final demo dependency](https://github.com/seng321-7th-team/PantryChef/issues/262)
- [S4-12 acceptance criteria](https://github.com/seng321-7th-team/PantryChef/issues/268)

The December 26 reconciliation documents review
findings without claiming completed Final release
verification, playback validation or formal approval.

## 17. Revision History

| Version | Date | Description |
| --- | --- | --- |
| 0.1 | December 19, 2026 | Initial runbook and rehearsal planning draft |
| 0.2 | December 20, 2026 | Reconciled Docker, README and isolated fixture preparation instructions |
| 0.3 | December 21, 2026 | Updated merged LAN correction and interim E2E CI evidence |
| 0.4 | December 22, 2026 | Reconciled pre-freeze evidence, DevOps walkthrough and Final API scope |
| 0.5 | December 23, 2026 | Reconciled independent LAN verification, current CI and rehearsal dependencies |
| 0.6 | December 23, 2026 | Record scheduled rehearsal time, meeting agenda and reviewed UI evidence |
| 0.7 | December 25, 2026 | Record actual team rehearsal, individual dry run, findings and remaining verification dependencies |
| 0.8 | December 25, 2026 | Reconcile presenter-confirmed runtime, fixture baseline, scenario outcomes and independent RC source comparison |
| 0.9 | December 26, 2026 | Reconcile 13 acceptance criteria, observed stock evidence boundaries, additional demonstration coverage, architecture and fallback video ownership following independent review |
| 0.10 | December 26, 2026 | Reconcile dedicated demo recording and revision verification boundaries |
