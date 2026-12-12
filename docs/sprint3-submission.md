# PantryChef — Sprint 3 Submission Package

## 1. Project Information

| Field | Details |
| --- | --- |
| Course | BM321 — Software Engineering |
| Project | PantryChef |
| Team | Team 7 |
| Sprint | Sprint 3 |
| Submission deadline | December 14, 2026, 23:59 Türkiye time |
| Repository | https://github.com/seng321-7th-team/PantryChef |
| Submission owner | Bilgesu Nacak |
| Assigned reviewer | Burcu Ücük |
| Document version | 0.2 — Updated preliminary submission candidate |
| Preparation date | December 12, 2026 |
| Development baseline | d367a70dc7a31686a475a9afc187acd36d78c0e4 |
| Submission status | In Progress — Not Submitted |

This document consolidates the Sprint 3 deliverables,
individual contributions, technical verification evidence
and final submission requirements.

The preliminary development baseline must not be interpreted
as the final submitted release.

## 2. Team Members and Responsibilities

| Team Member | Role | Primary Responsibilities |
| --- | --- | --- |
| Bilgesu Nacak | Scrum Master & Agile Process Coach | Sprint coordination, RACI, task board, impediment tracking, seed data, demo verification, consistency review and submission |
| Burcu Ücük | Product Owner & Requirements Engineer | MVP scope, backlog, functional and non-functional requirements, UI consistency, form validation and product acceptance |
| Ayşe Dural | Lead Software Architect & Technical Lead | Architecture, API contract, database migrations, authentication, order lifecycle and technical integration |
| Beyzanur Alpay | QA & Test Automation Engineer | Test planning, unit tests, PostgreSQL integration tests, quality metrics, traceability and smoke testing |
| Emre Boz | DevOps & CI/CD Infrastructure Engineer | CI pipeline, coverage gates, branch protection, Docker environment, inventory services and release management |
| Tuğçe Çevik | Implementation & Integration Engineer | Frontend implementation, catalog API, role-specific screens, real-stack integration and UI documentation |

The approved responsibility allocation is documented in
[Sprint 3 RACI Matrix](sprint3-raci.md).

## 3. Mandatory Sprint 3 Deliverables

| ID | Deliverable | Preliminary Status |
| --- | --- | --- |
| D-01 | Working MVP | Implemented and supported by development-stage verification; final release verification pending |
| D-02 | GitHub Actions CI pipeline | Implemented; final release-specific CI evidence pending |
| D-03 | Minimum 50% unit test coverage | Coverage infrastructure implemented; final revision-specific unit-only report pending |

Supporting project management, architecture, requirements,
UI/UX and QA documentation provides traceability but is
not presented as an additional mandatory instructor deliverable.

## 4. MVP Implementation

### 4.1 Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | React and TypeScript |
| Backend | NestJS and TypeScript |
| Database | PostgreSQL 18 |
| Database access | Kysely |
| API specification | OpenAPI 0.4.0 |
| Local deployment | Docker Compose |
| Continuous integration | GitHub Actions |
| Backend testing | Jest |
| Frontend testing | Vitest |

### 4.2 Implemented Functional Scope

The Sprint 3 MVP includes:

- Authentication and role-based authorization.
- Waiter order creation and ingredient reservation.
- Menu availability and available portion calculation.
- Idempotent order submission and recovery safeguards.
- Chef order board and controlled status transitions.
- Physical stock deduction when preparation begins.
- Normal and authorized late cancellation.
- Ingredient and inventory management.
- Recipe management and versioning.
- Menu item creation, editing, archiving and restoration.
- Low-stock alerts and operational history.
- Manager order management and audit log visibility.

The approved MVP scope is defined by the
[Software Requirements Specification](srs.md),
[Product Backlog](product-backlog.md),
[Non-functional Requirements](non-functional-requirements.md)
and [OpenAPI contract](../api/openapi.yaml).

### 4.3 Scope Limitations

Staff administration and other deferred functionality remain
outside the approved MVP scope.

The dedicated Waiter Orders page remains a documented
follow-up. The implemented My open orders workflow
supports the current MVP order-management requirements
within the verified scope.

Remaining limitations must be reconciled against the final
Product Owner acceptance review before submission.

### 4.4 Application Execution

The repository provides a Docker Compose environment
containing web, API and PostgreSQL services.

Follow the configuration and execution instructions in
the [repository README](../README.md).

The documented execution procedure includes:

1. Configure local environment variables using .env.example.
2. Start the application with docker compose up -d --build.
3. Confirm that the three containers are healthy.
4. Execute docker compose exec api npm run seed.
5. Open the configured local web address.
6. Confirm application health and authenticate using a demo account.

The local web address is http://localhost/ unless
WEB_PORT has been configured differently.

