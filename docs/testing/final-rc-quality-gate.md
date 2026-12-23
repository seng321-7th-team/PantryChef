# S4-26 — Final Release Candidate QA Quality Gate

Owner: Beyzanur Alpay (@beyzanuralpayy) · Independent reviewer: Burcu (@burcucuk5) · [#301](https://github.com/seng321-7th-team/PantryChef/issues/301). Candidate due 24 December 2026, 18:00 TRT; review due 25 December 2026, 18:00 TRT.

**QA decision: HOLD — RC not yet designated and mandatory exact-RC evidence incomplete.**

Assessment prepared 22 December 2026. The requirements baseline is frozen; the scheduled feature freeze is 23 December, 20:00 TRT. Green develop checks and the completed S4-23/24/25 tasks provide provisional evidence. No formal Final RC acceptance or release authorization is issued. No tests were rerun to prepare this report.

## 1. Candidate identity and decision authority

| Identity | Recorded value |
| --- | --- |
| Requirements freeze | [#267](https://github.com/seng321-7th-team/PantryChef/issues/267), [completion record](https://github.com/seng321-7th-team/PantryChef/issues/267#issuecomment-7925414035), frozen v1.0 via #339 at [5091adb0b70f5e727056d5646f4330c48e2930a1](https://github.com/seng321-7th-team/PantryChef/commit/5091adb0b70f5e727056d5646f4330c48e2930a1). Approved scope changes require PO change control. |
| Current API | 0.5.1 via [#335](https://github.com/seng321-7th-team/PantryChef/pull/335); reservation GET operations are explicitly planned/unimplemented and excluded from delivered functionality under the [#310 QA scope confirmation](https://github.com/seng321-7th-team/PantryChef/pull/310#issuecomment-7922447483). Actual atomic reservation, stock movements and persisted history remain mandatory. |
| Provisional develop SHA | [76b9f802208d3cffdb9228eb0e9c50d49b4da9a9](https://github.com/seng321-7th-team/PantryChef/commit/76b9f802208d3cffdb9228eb0e9c50d49b4da9a9), historical develop run #961; see D2 below for the latest provisional snapshot. |
| Feature freeze SHA and time | PENDING — scheduled 23 December 2026, 20:00 TRT; Bilgesu / technical owners record actual freeze. |
| Evaluated RC SHA / source ref / release candidate decision record | PENDING — Emre and team designate candidate; QA must verify the full SHA and identity before assessment. |
| RC environment | PENDING — record runner OS, software/browser versions, DB/Compose version, deployment host/resources, fixture/reset identity, commands and actual elapsed times; retain separate manual and performance environments. |
| Final tag, main SHA, release PR, GitHub Release | PENDING — [#275](https://github.com/seng321-7th-team/PantryChef/issues/275) owns creation after reviewed RC and product acceptance. No final-v1.0.0 tag was found as of this assessment. |
| Independent QA and PO decisions | QA HOLD (this provisional assessment); Burcu's independent #301 review pending; #285 product acceptance separate and pending. |

Authorities: [Final QA plan](final-test-plan.md), [43-case acceptance matrix](final-acceptance-matrix.md), [frozen requirements](../sprint4-requirements-freeze.md), [NFR specification](../non-functional-requirements.md), [task register](../sprint4-task-register.md), [CI policy and QA confirmation](https://github.com/seng321-7th-team/PantryChef/issues/273#issuecomment-7960301206), [Sonar policy](../devops/sonarqube.md) and [git workflow](../git-workflow.md).

Decision rules:

- PASS: the designated exact RC has all mandatory checks, reports and reviewed acceptance evidence, with no critical unresolved defects. The PO independently reviews this assessment.
- HOLD: missing RC identity, incomplete or inconclusive required evidence, outstanding review/dependency, or unresolved disposition. A preparatory green result cannot satisfy an RC row on its own.
- FAIL: a verified mandatory threshold/test failure, security bypass, data corruption/loss, partial commit, oversell, duplicate consumption or broken critical journey. Record owner, impact and remediation, and retest on a new exact revision before reassessing.
- PR Chromium/Firefox and Sonar are advisory under the agreed policy. A red PR job must be investigated and genuine failures corrected; document runner-related retries. All eight jobs must pass on the RC, including both browser jobs. A Sonar gate exception may be used only where policy permits, with explicit written authorization and QA review under #274. A critical security/data-integrity finding or failed mandatory Final test cannot be waived. Unit-only line coverage ≥50% remains independent.
- Every RC row below is pending until candidate evidence is attached. Completed task acceptance and historical execution are valid evidence for their own revisions only. Do not mark the matrix's unexecuted variants PASS.

## 2. Exact-SHA evidence register (provisional)

### Historical develop checks D1

[CI #961, run 51122002607, attempt 1](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607) is a successful **develop push**, exact tested SHA `76b9f802208d3cffdb9228eb0e9c50d49b4da9a9`, 22 December 2026 20:22:54–20:30:01 TRT (17:22:54–17:30:01 UTC). The job records and available archives were inspected; no new execution was initiated. All eight jobs completed successfully. The report XML and Markdown carry matching test counts; the coverage-summary JSON and LCOV line denominators were independently cross-checked. The workflow source at the tested revision documents its runner and configured software; do not infer actual RC hardware from this preparation run.

| ID / check | Actual result on this develop SHA | Evidence link | RC status |
| --- | --- | --- | --- |
| E01 OpenAPI lint | PASS | [Job](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/job/157869809414) | NOT RUN on RC |
| E02 Backend build/typecheck/lint/unit-only | PASS; backend/src unit-only line coverage **83.04%** (2,170 / 2,613 lines); ≥50% gate passed. Separate unit-only test step successful. | [Backend job](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/job/157869810126), [backend-unit-coverage](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/artifacts/17574318272) | NOT RUN on RC |
| E03 PostgreSQL integration | 40 files, **379/379 PASS**, 0 failures/errors/skips, 46.2 s JUnit. Real PostgreSQL integration step and summary/upload passed. | [Integration XML/Markdown](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/artifacts/17574691136) | NOT RUN on RC |
| E04 Backend combined coverage | 96.90% line coverage (2,532 / 2,613); combined test step PASS. Report separately from E02 and E03. | [backend-coverage](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/artifacts/17573263612) | NOT RUN on RC |
| E05 Frontend build/test | PASS; line coverage 97.35% (3,429 / 3,522). | [Frontend job](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/job/157869810390), [frontend-coverage](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/artifacts/17573643933) | NOT RUN on RC |
| E06 Chromium browser | 6 files, **11/11 PASS**, 0 failures/errors/skips, 89.7 s JUnit; XML/Markdown/HTML present. | [Chromium job](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/job/157869810371), [artifact](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/artifacts/17574012346) | NOT RUN on RC |
| E07 Firefox browser | 6 files, **11/11 PASS**, 0 failures/errors/skips, 86.6 s JUnit; XML/Markdown/HTML present. | [Firefox job](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/job/157869810502), [artifact](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/artifacts/17574248639) | NOT RUN on RC |
| E08 Docker Compose check | PASS; CI check only. Independent clean-machine start, restart/recreate and restore are E14. | [Compose job](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/job/157869809978) | NOT RUN on RC |
| E09 Docs link check | PASS | [Job](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/job/157869809892) | NOT RUN on RC |
| E10 Sonar | Analysis job and commit check Quality Gate passed. Final detailed metrics and dispositions pending #274. | [Analysis job](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/job/157872026901), [develop dashboard](https://sonarcloud.io/dashboard?id=seng321-7th-team_PantryChef&branch=develop) | NOT RUN on RC |

The 22 successful browser executions above cover 11 unique scenarios across two browsers; they are not 22 unique test cases. All three report archives had zero failed/skipped cases. Run #961 is attempt 1; job-level retries beyond the exposed metadata were not independently audited. [Emre’s #961 verification](https://github.com/seng321-7th-team/PantryChef/pull/345#issuecomment-7971443769) on the D1 SHA records unit-only 72 suites / 1,245 PASS / 9.9 s; combined 121 suites / 1,965 PASS / 51.5 s; frontend 63 files / 1,195 PASS / 39.0 s; Sonar analysis 4225fa3c-53fe-46c1-811a-0dee57dc6320, zero open issues, 94.5% overall coverage, 0.5% duplication and A ratings. Exact RC counts and analysis remain pending. Coverage percentages above are each artifact's line percentage (displayed to two decimals), not Sonar overall or new-code coverage.

### Updated provisional develop snapshot D2 — 23 December 2026

[CI #1002](https://github.com/seng321-7th-team/PantryChef/actions/runs/51383076990), push attempt 1, tested SHA `d836958ff619588093a76a7deff2172c27ee4341`, 19:33:47–19:41:53 TRT: **8/8 jobs PASS**, Sonar Quality Gate PASS. This is independent of the historical #961 snapshot and is not a designated RC or Final tag.

| Check | Observed result | Evidence |
| --- | --- | --- |
| PostgreSQL integration | 379/379 PASS, 40 files, 0 failures/skips, 66.7 s | [JUnit XML/Markdown](https://github.com/seng321-7th-team/PantryChef/actions/runs/51383076990/artifacts/17684246096) |
| Chromium | 11/11 PASS, 6 files, 0 failures/skips, 65.9 s | [XML/Markdown/HTML](https://github.com/seng321-7th-team/PantryChef/actions/runs/51383076990/artifacts/17682629672) |
| Firefox | 11/11 PASS, 6 files, 0 failures/skips, 92.6 s | [XML/Markdown/HTML](https://github.com/seng321-7th-team/PantryChef/actions/runs/51383076990/artifacts/17684337771) |
| Backend unit-only | 83.04% lines (2,170/2,613), ≥50% gate PASS | [Coverage](https://github.com/seng321-7th-team/PantryChef/actions/runs/51383076990/artifacts/17684081547) |
| Backend combined | 96.90% lines (2,532/2,613) | [Coverage](https://github.com/seng321-7th-team/PantryChef/actions/runs/51383076990/artifacts/17684580821) |
| Frontend | 97.35% lines (3,429/3,522) | [Coverage](https://github.com/seng321-7th-team/PantryChef/actions/runs/51383076990/artifacts/17682289821) |

D2 unit/combined/frontend test counts and detailed Sonar metrics were not independently extracted. Do not carry D1 counts, timings or Sonar metrics forward. Both browser jobs cover the same 11 scenarios. All exact-RC and Final-tag checks remain pending.

### Independently accepted component evidence and outstanding external evidence

| ID / source | Tested revision and result | Status for RC / owner |
| --- | --- | --- |
| E11 [#298 integration](https://github.com/seng321-7th-team/PantryChef/issues/298#issuecomment-7923200829) | [#325](https://github.com/seng321-7th-team/PantryChef/pull/325) merged at `a09b74b82fbae6f6446b6cc5b058024ab6cf32dc`; [CI #927](https://github.com/seng321-7th-team/PantryChef/actions/runs/50873455394) 379/379, 40/40 files plus separate Q01 checks in [regression guide](final-integration-regression.md). | Closed task; reconcile actual RC JUnit and scenario run, QA / Ayşe. |
| E12 [#299 browser](https://github.com/seng321-7th-team/PantryChef/issues/299#issuecomment-7959976924) | [#337](https://github.com/seng321-7th-team/PantryChef/pull/337) merged at `25683fa2ef508720748f894f177b6be21bf4a2a3`; [CI #959](https://github.com/seng321-7th-team/PantryChef/actions/runs/51116112038) 11/11 each; [guide](final-e2e-testing.md) links earlier #914/#927 and reviewed scope. | Closed task; preserve prior evidence, record exact RC report separately. Native branded Chrome/Firefox and additional manual/LAN verification were not established by these Playwright-managed runs. QA / Tuğçe. |
| E13 [#300 performance](https://github.com/seng321-7th-team/PantryChef/issues/300#issuecomment-7960890725) | Measured SHA `313ae8efc64cdcd4ead9ce718e83ec10608a3741`; [#331](https://github.com/seng321-7th-team/PantryChef/pull/331) independently approved and merged at D1 develop SHA. 20 VU, 60/300 s, 5,740/5,740 measured, p95 orders 98.798 ms, inventory 92.811 ms, create 124.233 ms, 0% errors, zero invariant violations, 1,380 reconciled POSTs across both phases. [Report](final-performance-verification.md), [raw archive](evidence/s4-25-formal20261221a.tar.gz), SHA-256 `c371cea836c7f484f9e591f8d7d6d527e7d84d3d1d68b42fa5103d7b437d973b`. | Closed task, measured PASS on own SHA. RC equivalence PENDING; Emre checks application/API/fixture/Compose diff and environment; QA repeats affected measurements if material differences. |
| E14 [#276 Docker/persistence/recovery](https://github.com/seng321-7th-team/PantryChef/issues/276) | [#352](https://github.com/seng321-7th-team/PantryChef/pull/352) merged trial evidence: Windows 11 isolated DIND, `c66e71b` clean startup 148 s, restart/down/up retained data, each killed container healthy within 4.2 s, restore after data deletion 3.5 s and after new volumes 18 s; upgrade from sprint-3 on `1a99bb4` preserved old values in 14 tables. [Secret scan trial](https://github.com/seng321-7th-team/PantryChef/issues/276#issuecomment-7962567895) on 76b9f80 found no actual secrets. Exact-RC clean-machine, RPO/RTO, restore/restart, secrets and independent review pending. | OPEN; exact-RC evidence pending, Emre / Tuğçe. |
| E15 [#261 UI smoke](https://github.com/seng321-7th-team/PantryChef/issues/261) | [#342](https://github.com/seng321-7th-team/PantryChef/pull/342) is review-ready: initial d59744c tour checks 1–7 PASS and 8–9 partial; owner reports fresh real-stack order/cancel/late-cancel, audit, Staff permission, History and adjustment checks plus 16 responsive screenshots on `c66e71bc4815fa94e104835b216d6a8746674597`. Pre-freeze comparison at a867e7f found no application/API changes; exact-RC comparison and independent review pending. | OPEN; Tuğçe / Bilgesu. |
| E16 [#274 Sonar/debt](https://github.com/seng321-7th-team/PantryChef/issues/274) | [#351](https://github.com/seng321-7th-team/PantryChef/pull/351) merged export tooling; trial on `1a99bb4` gate passed, 56 findings (25 fixed, 30 accepted, 1 false positive), zero open. [#353](https://github.com/seng321-7th-team/PantryChef/pull/353) follow-up remains open. Exact-RC/Final analysis ID, PDF/JSON and reviewed dispositions pending. | OPEN; Emre / Ayşe. |
| E17 [#282 UI/business acceptance](https://github.com/seng321-7th-team/PantryChef/issues/282) / [#285 Product Acceptance](https://github.com/seng321-7th-team/PantryChef/issues/285) | [PO v0.6 record](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7996446373): [F-02](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7964316713) four scoped Windows Chrome 1440×900 visual checks on `b7dfa33` (ambiguous cancellation, expired retry, duplicate warning, sign-out Stay) PASS with intercepted/simulated conditions; not full real-stack or RC evidence. F-05: [backend](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7964098029) on 76b9f80 reports 19 dev-only advisories, zero production; [frontend](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7964900470) zero advisories, with RC disposition pending. [F-07](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7996181759) on `c1ab597ffe828c66f4a11e0541fa6273afa9231b` real iPhone 12 Safari 27.3 plain HTTP LAN Waiter login/order/cancel 200/201/200; PO scoped acceptance, other roles/browsers and RC not verified. F-01/F-03 and remaining manual/independent acceptance require reconciliation. | OPEN; PO / technical owners, exact-RC independent acceptance pending. |
| E18 [#273 CI policy](https://github.com/seng321-7th-team/PantryChef/issues/273) | [DevOps policy](https://github.com/seng321-7th-team/PantryChef/issues/273#issuecomment-7924756389) and [QA confirmation](https://github.com/seng321-7th-team/PantryChef/issues/273#issuecomment-7960301206) complete; #333 merged. | CLOSED / Completed (6/6), [Emre's closure record](https://github.com/seng321-7th-team/PantryChef/issues/273#issuecomment-7961918514), 22 December. The infrastructure prerequisite is satisfied; actual exact-RC CI, reports and rerun dispositions remain pending under #275. |

Sonar policy: Sonar way new-code ratings A, 100% Security Hotspot review, coverage ≥80%, duplication ≤3%. The historic coverage-enabled baseline was 51 issues and 94.6% overall (40b2a50, [baseline](https://github.com/seng321-7th-team/PantryChef/issues/271#issuecomment-7768645872)). The 30 accepted findings are not silently dropped from the debt report; verify their rationale, severity, impact and ownership on RC. No RC exception has been granted in this assessment.

## 3. Exact-RC QA checklist

The following checklist is for the designated RC only; all boxes remain unchecked. Scope IDs refer to the existing [Final acceptance matrix](final-acceptance-matrix.md). Establish actual results for each applicable critical variant; record partial and omitted variants separately (never count an unavailable endpoint as implemented). Record exact SHA, fixture/environment, run/attempt, owner, expected versus actual, result, artifact links and defects for each check.

| Required check | Criterion / matrix | Provisional verification / current gap | RC completion owner and evidence |
| --- | --- | --- | --- |
| [ ] Candidate identity, freeze record and change audit | AC1, G01 | Current develop known; freeze/RC PENDING | Bilgesu / Emre designate exact SHA; QA records environment, CI run IDs and all changed paths. |
| [ ] All eight CI jobs and all reports | AC1/3/4, Q05 | E01–E10 green on develop; RC NOT RUN | Emre runs RC CI: OpenAPI, frontend, backend, Compose, Chromium, Firefox, docs, Sonar; include rerun reasons and report links. |
| [ ] Independent backend unit-only gate ≥50% | AC3, NFR-14, Q05 | E02 PASS 83.04% provisional | QA/Emre verify actual RC source denominator, separate unit invocation, coverage archive and gate; separately list combined and frontend coverage. |
| [ ] Transactional integrity, overselling, rollback, recipe and history | AC2, A03–A06/A08–A10, O01–O12, S04 | E03/E11 PASS scoped regression | QA/Ayşe verify RC JUnit, persisted stock/reservation/movement/audit checks and negative cases (including shared last stock, duplicate/retry, cancellation/READY and controlled failures). |
| [ ] Role authentication, negative authorization, Staff and error contract | AC2, A01/A02, S01–S05, Q01/Q03 | E03/E06/E07/E11/E12 scoped PASS | QA/Ayşe/Tuğçe reconcile implemented API 0.5.1 and current account/role rules; separate unavailable reservation-read Manager 404 availability check from implemented endpoint evidence. Capture zero unintended changes. |
| [ ] Critical user journeys in both browser engines and manual UI smoke | AC2, A01–A08, O01/O03–O10/O13, S01–S03, Q02, G02/G03/G05 | E06/E07 PASS for 11 scenarios each; E15/E17 partial/missing | QA/Tuğçe/Burcu run or reconcile exact-RC browser and manual roles, polling, low-stock, loading/error/recovery, responsive/keyboard and UI compatibility. Label native/LAN/manual limitations and get documented disposition if permitted. |
| [ ] Clean-machine one-command start, migrations and retained state | AC2, Q08, G01 | E08 CI PASS; no exact-RC independent clean start or upgrade/persistence evidence | Emre/Ayşe supply clean environment and populated upgrade sentinel evidence, health, API/UI, migration/rollback integrity, restart/recreate and recovery logs. |
| [ ] Backup/restore and secrets | AC2/4, Q03/Q07, NFR-16/17 | E14 incomplete; RC NOT RUN | Emre records actual backup timestamp, restore into isolated DB, RPO ≤24 h, RTO ≤30 min, failed-container recovery, sentinel rows/inventory/audit, redacted logs and secret scan. |
| [ ] NFR-01/02 performance and integrity | AC4, Q06 | E13 PASS on measured SHA; RC equivalence PENDING | Emre compares exact RC application, API/fixture/Compose paths and runtime conditions; QA reruns affected checks only if needed. ≥200 successful samples/endpoint, GET p95 ≤2 s, POST p95 ≤3 s, errors/timeouts ≤1%, zero invariant violations. |
| [ ] Sonar and debt disposition | AC4, Q09 | E10 gate PASS provisional; E16 report pending | Emre/Ayşe attach exact-RC Sonar gate, analysis ID, ratings/coverage/duplication/hotspots, debt time/ratio, PDF/JSON and reviewed issue dispositions; QA validates any permissible exception. |
| [ ] Defect, flaky, skip and retest register | AC4/5, G04 | E03/E06/E07 report zero failed/skipped, E17 open findings | QA/PO and technical owners document each finding, reproduce impact, classify, assign, retest affected flows and check adjacent regression. No critical failures accepted. |
| [ ] QA decision and independent review | AC5/6, G04/G05 | HOLD; this is the preparation document | QA signs verdict against complete checklist and full tested SHA; Burcu independently reviews #301. Product acceptance #285 and release authorization follow separately. |
| [ ] Final tag evidence handoff | AC6, G06 | PENDING — no Final release tag | QA/Emre reconcile #302 and #275 against the tag SHA, artifacts, approvals and deadlines. |

### Candidate execution record (complete before changing HOLD)

For each checklist row, append a record with these columns; the blank template carries no execution result.

| Check ID | Matrix ID / requirement | Full checked-out SHA / tag | Run ID / attempt / environment / fixture | Expected → actual | PASS / FAIL / INCONCLUSIVE / NOT RUN | Count / duration / evidence links | Defect / retest / owner |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Pending | Pending | Pending | Pending | Pending | NOT RUN | Pending | Pending |

For manual checks record executor and observed steps/outputs. For CI record push or PR merge SHA explicitly. For a new RC SHA, compare the prior candidate and map changed paths to affected checks; repeat the eight RC CI jobs and applicable impacted manual/performance/recovery checks, and preserve previous failed/skipped/rerun evidence. Never transfer a PASS label only because the branch is green or a reviewer approved an earlier revision.

## 4. Blockers, retest ownership and disposition

| ID | Release impact / evidence gap | Required next action and closure |
| --- | --- | --- |
| B01 | HOLD — feature freeze/RC SHA not yet recorded | Bilgesu/Emre designate candidate after 23 Dec 20:00 TRT; QA verifies exact SHA/environment before running or accepting evidence. |
| B02 | HOLD — RC CI coverage, JUnit and browser artifact identity missing | Emre/#275 and QA attach all eight successful exact-RC jobs, unit-only gate and separate report artifacts; record retries. #273 is closed and supplies infrastructure/policy evidence. |
| B03 | HOLD — exact-RC UI smoke and remaining scoped UI/advisory dispositions | Tuğçe / Burcu / technical owners reconcile E15/E17 on RC; documented F-02, F-05 and F-07 evidence is provisional and scope-limited. |
| B04 | HOLD — exact-RC independent clean-machine, migration, backup/restore, recovery and secrets evidence | Emre/#276 and Ayşe reconcile E14 trial against candidate, record actual RPO/RTO, state sentinels and independent review. |
| B05 | HOLD — final Sonar/debt evidence | Emre/#274 publishes exact RC analysis, baseline and PDF/JSON, Ayşe review; QA confirms any explicitly permissible exception. |
| B06 | HOLD — formal performance evidence belongs to measured pre-RC SHA | Emre compares exact RC to `313ae8e`. Current develop differences include frontend UI/client changes and API 0.5.1 reservation-read metadata; at the performance task's closure the measured direct nginx/API/PostgreSQL path, backend runtime, fixtures and Compose were unchanged. Record actual RC-specific equivalence and repeat affected measurements only if material. |
| B07 | HOLD — final QA/PO review and tag identity | Burcu independently reviews #301 once blockers clear; #285 is separate product acceptance including all 12 Sprint 3 PO criteria and newly approved Final criteria; Emre/#275 creates release only after gate. QA/#302 reconciles final tag evidence. |

No mandatory failure on the inspected develop run was observed. Findings and unknowns remain open until their own evidence/disposition; there is no blanket acceptance of the 30 historical Sonar accepted entries, all F-02 visual cases or the missing RC evidence. An unresolved critical issue or failed mandatory threshold yields FAIL; a missing or inconclusive check retains HOLD. No exception is recorded for this RC.

## 5. Acceptance criteria and Definition of Done mapping

| #301 criterion | Current assessment | Closure condition |
| --- | --- | --- |
| AC1 exact RC SHA, environment, tests and artifacts | PARTIAL — provisional register E01–E18, B01/B02 | Designated candidate and complete exact-RC evidence. |
| AC2 critical workflows, authorization, inventory, migration, Docker | PARTIAL — automated develop evidence; B03/B04 | All applicable critical RC rows recorded and passing. |
| AC3 independent ≥50% unit-only and integration/E2E | PARTIAL — develop gate PASS, RC NOT RUN | RC gate plus all required JUnit and browser reports. |
| AC4 performance, Sonar, outcomes/flakiness | PARTIAL — scoped measured results and provisional analysis; B05/B06 | RC performance equivalence/retest, Sonar disposition, failures/skips/reruns documented. |
| AC5 release blocker rule | HOLD recorded | Zero unresolved critical defects, missing required evidence or failed mandatory checks before PASS recommendation. |
| AC6 decision, exceptions, retest and final-tag handoff | PARTIAL — HOLD, blocker register and handoff prepared | Resolve blockers, record actual decision and PO review, track #302/#275 handoff. |

Definition of Done: **PENDING.** Independent PO review and a decision backed by exact candidate execution are still required. The present HOLD assessment is valid as a status report; it cannot serve as release GO. A denied or incomplete gate is documented and escalated to the appropriate owners. No issue checklist or Final matrix status was changed by this draft.

## 6. Final tag verification handoff

- By feature freeze (23 December, 20:00 TRT): Bilgesu records actual freeze and Emre identifies candidate; QA records exact SHA, environment and relevant changes. Maintain any post-freeze changes through approved process and retest.
- On 24 December: Beyzanur consolidates exact candidate evidence in this register, resolves B01–B06 and records actual QA PASS/HOLD/FAIL; Burcu independently reviews by 25 December, 18:00 TRT. Burcu's S4-05 acceptance and independent QA review (#285) are separate from this gate.
- Emre under [#275](https://github.com/seng321-7th-team/PantryChef/issues/275) verifies the accepted candidate on the actual main/release-tag SHA, all eight CI checks and actual Sonar analyses, attaches source ZIP and required evidence, and protects final-v1.0.0; Bilgesu independently reviews. If merge/tag SHA differs from the RC, resolve the difference and execute/reconcile applicable checks against the final commit before claiming Final PASS. Never use the preparation SHA or a PR merge SHA as tag identity.
- Beyzanur under [#302](https://github.com/seng321-7th-team/PantryChef/issues/302) maintains Final reports and requirement-to-test traceability for the exact release SHA. Emre supplies final CI, unit-only/combined/frontend coverage, integration, browser and Sonar exports. Link measured performance plus signed RC equivalence or new impacted measurements, manual UI/Docker/restore evidence and actual acceptance findings. Record date, SHA, run/attempt, duration, counts and artifact access. Preserve Sprint 3 baseline (84.27% unit-only, 12/12 MVP) as historical only.
- Archive CI report ZIPs before retention expiry, retain source run IDs and SHA-256 manifests, verify downloads, redact credentials/traces before sharing and attach required release assets. Prior E2E CI #914/#927/#959 artifact backups were retained during #299 closure; current and final-run artifacts need their own preserved copies. Do not overwrite prior evidence.
- Final QA evidence must reach [#277](https://github.com/seng321-7th-team/PantryChef/issues/277) consistency audit by **26 December 2026, 12:00 TRT**; communicate blocking discrepancies before [#289](https://github.com/seng321-7th-team/PantryChef/issues/289) submission authorization. Actual release SHA/tag, final execution and approvals remain PENDING.

**Current QA recommendation: HOLD.** No release is authorized by this provisional record.
