# S4-28 — QA defense and individual evidence

Owner: Beyzanur Alpay (@beyzanuralpayy), QA & Test Automation Engineer · Reviewer: Bilgesu Nacak (@BilgesuNacak) · [#303](https://github.com/seng321-7th-team/PantryChef/issues/303). Candidate due 25 December 2026, 18:00 TRT; review due 26 December 2026, 18:00 TRT.

**Defense draft — 26 December 2026. QA HOLD.** The designated RC is [`433090b5889fe8b30b52ea3088033ca9344c2582`](https://github.com/seng321-7th-team/PantryChef/commit/433090b5889fe8b30b52ea3088033ca9344c2582). The team rehearsal is recorded in section 8. Independent Scrum Master review, Final release evidence and the official jury outcome remain PENDING. This update uses existing evidence.

Use [RC CI #1010](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571) for the technical walkthrough. The [merged report](https://github.com/seng321-7th-team/PantryChef/blob/fc4cb47/docs/testing/final-test-reports.md) indexes the evidence. The tested RC, the rehearsal checkout, the report publication revision and the eventual Final tag have distinct purposes.

## 1. Jury presentation — proposed three-minute QA segment

The [team runbook v0.8](https://github.com/seng321-7th-team/PantryChef/blob/2ea49c5/docs/sprint4-jury-demo-runbook.md#L31-L66) places QA fifth in a proposed 20-minute session. The official allocation is pending. These times are speaking targets. The rehearsal record gives no individual duration.
| Time | What to show | Short English speaking notes |
| --- | --- | --- |
| 0:00–0:45 | Four sprints · [contribution register](https://github.com/seng321-7th-team/PantryChef/blob/fc4cb47/CONTRIBUTIONS.md) | “In Sprint 1, I reviewed acceptance criteria for testability. I checked that the order workflow was consistent. In Sprint 2, I prepared the QA deliverables under issue 81. I submitted them in PRs 82 and 93. In Sprint 3, I wrote the test plan and automated unit tests. I mapped the requirements and ran the MVP smoke test. In Sprint 4, I added PostgreSQL regression tests and browser tests. I measured performance and prepared the release assessment.” |
| 0:45–1:30 | Last stock, rollback and retry | “What happens when ten orders compete for three portions? The database test expects three successes and seven conflicts. My rollback test forces a failure after reservation. It checks that the order and stock changes disappear together. In the browser, I lose the response after the API creates the order. Retrying with the same key leaves one order and one reservation.” |
| 1:30–2:30 | RC reports and measured performance | “On the release candidate, all eight CI jobs passed. PostgreSQL passed 379 tests. Chromium and Firefox each passed the same eleven scenarios. Backend unit tests alone covered 83.04 percent of lines, above the 50 percent minimum. The performance run used a separate revision. With twenty users, all 5,740 measured requests succeeded. The slowest endpoint at the 95th percentile took about 124 milliseconds. We accepted that evidence for this candidate after comparing the workload and runtime.” |
| 2:30–3:00 | QA decision | “My recommendation is HOLD. We still need to confirm the required browser, keyboard and responsive checks and when logout needs confirmation. Product acceptance and independent review are pending. We must verify the final tag and its own reports before claiming release success.” |

Use the recorded reports for the QA segment. Tuğçe owns the live demonstration. The technical examples below support questions after the timed segment.

## 2. Test strategy, business risks and traceability

| Layer | Representative risk and method | Evidence |
| --- | --- | --- |
| Unit/component | Validation, authorization decisions, error mapping, retry-state and UI component behavior; independent backend unit-only gate ≥50%. | [QA plan](final-test-plan.md), [CI policy](https://github.com/seng321-7th-team/PantryChef/issues/273#issuecomment-7960301206), coverage artifacts below. |
| Real PostgreSQL integration | Atomic reserve/consume/release, rollback, concurrency, idempotency, audit and authorization. Run in isolated migrated schemas; reuse owner tests and add specific missing regressions. | [Regression report](final-integration-regression.md), [#325](https://github.com/seng321-7th-team/PantryChef/pull/325). |
| Browser real stack | User-facing role journeys and feedback; HTTP through real frontend/API/DB, independent clean fixture per engine, accessible locators and controlled client response loss. | [E2E guide](final-e2e-testing.md), [#328](https://github.com/seng321-7th-team/PantryChef/pull/328), [#337](https://github.com/seng321-7th-team/PantryChef/pull/337). |
| Formal performance | NFR-01/02 endpoint latency, success samples, failure budget and independently reconciled inventory invariants. | [Performance report](final-performance-verification.md), [#331](https://github.com/seng321-7th-team/PantryChef/pull/331). |
| Release and operational evidence | Exact SHA, all eight CI jobs, independent coverage gate, Sonar, clean Docker, migration/persistence, backup/recovery, UI smoke, reviewed defects and release tag. | [#301 / Ready #344](https://github.com/seng321-7th-team/PantryChef/pull/344), [#302 / merged #345](https://github.com/seng321-7th-team/PantryChef/pull/345). |

Traceability example: FR-07 (stock reservation) → O02/O12 (concurrency and rollback) → [#286](https://github.com/seng321-7th-team/PantryChef/issues/286) backend implementation and #298 QA integration → exact-SHA JUnit and stock readback. FR-17 (retry/recovery) → O09/O10/O11 → #298 integration and #299 browser tests → separate artifacts and documented boundary variants. FR-14 (global low stock) → A05/A06 → true 51+ fixture and page-independent total tests. NFR-14 → Q05 → independent unit-only coverage and CI artifacts. NFR-01/02 → Q06 → measured k6 samples plus SQL/ledger reconciliation.

The [Final acceptance matrix](final-acceptance-matrix.md) links 17 FR, 17 NFR, 16 S4-RTC and 12 Sprint 3 acceptance criteria to 43 unique cases and variants. A mapped requirement is a coverage commitment; a PASS needs actual execution at the named revision. Sprint 3's 12/12 MVP acceptance and 84.27% unit-only line coverage remain historical evidence for [sprint-3](https://github.com/seng321-7th-team/PantryChef/releases/tag/sprint-3). The frozen API 0.5.1 marks both reservation read endpoints planned/unimplemented; actual reservation behavior remains tested through order creation, persisted rows and stock/audit evidence.

## 3. Representative technical test walkthrough (recorded evidence)

The source links point to the designated RC. The assertions below explain what each case checks. [CI #1010](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571) records the suite execution. The [regression report](final-integration-regression.md) and [E2E guide](final-e2e-testing.md) distinguish existing tests from QA additions.

| Example / source | What to point out and explain | Authorship / result |
| --- | --- | --- |
| O02 last-stock reservation race — [orders-create.integration.spec.ts:155–189](https://github.com/seng321-7th-team/PantryChef/blob/433090b5889fe8b30b52ea3088033ca9344c2582/backend/test/integration/orders-create.integration.spec.ts#L155-L189) | Hold the ingredient row, start ten attempts and wait until all ten transactions contend, release lock, expect 3×201 and 7×409. Stock 3 on-hand, 3 reserved, 0 available; three movement and reservation deltas. This checks overselling and persisted records. | Reused owner-authored test, mapped in #298, RC integration PASS. |
| O09 same-key concurrency — [orders-create.integration.spec.ts:209–229](https://github.com/seng321-7th-team/PantryChef/blob/433090b5889fe8b30b52ea3088033ca9344c2582/backend/test/integration/orders-create.integration.spec.ts#L209-L229) | Two concurrent requests with identical key/body return 201 and replayed 201, equal response body, exactly one order, reservation and key. Different payload is separately rejected as 422. | Reused owner-authored test, #298 traceability. |
| O12 injected rollback — [orders-create-rollback.integration.spec.ts:25–93](https://github.com/seng321-7th-team/PantryChef/blob/433090b5889fe8b30b52ea3088033ca9344c2582/backend/test/integration/orders-create-rollback.integration.spec.ts#L25-L93) | Two portions at 3 units require 6 from stock 10. The PostgreSQL trigger checks that ACTIVE reservation and RESERVE movement exist before raising P0001 at completion. The post-failure state equals the pre-state (stock, aggregate table counts and audit). Trigger cleanup in finally; retry with same key commits one order and reserve 6, subsequent replay leaves state unchanged. | My new #298 test, independently approved. |
| Exactly-once consumption — [orders-status.integration.spec.ts:242–284](https://github.com/seng321-7th-team/PantryChef/blob/433090b5889fe8b30b52ea3088033ca9344c2582/backend/test/integration/orders-status.integration.spec.ts#L242-L284) | Concurrent PREPARING transitions with/without key; one effective deduction, loser conflict or replay. READY causes no extra deduction. | Reused owner-authored test, #298 evidence. |
| A05/A06 — [inventory-low-stock.integration.spec.ts:64–99](https://github.com/seng321-7th-team/PantryChef/blob/433090b5889fe8b30b52ea3088033ca9344c2582/backend/test/integration/inventory-low-stock.integration.spec.ts#L64-L99) and [51→50 variant](https://github.com/seng321-7th-team/PantryChef/blob/433090b5889fe8b30b52ea3088033ca9344c2582/backend/test/integration/inventory-low-stock.integration.spec.ts#L134) | Reverse insertion, stable pagination without gaps/duplicates, active/threshold controls, available stock accounts for reservations, actual restock reduces global total (52→51 and 51→50). | My added #298 tests. |
| S04 Staff audit rollback — [staff-audit-rollback.integration.spec.ts:24–83](https://github.com/seng321-7th-team/PantryChef/blob/433090b5889fe8b30b52ea3088033ca9344c2582/backend/test/integration/staff-audit-rollback.integration.spec.ts#L24-L83) | Inject a PostgreSQL error on the second audit write; verify account status, permissions and first audit all roll back; safe cleanup and retry. | My new #298 test. |
| O01 browser order lifecycle — [orders-lifecycle.e2e.ts:20–50](https://github.com/seng321-7th-team/PantryChef/blob/433090b5889fe8b30b52ea3088033ca9344c2582/frontend/e2e/orders-lifecycle.e2e.ts#L20-L50) | Manager inventory UI and API agree before/after Waiter submits. Pending reserves 300 g; PREPARING consumes 300 g; READY leaves stock unchanged. Uses real role-specific browser contexts and responses. | My #299 E2E test, both managed browser engines PASS. |
| O10 real response loss — [orders-retry.e2e.ts:5–36](https://github.com/seng321-7th-team/PantryChef/blob/433090b5889fe8b30b52ea3088033ca9344c2582/frontend/e2e/orders-retry.e2e.ts#L5-L36) | `route.fetch()` obtains real backend 201, then aborts the client response. Browser displays unconfirmed alert; Retry sends the identical key. Readback proves a single persisted order and only 300 g reserved. | My #299 E2E test. |
| A06 real browser global count — [inventory-low-stock.e2e.ts:5](https://github.com/seng321-7th-team/PantryChef/blob/433090b5889fe8b30b52ea3088033ca9344c2582/frontend/e2e/inventory-low-stock.e2e.ts#L5) | 51 active qualifying records, first page 50 and second page 1; verify global total, controls and real restock to 50. | My #299 E2E test. |

For the live walkthrough, follow the team runbook. Show the recorded JUnit case for competing orders and rollback. Keep fault injection and fixture resets out of the shared jury environment. If the live demo is unavailable, use the recorded HTML report and identify its tested revision.

## 4. Numbers and CI/report walkthrough

### Designated RC — CI #1010, attempt 1

[CI #1010](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571) passed **8/8 jobs** on `433090b5889fe8b30b52ea3088033ca9344c2582`. The six archives were available on 26 December. The counts, durations and coverage below come from the [reviewed RC report](https://github.com/seng321-7th-team/PantryChef/blob/fc4cb47/docs/testing/final-test-reports.md) and [Emre’s independent artifact check](https://github.com/seng321-7th-team/PantryChef/pull/345#issuecomment-8045640963).

| Check | Passed / failed / skipped | Duration or result | Evidence |
| --- | --- | --- | --- |
| R1 PostgreSQL integration | 379 / 0 / 0, 40 files | 59.4 s JUnit; 59.393 s Jest | [XML/Markdown](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571/artifacts/17687529734), [backend job](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571/job/158798990919) |
| R2 Chromium | 11 / 0 / 0, 6 files | 64.4 s JUnit | [XML/Markdown/HTML](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571/artifacts/17689351816), [job](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571/job/158798990696) |
| R3 Firefox | 11 / 0 / 0, 6 files | 93.2 s JUnit | [XML/Markdown/HTML](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571/artifacts/17687743809), [job](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571/job/158798990827) |
| R4 Backend unit-only | 1,245 / 0 / 0, 72 suites | 13.808 s Jest; **83.04%** (2,170/2,613), ≥50% PASS | [Unit coverage](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571/artifacts/17688048896), [backend job](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571/job/158798990919) |
| R5 Backend combined | 1,965 / 0 / 0, 121 suites | 69.515 s Jest; 96.90% (2,532/2,613) | [Combined coverage](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571/artifacts/17688897437), [backend job](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571/job/158798990919) |
| R6 Frontend | 1,197 / 0 / 0, 63 files | 38.93 s Vitest; 97.35% (3,429/3,522) | [Frontend coverage](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571/artifacts/17689980716), [frontend job](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571/job/158798991004) |
| R7 Sonar | Quality Gate PASS, zero open issues | New code 94.0% coverage, 0.1% duplication, A ratings and 100% hotspot review | [Analysis job](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571/job/158801620071), [#274 RC analysis](https://github.com/seng321-7th-team/PantryChef/issues/274#issuecomment-8002577650) |

The unit-only gate uses 2,170 of 2,613 backend lines. Combined coverage includes integration tests. Sonar reports 94.5% overall coverage, 0.5% duplication, zero open issues and 30 accepted findings. The two browser jobs exercise the same 11 scenarios.

Formal performance P1: tested SHA `313ae8efc64cdcd4ead9ce718e83ec10608a3741`, 20 VUs, 1 s think time, 60 s warm-up (1,160 requests, excluded) and 300 s measured workload. 40% GET orders / 40% GET inventory / 20% POST orders.

| Endpoint | Successes | p95 | Threshold |
| --- | ---: | ---: | ---: |
| GET /v1/orders | 2,296 | 98.798 ms | ≤2,000 ms |
| GET /v1/inventory | 2,296 | 92.811 ms | ≤2,000 ms |
| POST /v1/orders | 1,148 | 124.233 ms | ≤3,000 ms |

5,740/5,740 successful measured attempts, ≥200 per endpoint, 0% errors/timeouts (≤1%). All 1,380 unique POSTs including warm-up matched persisted orders and movements. Tomato started 540,000/0/540,000 g (on-hand/reserved/available), ended 540,000/414,000/126,000 g; 500 READY references preserved, zero invariant violations. NFR-01/02 passed on P1. The run used real PostgreSQL 18.7 and isolated Docker/loopback nginx on Apple M3 macOS with documented resources. Other idle/background stacks were present and preserved. Emre independently reproduced the raw/SQL reconciliation with no new traffic. [QA accepted RC equivalence](https://github.com/seng321-7th-team/PantryChef/blob/086d886/docs/testing/final-rc-quality-gate.md) after [Emre’s comparison](https://github.com/seng321-7th-team/PantryChef/issues/275#issuecomment-8002576626) found no material differences in the measured path, database, fixtures, Compose, runtime, k6 workload or SQL checks. No new k6 run took place on the RC. Reassess the Final revision and environment and repeat affected measurements if needed.

### Five-click walkthrough

1. Open [CI #1010](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571). Match the full RC SHA and attempt 1 to the report. Identify all eight jobs.
2. Open the [integration archive](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571/artifacts/17687529734). Match the JUnit XML to the Markdown summary and find O12 in the test cases.
3. Open the [Chromium](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571/artifacts/17689351816) and [Firefox](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571/artifacts/17687743809) reports. Show the HTML view and compare the counts with the XML.
4. Compare [unit-only coverage](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571/artifacts/17688048896) against the 50% gate. Explain why the combined figure and Sonar use different scopes.
5. Open [formal performance report](final-performance-verification.md), [raw/SQL evidence archive](evidence/s4-25-formal20261221a.tar.gz) and [Emre's review](https://github.com/seng321-7th-team/PantryChef/pull/331#pullrequestreview-6447914683). Show warm-up versus measurement, sample minima, p95/error table and before/after evidence. Archive SHA-256 is `c371cea836c7f484f9e591f8d7d6d527e7d84d3d1d68b42fa5103d7b437d973b`.

Use authorized copies if CI artifacts expire. Verify the eventual release evidence against the protected tag before using it in the jury. Final SHA, release assets and results remain PENDING.

### Historical develop snapshot D1 — CI #961

Develop [CI #961](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607), exact SHA `76b9f802208d3cffdb9228eb0e9c50d49b4da9a9`, attempt 1, **8/8 jobs PASS**. [Emre’s #961 verification](https://github.com/seng321-7th-team/PantryChef/pull/345#issuecomment-7971443769) records unit-only 72 suites / 1,245 PASS / 9.9 s; combined 121 suites / 1,965 PASS / 51.5 s; frontend 63 files / 1,195 PASS / 39.0 s; Sonar zero open issues, 94.5% overall coverage, 0.5% duplication and A ratings.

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

D2 did not establish separate test counts for the coverage jobs. Keep the two develop snapshots separate from the RC and eventual Final run.

## 5. Individual QA contribution and peer evidence index

The following records attribute my implementation, reconciliation, coordination and independent reviews. Existing backend, frontend and CI production features belong to their authors; my QA contribution includes verifying them and reusing tests where appropriate.

| Sprint | Personal contribution and evidence |
| --- | --- |
| Sprint 1 | Reviewed acceptance criteria and order-flow consistency, including [#9](https://github.com/seng321-7th-team/PantryChef/pull/9), [#8](https://github.com/seng321-7th-team/PantryChef/pull/8) and [#25](https://github.com/seng321-7th-team/PantryChef/pull/25). The [original register](https://github.com/seng321-7th-team/PantryChef/blob/fc4cb47/CONTRIBUTIONS.md) lists all nine reviews. |
| Sprint 2 | Prepared the grouped QA deliverables [#81](https://github.com/seng321-7th-team/PantryChef/issues/81), merged via [#82](https://github.com/seng321-7th-team/PantryChef/pull/82) and [#93](https://github.com/seng321-7th-team/PantryChef/pull/93). [#80](https://github.com/seng321-7th-team/PantryChef/pull/80) closed without merge. |
| Sprint 3 | Delivered the test plan, unit automation, business-rule test cases, quality metrics, traceability and smoke report under [#194–199](https://github.com/seng321-7th-team/PantryChef/issues/194). Merged PRs [#200](https://github.com/seng321-7th-team/PantryChef/pull/200), [#230](https://github.com/seng321-7th-team/PantryChef/pull/230), [#204](https://github.com/seng321-7th-team/PantryChef/pull/204), [#201](https://github.com/seng321-7th-team/PantryChef/pull/201), [#202](https://github.com/seng321-7th-team/PantryChef/pull/202) and [#203](https://github.com/seng321-7th-team/PantryChef/pull/203). Review evidence includes [#251](https://github.com/seng321-7th-team/PantryChef/pull/251), [#252](https://github.com/seng321-7th-team/PantryChef/pull/252) and [#254](https://github.com/seng321-7th-team/PantryChef/pull/254). |
| Sprint 4 | The table below records the seven QA tasks. The [approved contribution register](https://github.com/seng321-7th-team/PantryChef/pull/359#pullrequestreview-6500692512) is a historical snapshot. Current PR and review states are recorded here. |

| Task / status | My contribution and attributable GitHub record |
| --- | --- |
| [#297 S4-22](https://github.com/seng321-7th-team/PantryChef/issues/297) — Completed | Final plan and 43-case matrix, scope/traceability reconciliation. [PR #318](https://github.com/seng321-7th-team/PantryChef/pull/318), authored candidate `c4a93fb02a86024029fd0e89faaec71d41f6794c`, [Burcu approval](https://github.com/seng321-7th-team/PantryChef/pull/318#pullrequestreview-6413374535), merged `b4605fb42dfe9b845308fe4dfc94dc24da12418a`. |
| [#298 S4-23](https://github.com/seng321-7th-team/PantryChef/issues/298) — Completed | Six QA regressions in three files (A05/A06, O12, S04), reused owner tests mapped, real PostgreSQL/JUnit evidence, API scope reconciliation. [PR #325](https://github.com/seng321-7th-team/PantryChef/pull/325), authored evidence commit `e90a0065d5f9a3a9b3ae92df3081ab4f6df23355`, [Ayşe review](https://github.com/seng321-7th-team/PantryChef/pull/325#pullrequestreview-6438106976), merged `a09b74b82fbae6f6446b6cc5b058024ab6cf32dc`, [closure](https://github.com/seng321-7th-team/PantryChef/issues/298#issuecomment-7923200829). |
| [#299 S4-24](https://github.com/seng321-7th-team/PantryChef/issues/299) — Completed | Playwright suite of 11 scenarios in six files, isolated fixtures/selection, role lifecycle/retry/low-stock/polling/Staff, docs and merged CI evidence. [#328](https://github.com/seng321-7th-team/PantryChef/pull/328), authored `ee7a838eac31cf1505acd0e2442b5e5184a29e97`, [Tuğçe approval](https://github.com/seng321-7th-team/PantryChef/pull/328#pullrequestreview-6430462106); [evidence follow-up #337](https://github.com/seng321-7th-team/PantryChef/pull/337), authored `bd6d20aeab2a0d2007783adab45768bda391682f`, [independent review](https://github.com/seng321-7th-team/PantryChef/pull/337#pullrequestreview-6446948718), [closure](https://github.com/seng321-7th-team/PantryChef/issues/299#issuecomment-7959976924). |
| [#300 S4-25](https://github.com/seng321-7th-team/PantryChef/issues/300) — Completed | Reproducible k6 workload, SQL invariant snapshots, capacity calculation, formal measured run, raw ledger reconciliation and archive. [#331](https://github.com/seng321-7th-team/PantryChef/pull/331), authored evidence commit `a26468f2f206b14bdba24480aa644036e54167a3`, [Emre approval](https://github.com/seng321-7th-team/PantryChef/pull/331#pullrequestreview-6447914683), [closure](https://github.com/seng321-7th-team/PantryChef/issues/300#issuecomment-7960890725). |
| [#301 S4-26](https://github.com/seng321-7th-team/PantryChef/issues/301) — OPEN | Exact-RC assessment and evidence register. [#344](https://github.com/seng321-7th-team/PantryChef/pull/344) is ready for review at `086d886`. QA HOLD. Burcu’s independent review is pending. |
| [#302 S4-27](https://github.com/seng321-7th-team/PantryChef/issues/302) — OPEN / In Progress | [#345](https://github.com/seng321-7th-team/PantryChef/pull/345) merged at `fc4cb47` with the RC report and 43 cases. [Emre approved](https://github.com/seng321-7th-team/PantryChef/pull/345#pullrequestreview-6507329917) the RC scope at `5fb9603`. The later `9a6002a` update added PO evidence. Final verification requires a separate follow-up after publication. |
| [#303 S4-28](https://github.com/seng321-7th-team/PantryChef/issues/303) — OPEN | [#346](https://github.com/seng321-7th-team/PantryChef/pull/346) is a draft. The rehearsal record is in section 8. Bilgesu’s formal review and the official jury outcome are pending. |

### Independent review contributions (representative formal records)

| Scope | Attributable review |
| --- | --- |
| Sonar infrastructure, coverage baseline, gate policy (#271) | [#284 APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/284#pullrequestreview-6355737691), [#308 APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/308#pullrequestreview-6377502705), [#329 APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/329#pullrequestreview-6430393654); merged [policy](../devops/sonarqube.md). |
| Unit-only CI and E2E integration (#273) | [#295 APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/295#pullrequestreview-6355963332), [#330 APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/330#pullrequestreview-6431639251), [#333 APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/333#pullrequestreview-6446205056). |
| JUnit reliability (#315) | Three independent blocking findings: [missing/empty report](https://github.com/seng321-7th-team/PantryChef/pull/315#pullrequestreview-6393799696), [malformed XML and counts](https://github.com/seng321-7th-team/PantryChef/pull/315#pullrequestreview-6413468499), [unexplained surplus testcase outcomes](https://github.com/seng321-7th-team/PantryChef/pull/315#pullrequestreview-6424043691). Emre resolved the issues; [final APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/315#pullrequestreview-6430390693). |
| Staff authorization and order hardening | [#306 APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/306#pullrequestreview-6377400105), [#311 APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/311#pullrequestreview-6377639272). |
| CI PostgreSQL security and LAN fix | [#316 re-review APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/316#pullrequestreview-6413407774), [#332 APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/332#pullrequestreview-6431745394); [my LAN finding](https://github.com/seng321-7th-team/PantryChef/issues/259#issuecomment-7875460521). |
| Contribution audit and PO acceptance | [#359 APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/359#pullrequestreview-6500692512) covers the contribution register. [#349 preliminary feedback](https://github.com/seng321-7th-team/PantryChef/pull/349#issuecomment-8091874645) is a conversation comment. [#358 REQUEST_CHANGES](https://github.com/seng321-7th-team/PantryChef/pull/358#pullrequestreview-6508456019) remains open at `abf7617`. |

The review links preserve actual formal decisions and reviewed revisions; an approval is specific to its PR evidence and does not imply acceptance of a different Final SHA.

### Coordination and meeting attribution

- [#265 QA feasibility/NFR confirmation](https://github.com/seng321-7th-team/PantryChef/issues/265#issuecomment-7780418558), [#300 performance fixture recommendation](https://github.com/seng321-7th-team/PantryChef/issues/300#issuecomment-7780652751), [#267 story estimates](https://github.com/seng321-7th-team/PantryChef/issues/267#issuecomment-7875011539), [#310 QA reservation scope](https://github.com/seng321-7th-team/PantryChef/pull/310#issuecomment-7922447483), [#273 QA CI policy](https://github.com/seng321-7th-team/PantryChef/issues/273#issuecomment-7960301206), [#338 F-02 evidence reply](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7960301870) record my individual decisions and feedback.
- [Sprint 4 task register](../sprint4-task-register.md) identifies my seven tasks. [Meeting evidence](https://github.com/seng321-7th-team/PantryChef/commit/0444612), [progress record](https://github.com/seng321-7th-team/PantryChef/commit/92af509) and [runbook v0.8](https://github.com/seng321-7th-team/PantryChef/commit/2ea49c5) support the team rehearsal record.

## 6. Likely jury questions — short English answers

| Question | Suggested spoken answer |
| --- | --- |
| What did you personally implement? | “I wrote the Final QA plan and traceability matrix, six additional PostgreSQL regression tests, an eleven-scenario real-stack E2E suite, the k6 workload and inventory reconciliation, and the QA evidence documents. I also reviewed other people's PRs. I reused their existing tests when they already covered a risk.” |
| Why do you need real PostgreSQL integration tests? | “Unit tests cannot prove database locks, transactions and constraints behave correctly together. We use a real database and isolated schemas to test actual concurrent operations and rollback.” |
| How do you prevent overselling? | “The application reserves stock atomically. We test ten competing requests for three portions. Only three can succeed, and the remaining available quantity must be zero. We also check the committed reservations and movements.” |
| What is the difference between reservation and consumption? | “Reservation reduces available stock but keeps on-hand stock unchanged. Preparing consumes the reserved amount once and releases the reservation. Ready does not consume it again. Pending cancellation releases the reservation; authorized late cancellation does not restore consumed stock automatically.” |
| How did you prove rollback? | “I used a PostgreSQL trigger in an isolated test schema. It first checks that reservation and movement writes happened, then forces a failure during idempotency completion. The test checks that the before and after states match. Removing the fault allows a safe retry.” |
| Why use an Idempotency-Key? | “A lost response does not tell the client whether the order was created. The same logical request uses the same key and body. The server can replay the committed response, so the test expects one order and one reservation effect. A changed payload with that key is rejected.” |
| Is the E2E retry test mocked? | “The first request reaches the real API and commits. Playwright drops the response only after the real 201. The retry also reaches the backend. We check the returned order and stock through the API, so the business operation itself is real.” |
| Why Chromium and Firefox? | “They give two browser engines for the same eleven critical journeys. Each uses an independent clean fixture and actual HTTP services. We report 22 executions, not 22 different scenarios. Native branded browser and LAN checks are separate.” |
| How did you avoid test interference? | “Each database integration suite uses isolated schemas. Browser runs use separate clean Compose fixtures, one worker and unique order labels. Mutating cases clean up or a new fixture is required. We don't reset a shared demo database.” |
| What does 83.04% mean? | “It is backend unit-only line coverage on the designated RC, 2,170 of 2,613 lines. The required minimum is 50 percent. Combined coverage includes integration tests; Sonar has another calculation. Coverage does not prove that every business rule is correct.” |
| Why use both integration reports and browser reports? | “They verify different things. PostgreSQL integration tests check transactions, constraints and persisted state. Browser tests check actual user journeys and visible outcomes across the real stack. Both are necessary evidence.” |
| How did you measure NFR-01/02? | “We used 20 virtual users, one second think time, a 60-second warm-up and 300-second measurement. We separated successful per-endpoint latency and sample counts. The achieved mix was 40/40/20. All 5,740 measured requests succeeded and inventory checks found no violation.” |
| What is p95? | “It is the latency at or below which 95 percent of the successful measured requests fall. We report it per endpoint. A read must be at or below two seconds and creation at or below three, with enough successful samples and at most one percent errors.” |
| How did you prove the benchmark did not oversell? | “Before and after snapshots and raw request keys were reconciled with actual orders, reservations and movements. All 1,380 write attempts including warm-up matched real orders. The final Tomato available quantity was 126,000 grams, and zero invariant violations were found.” |
| Why didn’t you measure again after documentation changes? | “The original measurement belongs to 313ae8e. We checked the workload, runtime, database and fixtures against the candidate. They were equivalent for this test. If the final revision changes that path, we need to repeat the affected checks.” |
| Is green CI enough for Final release? | “No. The named RC must have all eight jobs green and the required coverage and reports, together with Docker startup, migration, recovery, smoke, performance reconciliation, Sonar and reviewed findings. A mandatory failure blocks release; missing evidence means HOLD.” |
| Why did you request changes on JUnit? | “A green job could hide missing or invalid reports, and a parser that ignored extra failed cases could produce false success. I requested validation and focused tests. The owner fixed the issues and I approved the reviewed revision.” |
| What is still outside your evidence? | “The Final tag and its reports are pending. We still need to confirm the required stable browser, keyboard and responsive cases and the conditional sign-out flow. The two reservation read endpoints are planned. We test actual reservation through orders and stock records.” |

## 7. Cross-role evidence consistency and open findings

The following observations distinguish team records, PO checks and independent QA evidence. Each decision applies only to its recorded scope.

| Cross-role record / finding | Current observation and required action | Owner |
| --- | --- | --- |
| [#273](https://github.com/seng321-7th-team/PantryChef/issues/273) CI policy | CLOSED / Completed (6/6) on 22 December; [Emre’s closure record](https://github.com/seng321-7th-team/PantryChef/issues/273#issuecomment-7961918514) confirms the policy and approved merged PRs. PR advisory checks become mandatory evidence on the exact RC under #275; the infrastructure closure is not release approval. | Emre |
| [#342](https://github.com/seng321-7th-team/PantryChef/pull/342) / [#261](https://github.com/seng321-7th-team/PantryChef/issues/261) smoke | Merged and closed. The initial tour had partial checks 8–9. The repeat and 16 responsive screenshots support the observed flows. [RC comparison](https://github.com/seng321-7th-team/PantryChef/issues/261#issuecomment-8003801722) supports reuse. The [audit view limitation](https://github.com/seng321-7th-team/PantryChef/blob/fc4cb47/docs/ui-ux/sprint4-user-guide-and-smoke-record.md#L81) remains relevant. | Tuğçe / Bilgesu |
| [#338](https://github.com/seng321-7th-team/PantryChef/pull/338) / [#282](https://github.com/seng321-7th-team/PantryChef/issues/282) / [#358](https://github.com/seng321-7th-team/PantryChef/pull/358) | #338 merged. F-02 targeted visuals, F-03 history and F-07 iPhone/Safari Waiter flow have scoped evidence. F-05 is non-blocking by PO decision. [PO v0.2](https://github.com/seng321-7th-team/PantryChef/blob/abf7617/docs/testing/sprint4-final-product-acceptance.md#L482-L503) records Staff paging, self-deactivation protection, Manager sign-out and order #8 audit visibility without a manual browser reload. These observations leave F-01/Q02 and conditional sign-out open. | Burcu / QA |
| [#274](https://github.com/seng321-7th-team/PantryChef/issues/274) debt report | [RC analysis](https://github.com/seng321-7th-team/PantryChef/issues/274#issuecomment-8002577650) passed. [Emre’s develop export](https://github.com/seng321-7th-team/PantryChef/pull/354#issuecomment-8091343733) at `fc4cb47` reports 56 findings and zero open. #354 review and Final exports remain pending. | Emre / Ayşe |
| [#276](https://github.com/seng321-7th-team/PantryChef/issues/276) recovery | [Completed 6/6](https://github.com/seng321-7th-team/PantryChef/issues/276#issuecomment-8045658068). The RC trial used two empty Docker engines on one Windows PC. [Tuğçe accepted the environment](https://github.com/seng321-7th-team/PantryChef/issues/276#issuecomment-8044952234) with separate Linux CI evidence and [approved #360](https://github.com/seng321-7th-team/PantryChef/pull/360#pullrequestreview-6500551865). Startup took 147 s. Checksum-matched restores took 4.4 s and 19.3 s. The simulated losses met RPO and RTO; daily automation was not demonstrated. B04 resolved. | Emre / Tuğçe |
| [#301](https://github.com/seng321-7th-team/PantryChef/issues/301), [#285](https://github.com/seng321-7th-team/PantryChef/issues/285), [#302](https://github.com/seng321-7th-team/PantryChef/issues/302), [#275](https://github.com/seng321-7th-team/PantryChef/issues/275) | RC performance equivalence accepted. QA HOLD for B03, independent review and product acceptance. [#356](https://github.com/seng321-7th-team/PantryChef/pull/356) remains open. Final tag, SHA, reports and release authorization are PENDING. | QA, Burcu, Emre |
| [#267](https://github.com/seng321-7th-team/PantryChef/issues/267) / [#335](https://github.com/seng321-7th-team/PantryChef/pull/335) | Requirements freeze done; API 0.5.1 metadata now marks reservation reads planned. Some dated QA evidence describes API 0.5.0 and #335 pending at that earlier evidence date. Cite current baseline separately; no implemented mandatory reservation regression is removed. | Burcu / Ayşe / QA |

The [QA assessment](https://github.com/seng321-7th-team/PantryChef/blob/086d886/docs/testing/final-rc-quality-gate.md#L146-L165) tracks remaining checks and retest triggers. The [Final report](final-test-reports.md) keeps all 43 Final outcomes NOT RUN until evidence is available.

## 8. Rehearsal and peer feedback record

The [team runbook v0.8](https://github.com/seng321-7th-team/PantryChef/blob/2ea49c5/docs/sprint4-jury-demo-runbook.md), [meeting record](https://github.com/seng321-7th-team/PantryChef/commit/0444612), [presenter confirmation recorded in the audit](https://github.com/seng321-7th-team/PantryChef/blob/a112523/docs/sprint4-deliverables-consistency-review.md#L472-L563) and [Bilgesu’s coordination note](https://github.com/seng321-7th-team/PantryChef/pull/346#issuecomment-8069834627) document the rehearsal.

| Activity | Recorded status | Evidence and limits |
| --- | --- | --- |
| Internal rehearsal | 25 December 2026, 16:00–17:30 TRT, Microsoft Teams | 90 minutes. Attendance 6/6 and individual presentations 6/6, including my QA segment. |
| Live demo environment | Tuğçe’s reported checkout `9b2834ba202d19e869d00b7173af8b89676d743f` | Docker Compose, HTTP, isolated jury database, six staff accounts, 54 ingredients, zero orders and 1,000 g Tomato available initially. The [RC comparison](https://github.com/seng321-7th-team/PantryChef/compare/433090b...9b2834b) shows only documentation and screenshots changed. |
| A/B/C live demo | **3/3 reported PASS by the team** | Tuğçe reported A: order #1 READY at 16:58, B: order #2 cancelled while PENDING at 17:01, C: order #3 cancelled while PREPARING at 17:03. These are presenter observations. Detailed inventory measurements remain pending. |
| Audit observation | Team assessed non-blocking | `ORDER_LATE_CANCELLED` became visible after page re-entry. No fix or independent QA retest was established. Keep the limitation distinct from the PO’s order #8 observation and the open B03 decision. |
| Peer evidence | [Bilgesu’s document review](https://github.com/seng321-7th-team/PantryChef/pull/346#issuecomment-8069834627) | Reconcile the timing, rehearsal and evidence before formal review. |
| Jury presentation | PENDING | Official date, actual participation and evidence after it occurs. |

### Individual feedback

No individual QA presentation feedback was recorded during the rehearsal.

## 9. Acceptance Criteria and Definition of Done

| #303 criterion | Preparation status | Remaining proof |
| --- | --- | --- |
| AC1 strategy, risk, acceptance coverage, release decision | PREPARED — sections 1–2 | Confirm official timing and revisit HOLD after mandatory checks. |
| AC2 representative rollback, concurrency, browser examples | PREPARED — section 3 | RC examples linked. Confirm access for the jury. |
| AC3 correct unit-only/combined, performance and limitations | PREPARED — section 4 | Keep measured P1 separate and verify Final equivalence. |
| AC4 CI/report walkthrough | PREPARED — section 4 | Final release links and authorized fallback copies pending. |
| AC5 attributable individual contribution | PREPARED — section 5 | Four sprint records and current review decisions linked. |
| AC6 cross-role checks, rehearsal and peer evidence | RECORDED — sections 7–8 | Independent review and official jury outcome pending. |

**Definition of Done: PENDING.** Bilgesu’s independent review and reconciliation with the eventual Final reports remain open. Record the official jury outcome only after the presentation takes place.