No publicly deployed application URL is claimed at this stage.

### 4.5 Demo Verification

The demo seed and lifecycle verification are documented in
[Sprint 3 Demo Scenario](sprint3-demo-scenario.md).

Supporting evidence:

- [Issue #150](https://github.com/seng321-7th-team/PantryChef/issues/150)
- [PR #151](https://github.com/seng321-7th-team/PantryChef/pull/151)
- [PR #239](https://github.com/seng321-7th-team/PantryChef/pull/239)
- [PR #240](https://github.com/seng321-7th-team/PantryChef/pull/240)
- [PR #246](https://github.com/seng321-7th-team/PantryChef/pull/246)
- [Recorded demo evidence](https://github.com/seng321-7th-team/PantryChef/issues/150#issuecomment-7597364299)

The verified Tomato Soup lifecycle demonstrates
ingredient reservation and exactly-once stock consumption.

| Lifecycle State | Physical Stock (g) | Reserved Stock (g) | Available Stock (g) |
| --- | ---: | ---: | ---: |
| Opening stock | 1000 | 0 | 1000 |
| Pending | 1000 | 300 | 700 |
| Preparing | 700 | 0 | 700 |
| Ready | 700 | 0 | 700 |

These results represent the documented development-stage
demo and must not be represented as tests executed on the
final release revision.

### 4.6 Integrated Product Owner Acceptance Evidence

The [Sprint 3 MVP Acceptance Review](testing/sprint3-mvp-acceptance-review.md)
was integrated through [PR #225](https://github.com/seng321-7th-team/PantryChef/pull/225)
at develop revision 9c4372d.

The report records 10/10 successful focused live checks
on application revision a9c98c6.

| Interim Assessment | Count |
| --- | ---: |
| PASS | 9 |
| PARTIAL | 2 |
| BLOCKED | 0 |
| PENDING | 1 |
| FAIL | 0 |
| Total | 12 |

The documented findings dispositions are:

- PO-F01: RESOLVED — Manager Orders live verification.
- PO-F02: ACCEPTED FOLLOW-UP — dedicated Waiter Orders page.
- PO-F03: RESOLVED — successful-submission menu refresh.

The IDEMPOTENCY_KEY_REUSED presentation limitation
remains a documented follow-up.

The interim assessment does not establish unconditional
final MVP acceptance. Final reviewer and release-specific
verification remain subject to the documented requirements.

Comprehensive negative authorization verification was
outside the focused live verification scope.

The formal performance verification protocol was not
executed during these focused UI checks.

The [S3-04 Figma Consistency Review](ui-ux/sprint3-ui-user-story-review.md)
was integrated through PR #207.

The updated development integration baseline is
9c4372d842dbaa80ce639cb79c106595d51eba3b.

[CI #736](https://github.com/seng321-7th-team/PantryChef/actions/runs/49019994045)
completed successfully for this integration baseline.

Final release-specific CI and unit-only coverage
verification remain pending.

## 5. CI and Test Evidence

### 5.1 Continuous Integration

The [GitHub Actions workflow](../.github/workflows/ci.yml)
provides automated verification of:

- Backend build and tests.
- Frontend build and tests.
- OpenAPI lint.
- Docker Compose configuration.
- Documentation links.

Development-stage evidence:

| Evidence | Result |
| --- | --- |
| Development baseline | d367a70dc7a31686a475a9afc187acd36d78c0e4 |
| CI workflow run | [CI #732](https://github.com/seng321-7th-team/PantryChef/actions/runs/49018671778) |
| Workflow conclusion | Success |
| Final release-specific CI | Pending |

### 5.2 Coverage Requirement

The required minimum unit test coverage is 50%.

The combined backend CI coverage includes unit and
PostgreSQL integration tests and must not be substituted
for the separate backend unit-only coverage evidence.

The final unit-only measurement must identify the exact
submitted release revision and provide its report.

| Verification Item | Final Result |
| --- | --- |
| Coverage metric | Line coverage |
| Required threshold | At least 50% |
| Tested release revision | Pending |
| Backend unit-only coverage | Pending |
| Test suites and test count | Pending |
| Coverage report | Pending |
| Final coverage acceptance | Pending |

### 5.3 QA Documentation

- [Software Test Plan](testing/test-plan.md)
- [Test Cases](testing/test-cases.md)
- [Quality Metrics](testing/quality-metrics.md)
- [Requirements–Test Traceability Matrix](testing/traceability-matrix.md)
- [MVP Smoke Test](testing/sprint3-smoke-test.md)

Historical test evidence is retained with its original
scope and tested revision.

Final coverage and release acceptance will be recorded
only after revision-specific verification.

## 6. Individual Contribution Evidence

The following register summarizes assigned responsibilities
and representative implementation, documentation and
verification evidence.

Issue completion represents task status rather than
a quantitative measure of individual effort.

### 6.1 Burcu Ücük

Assigned issues: #124, #125, #129, #153, #154, #155.

Representative contributions:

- MVP scope and requirements refinement.
- [Product Backlog — PR #128](https://github.com/seng321-7th-team/PantryChef/pull/128)
- [FR/NFR refinement — PR #130](https://github.com/seng321-7th-team/PantryChef/pull/130)
- [Ingredient validation — PR #184](https://github.com/seng321-7th-team/PantryChef/pull/184)
- [Recipe validation — PR #231](https://github.com/seng321-7th-team/PantryChef/pull/231)
- [Inventory validation — PR #242](https://github.com/seng321-7th-team/PantryChef/pull/242)
- [Figma consistency — PR #207](https://github.com/seng321-7th-team/PantryChef/pull/207)
- [Product Owner acceptance — PR #225](https://github.com/seng321-7th-team/PantryChef/pull/225)

PR #207 is integrated into develop at the preliminary
baseline. Formal issue closure and final acceptance
activities must be reconciled separately.

### 6.2 Ayşe Dural

Assigned issues: #141, #142, #143, #144,
#145, #146, #147, #148.

Representative contributions:

- [Backend skeleton — PR #149](https://github.com/seng321-7th-team/PantryChef/pull/149)
- [Database migrations — PR #157](https://github.com/seng321-7th-team/PantryChef/pull/157)
- [API alignment — PR #158](https://github.com/seng321-7th-team/PantryChef/pull/158)
- [Authentication — PR #173](https://github.com/seng321-7th-team/PantryChef/pull/173)
- [Order creation — PR #209](https://github.com/seng321-7th-team/PantryChef/pull/209)
- [Order transitions and cancellation — PR #210](https://github.com/seng321-7th-team/PantryChef/pull/210)
- [Architecture updates — PR #228](https://github.com/seng321-7th-team/PantryChef/pull/228)

### 6.3 Beyzanur Alpay

Assigned issues: #194, #195, #196, #197, #198, #199.

Representative contributions:

- [Test plan — PR #200](https://github.com/seng321-7th-team/PantryChef/pull/200)
- [Quality metrics — PR #201](https://github.com/seng321-7th-team/PantryChef/pull/201)
- [Traceability matrix — PR #202](https://github.com/seng321-7th-team/PantryChef/pull/202)
- [MVP smoke test — PR #203](https://github.com/seng321-7th-team/PantryChef/pull/203)
- [PostgreSQL test cases — PR #204](https://github.com/seng321-7th-team/PantryChef/pull/204)
- [Unit test evidence — PR #230](https://github.com/seng321-7th-team/PantryChef/pull/230)

### 6.4 Emre Boz

Assigned issues: #114, #115, #116, #117,
#118, #119, #120.

Representative contributions:

- [Frontend CI — PR #121](https://github.com/seng321-7th-team/PantryChef/pull/121)
- [Coverage gates — PR #137](https://github.com/seng321-7th-team/PantryChef/pull/137)
- [Backend CI — PR #159](https://github.com/seng321-7th-team/PantryChef/pull/159)
- [Docker services — PR #171](https://github.com/seng321-7th-team/PantryChef/pull/171)
- [Recipe and inventory API — PR #188](https://github.com/seng321-7th-team/PantryChef/pull/188)
- [Inventory and audit endpoints — PR #206](https://github.com/seng321-7th-team/PantryChef/pull/206)
- [Docker HTTP configuration — PR #235](https://github.com/seng321-7th-team/PantryChef/pull/235)
- [README — PR #216](https://github.com/seng321-7th-team/PantryChef/pull/216)
- [Final release — PR #245](https://github.com/seng321-7th-team/PantryChef/pull/245)

### 6.5 Tuğçe Çevik

Assigned issues: #133, #135, #140, #156,
#181, #182, #183.

Representative contributions:

- [Frontend session and role routing — PR #187](https://github.com/seng321-7th-team/PantryChef/pull/187)
- [Chef board — PR #191](https://github.com/seng321-7th-team/PantryChef/pull/191)
- [Ingredient and menu endpoints — PR #219](https://github.com/seng321-7th-team/PantryChef/pull/219)
- [Waiter API integration — PR #227](https://github.com/seng321-7th-team/PantryChef/pull/227)
- [Cancellation workflow — PR #237](https://github.com/seng321-7th-team/PantryChef/pull/237)
- [Menu management — PR #238](https://github.com/seng321-7th-team/PantryChef/pull/238)
- [UI documentation — PR #243](https://github.com/seng321-7th-team/PantryChef/pull/243)
- [Manager orders — PR #244](https://github.com/seng321-7th-team/PantryChef/pull/244)
- [Menu refresh and retry — PR #248](https://github.com/seng321-7th-team/PantryChef/pull/248)
- [Real-stack integration evidence](https://github.com/seng321-7th-team/PantryChef/issues/182#issuecomment-7653933545)

### 6.6 Bilgesu Nacak

Assigned issues: #123, #126, #131, #139,
#150, #167, #168.

Representative contributions:

- [RACI matrix — PR #127](https://github.com/seng321-7th-team/PantryChef/pull/127)
- [Sprint planning — PR #132](https://github.com/seng321-7th-team/PantryChef/pull/132)
- [MVP seed data — PR #151](https://github.com/seng321-7th-team/PantryChef/pull/151)
- [Progress records — PR #193](https://github.com/seng321-7th-team/PantryChef/pull/193)
- [Demo verification — PR #239](https://github.com/seng321-7th-team/PantryChef/pull/239)
- [Demo integration evidence — PR #240](https://github.com/seng321-7th-team/PantryChef/pull/240)
- [Opening stock documentation — PR #246](https://github.com/seng321-7th-team/PantryChef/pull/246)
- [Meeting notes — PR #247](https://github.com/seng321-7th-team/PantryChef/pull/247)
- [Task board reconciliation — #123](https://github.com/seng321-7th-team/PantryChef/issues/123#issuecomment-7658004283)
- [Impediment tracking — #139](https://github.com/seng321-7th-team/PantryChef/issues/139#issuecomment-7658105405)
- [Independent S3-04 review — #207](https://github.com/seng321-7th-team/PantryChef/pull/207#pullrequestreview-6314973886)
- [S3-36 post-merge review — #243](https://github.com/seng321-7th-team/PantryChef/pull/243#issuecomment-7658613069)
- [README review — #216](https://github.com/seng321-7th-team/PantryChef/pull/216#pullrequestreview-6315012224)

## 7. Final Release Information

| Field | Status |
| --- | --- |
| Release integration PR | [#245](https://github.com/seng321-7th-team/PantryChef/pull/245) |
| Target branch | main |
| Planned tag | sprint-3 |
| Final release commit SHA | Pending |
| Verified tag reference | Pending |
| Published GitHub Release URL | Pending |
| Final CI evidence | Pending |
| Final unit-only coverage report | Pending |

The release tag and commit SHA must identify the same
submitted MVP version.

Release-specific evidence may be added to the release
record or submission documentation after tag creation.
Such later documentation must not be misrepresented as
part of the already tagged source revision.

## 8. Final Consistency Review

The final submission depends on the completion of
[S3-12 — Issue #167](https://github.com/seng321-7th-team/PantryChef/issues/167).

Preliminary issue-status snapshot on December 12, 2026:

| Team Member | Assigned Issues | Closed Issues |
| --- | ---: | ---: |
| Burcu Ücük | 6 | 4 |
| Ayşe Dural | 8 | 8 |
| Beyzanur Alpay | 6 | 6 |
| Emre Boz | 7 | 6 |
| Tuğçe Çevik | 7 | 7 |
| Bilgesu Nacak | 7 | 2 |
| Total | 41 | 33 |

Preliminary issue completion rate: 80.49%.

This is a dated coordination snapshot, not the final
release or submission status.

Before submission, the final consistency review must
verify mandatory deliverables, release identity,
CI results, unit-only coverage, contribution evidence
and the resolution of remaining relevant findings.

## 9. Final Submission Checklist

- [x] Team members, responsibilities and repository recorded.
- [x] Three mandatory Sprint 3 deliverables identified.
- [x] Preliminary implementation evidence collected.
- [x] Representative contribution references collected for all six members.
- [x] Development-stage CI evidence identified.
- [ ] Final MVP acceptance verified.
- [ ] Final release integration completed.
- [ ] Release commit SHA and sprint-3 tag verified.
- [ ] Successful release-specific CI evidence recorded.
- [ ] Minimum 50% unit-only coverage verified.
- [ ] Final coverage report linked.
- [ ] Final S3-12 consistency review completed.
- [ ] Submission documentation approved by Burcu Ücük.
- [ ] Final submission package uploaded to Microsoft Teams.
- [ ] Submission confirmation recorded.

## 10. Submission Confirmation

| Field | Status |
| --- | --- |
| Submission platform | Microsoft Teams |
| Submission owner | Bilgesu Nacak |
| Assigned reviewer | Burcu Ücük |
| Approved submission package | Pending |
| Submitted release | Pending |
| Submission date and time | Pending |
| Submission confirmation | Pending |
| Final status | Not Submitted |

This preliminary document does not constitute a final
release approval or a completed Microsoft Teams submission.

Issue #168 remains open until all applicable acceptance
criteria and submission confirmation are satisfied.
