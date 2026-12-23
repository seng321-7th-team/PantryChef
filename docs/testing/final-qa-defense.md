# S4-28 — QA defense and individual evidence

Owner: Beyzanur Alpay (@beyzanuralpayy), QA & Test Automation Engineer · Reviewer: Bilgesu Nacak (@BilgesuNacak) · [#303](https://github.com/seng321-7th-team/PantryChef/issues/303). Candidate due 25 December 2026, 18:00 TRT; review due 26 December 2026, 18:00 TRT.

**Preparation draft — 22 December 2026.** The technical walkthrough and attributable contribution index are prepared. Rehearsal, independent Scrum Master review, Final RC/tag reconciliation and jury presentation remain PENDING. No fresh tests were run for this document.

Historical presentation snapshot D1: [76b9f802208d3cffdb9228eb0e9c50d49b4da9a9](https://github.com/seng321-7th-team/PantryChef/commit/76b9f802208d3cffdb9228eb0e9c50d49b4da9a9), [CI #961](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607). Replace the provisional revision and report links with the validated RC/Final evidence only after #301/#302 and #275 are reconciled. The five-minute timing below remains a proposal. As confirmed in [Bilgesu’s preliminary review](https://github.com/seng321-7th-team/PantryChef/pull/346#issuecomment-7962605983), QA and Bilgesu will finalize the presentation duration against the team runbook before the 25 December rehearsal.

## 1. Jury presentation — proposed five-minute QA segment

| Time | What to show | Short English speaking notes |
| --- | --- | --- |
| 0:00–0:40 | QA strategy and traceability | “My role was QA and test automation. I mapped the approved requirements to 43 test cases, with a risk-based approach. We used unit tests, real PostgreSQL integration tests, browser tests and performance verification. Every result must refer to a tested revision.” |
| 0:40–1:40 | Transaction and concurrency example, O12 and last-stock test | “The main business risk is incorrect stock. When an order is created, ingredients are reserved. Preparing consumes them once. If a transaction fails, all related records must roll back. We tested ten competing orders for three available portions, and only three could succeed. I added a controlled database failure after reservation to prove full rollback and safe retry.” |
| 1:40–2:35 | Browser lifecycle and lost response | “Our Playwright tests use the real frontend, API and PostgreSQL. A Waiter submits an order, a Chef prepares it and marks it ready, and a Manager checks stock. In the retry scenario, the backend creates the order but the browser loses the response. Retry uses the same key and creates no second order.” |
| 2:35–3:25 | CI results, JUnit and coverage artifacts | “On this recorded develop revision all eight CI jobs passed. The database suite passed 379 tests across 40 suites. Chromium and Firefox each passed the same 11 scenarios. The backend unit-only line coverage was 83.04 percent, above the required 50 percent. Combined coverage is reported separately. I can show the XML, the report table and the exact commit.” |
| 3:25–4:15 | Formal NFR measurement and inventory reconciliation | “We measured twenty virtual users, with one minute of warm-up and five minutes of measurement. We achieved 5,740 successful measured requests, zero errors and zero inventory violations. The three endpoint p95 values were about 99, 93 and 124 milliseconds. The measured revision and environment are documented; the release candidate must be reconciled with them.” |
| 4:15–5:00 | QA decision and individual contribution | “A green build on develop is useful evidence, but release readiness needs an exact candidate. We also require clean Docker startup, recovery, independent review, smoke evidence and Sonar. My contribution includes the test plan, new database regression tests, browser suite, formal performance verification, evidence reports and independent reviews. At preparation the RC verdict is HOLD. I will state the verified Final decision only when all gate requirements are satisfied.” |

Use these notes as a spoken outline; adapt the timing after rehearsal. Do not state a Final PASS or show historical test counts as new measurements. A recorded artifact is a demonstration of prior execution, not a live execution. Coordinate the live application tour with the demo owner.

## 2. Test strategy, business risks and traceability

| Layer | Representative risk and method | Evidence |
| --- | --- | --- |
| Unit/component | Validation, authorization decisions, error mapping, retry-state and UI component behavior; independent backend unit-only gate ≥50%. | [QA plan](final-test-plan.md), [CI policy](https://github.com/seng321-7th-team/PantryChef/issues/273#issuecomment-7960301206), coverage artifacts below. |
| Real PostgreSQL integration | Atomic reserve/consume/release, rollback, concurrency, idempotency, audit and authorization. Run in isolated migrated schemas; reuse owner tests and add specific missing regressions. | [Regression report](final-integration-regression.md), [#325](https://github.com/seng321-7th-team/PantryChef/pull/325). |
| Browser real stack | User-facing role journeys and feedback; HTTP through real frontend/API/DB, independent clean fixture per engine, accessible locators and controlled client response loss. | [E2E guide](final-e2e-testing.md), [#328](https://github.com/seng321-7th-team/PantryChef/pull/328), [#337](https://github.com/seng321-7th-team/PantryChef/pull/337). |
| Formal performance | NFR-01/02 endpoint latency, success samples, failure budget and independently reconciled inventory invariants. | [Performance report](final-performance-verification.md), [#331](https://github.com/seng321-7th-team/PantryChef/pull/331). |
| Release and operational evidence | Exact SHA, all eight CI jobs, independent coverage gate, Sonar, clean Docker, migration/persistence, backup/recovery, UI smoke, reviewed defects and release tag. | [#301 / draft #344](https://github.com/seng321-7th-team/PantryChef/pull/344), [#302 / draft #345](https://github.com/seng321-7th-team/PantryChef/pull/345). |

Traceability example: FR-07 (stock reservation) → O02/O12 (concurrency and rollback) → [#286](https://github.com/seng321-7th-team/PantryChef/issues/286) backend implementation and #298 QA integration → exact-SHA JUnit and stock readback. FR-17 (retry/recovery) → O09/O10/O11 → #298 integration and #299 browser tests → separate artifacts and documented boundary variants. FR-14 (global low stock) → A05/A06 → true 51+ fixture and page-independent total tests. NFR-14 → Q05 → independent unit-only coverage and CI artifacts. NFR-01/02 → Q06 → measured k6 samples plus SQL/ledger reconciliation.

The [Final acceptance matrix](final-acceptance-matrix.md) links 17 FR, 17 NFR, 16 S4-RTC and 12 Sprint 3 acceptance criteria to 43 unique cases and variants. A mapped requirement is a coverage commitment; a PASS needs actual execution at the named revision. Sprint 3's 12/12 MVP acceptance and 84.27% unit-only line coverage remain historical evidence for [sprint-3](https://github.com/seng321-7th-team/PantryChef/releases/tag/sprint-3). The frozen API 0.5.1 marks both reservation read endpoints planned/unimplemented; actual reservation behavior remains tested through order creation, persisted rows and stock/audit evidence.

## 3. Representative technical test walkthrough (recorded evidence)

Open the source links below on the exact provisional develop commit. Test code exists on that revision. The expected values are assertions from the named tests and their successful suite execution is recorded in CI #961. Owner-authored tests are explicitly distinguished from QA additions.

| Example / source | What to point out and explain | Authorship / result |
| --- | --- | --- |
| O02 last-stock reservation race — [orders-create.integration.spec.ts:155–189](https://github.com/seng321-7th-team/PantryChef/blob/76b9f802208d3cffdb9228eb0e9c50d49b4da9a9/backend/test/integration/orders-create.integration.spec.ts#L155-L189) | Hold the ingredient row, start ten attempts and wait until all ten transactions contend, release lock, expect 3×201 and 7×409. Stock 3 on-hand, 3 reserved, 0 available; three movement and reservation deltas. This checks overselling and persisted records. | Reused owner-authored test, mapped in #298, provisional integration PASS. |
| O09 same-key concurrency — [orders-create.integration.spec.ts:209–229](https://github.com/seng321-7th-team/PantryChef/blob/76b9f802208d3cffdb9228eb0e9c50d49b4da9a9/backend/test/integration/orders-create.integration.spec.ts#L209-L229) | Two concurrent requests with identical key/body return 201 and replayed 201, equal response body, exactly one order, reservation and key. Different payload is separately rejected as 422. | Reused owner-authored test, #298 traceability. |
| O12 injected rollback — [orders-create-rollback.integration.spec.ts:25–93](https://github.com/seng321-7th-team/PantryChef/blob/76b9f802208d3cffdb9228eb0e9c50d49b4da9a9/backend/test/integration/orders-create-rollback.integration.spec.ts#L25-L93) | Two portions at 3 units require 6 from stock 10. The PostgreSQL trigger checks that ACTIVE reservation and RESERVE movement exist before raising P0001 at completion. The post-failure state equals the pre-state (stock, aggregate table counts and audit). Trigger cleanup in finally; retry with same key commits one order and reserve 6, subsequent replay leaves state unchanged. | My new #298 test, independently approved. |
| Exactly-once consumption — [orders-status.integration.spec.ts:242–284](https://github.com/seng321-7th-team/PantryChef/blob/76b9f802208d3cffdb9228eb0e9c50d49b4da9a9/backend/test/integration/orders-status.integration.spec.ts#L242-L284) | Concurrent PREPARING transitions with/without key; one effective deduction, loser conflict or replay. READY causes no extra deduction. | Reused owner-authored test, #298 evidence. |
| A05/A06 — [inventory-low-stock.integration.spec.ts:64–99](https://github.com/seng321-7th-team/PantryChef/blob/76b9f802208d3cffdb9228eb0e9c50d49b4da9a9/backend/test/integration/inventory-low-stock.integration.spec.ts#L64-L99) and [51→50 variant](https://github.com/seng321-7th-team/PantryChef/blob/76b9f802208d3cffdb9228eb0e9c50d49b4da9a9/backend/test/integration/inventory-low-stock.integration.spec.ts#L134) | Reverse insertion, stable pagination without gaps/duplicates, active/threshold controls, available stock accounts for reservations, actual restock reduces global total (52→51 and 51→50). | My added #298 tests. |
| S04 Staff audit rollback — [staff-audit-rollback.integration.spec.ts:24–83](https://github.com/seng321-7th-team/PantryChef/blob/76b9f802208d3cffdb9228eb0e9c50d49b4da9a9/backend/test/integration/staff-audit-rollback.integration.spec.ts#L24-L83) | Inject a PostgreSQL error on the second audit write; verify account status, permissions and first audit all roll back; safe cleanup and retry. | My new #298 test. |
| O01 browser order lifecycle — [orders-lifecycle.e2e.ts:20–50](https://github.com/seng321-7th-team/PantryChef/blob/76b9f802208d3cffdb9228eb0e9c50d49b4da9a9/frontend/e2e/orders-lifecycle.e2e.ts#L20-L50) | Manager inventory UI and API agree before/after Waiter submits. Pending reserves 300 g; PREPARING consumes 300 g; READY leaves stock unchanged. Uses real role-specific browser contexts and responses. | My #299 E2E test, both managed browser engines PASS. |
| O10 real response loss — [orders-retry.e2e.ts:5–36](https://github.com/seng321-7th-team/PantryChef/blob/76b9f802208d3cffdb9228eb0e9c50d49b4da9a9/frontend/e2e/orders-retry.e2e.ts#L5-L36) | `route.fetch()` obtains real backend 201, then aborts the client response. Browser displays unconfirmed alert; Retry sends the identical key. Readback proves a single persisted order and only 300 g reserved. | My #299 E2E test. |
| A06 real browser global count — [inventory-low-stock.e2e.ts:5](https://github.com/seng321-7th-team/PantryChef/blob/76b9f802208d3cffdb9228eb0e9c50d49b4da9a9/frontend/e2e/inventory-low-stock.e2e.ts#L5) | 51 active qualifying records, first page 50 and second page 1; verify global total, controls and real restock to 50. | My #299 E2E test. |

Recommended live illustration (only if Bilgesu approves it during rehearsal): use the dedicated jury fixture, one Waiter order, Chef Preparing/Ready and Manager stock. Record actual observations and the tested SHA. Do not run fault injection, competing orders or resets on a shared/jury database. Instead open the recorded regression test and its CI JUnit case. If the live demo is unavailable, present the previously recorded HTML report and the relevant test source, explicitly identifying it as recorded evidence.

## 4. Numbers and CI/report walkthrough

### Verified provisional presentation numbers

Develop [CI #961](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607), exact SHA `76b9f802208d3cffdb9228eb0e9c50d49b4da9a9`, attempt 1, **8/8 jobs PASS**. [Emre’s #961 verification](https://github.com/seng321-7th-team/PantryChef/pull/345#issuecomment-7971443769) records unit-only 72 suites / 1,245 PASS / 9.9 s; combined 121 suites / 1,965 PASS / 51.5 s; frontend 63 files / 1,195 PASS / 39.0 s; Sonar zero open issues, 94.5% overall coverage, 0.5% duplication and A ratings.

| Measure | Recorded result | Meaning |
| --- | --- | --- |
| Real PostgreSQL | 379/379, 40/40 suites, 0 failed / 0 skipped, 46.2 s | Executed integration JUnit; not unit coverage. |
| Playwright Chromium | 11/11, 0 failed / 0 skipped, 89.7 s | Real-stack isolated browser job. |
| Playwright Firefox | 11/11, 0 failed / 0 skipped, 86.6 s | Same 11 distinct scenarios in a separate fixture; 22 executions total. |
| Backend unit-only line coverage | 83.04% (2,170/2,613 lines) | Separate required gate ≥50%; only backend src unit test invocation. |
| Backend combined line coverage | 96.90% (2,532/2,613) | Unit and PostgreSQL integration coverage combined. |
| Frontend line coverage | 97.35% (3,429/3,522) | Vitest measurement. |
| Sonar | Quality Gate PASS on develop | Sonar overall/new-code conditions and debt differ from unit-only coverage. Final metrics/exports await #274. |

Formal performance P1: tested SHA `313ae8efc64cdcd4ead9ce718e83ec10608a3741`, 20 VUs, 1 s think time, 60 s warm-up (1,160 requests, excluded) and 300 s measured workload. 40% GET orders / 40% GET inventory / 20% POST orders.

| Endpoint | Successes | p95 | Threshold |
| --- | ---: | ---: | ---: |
| GET /v1/orders | 2,296 | 98.798 ms | ≤2,000 ms |
| GET /v1/inventory | 2,296 | 92.811 ms | ≤2,000 ms |
| POST /v1/orders | 1,148 | 124.233 ms | ≤3,000 ms |

5,740/5,740 successful measured attempts, ≥200 per endpoint, 0% errors/timeouts (≤1%). All 1,380 unique POSTs including warm-up matched persisted orders and movements. Tomato started 540,000/0/540,000 g (on-hand/reserved/available), ended 540,000/414,000/126,000 g; 500 READY references preserved, zero invariant violations. NFR-01/02 PASS on P1, not a Final RC result. The run used real PostgreSQL 18.7 and isolated Docker/loopback nginx on Apple M3 macOS with documented resources. Other idle/background stacks were present and preserved. Emre independently reproduced the raw/SQL reconciliation with no new traffic. RC equivalence is pending; retest affected workloads if materially changed.

### Five-click walkthrough

1. Open [CI #961](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607). Identify the full push SHA, attempt 1 and eight green jobs. Open the backend job's separate unit-only and integration steps.
2. Open/download [integration XML/Markdown #17574691136](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/artifacts/17574691136). Show the 40-file table, 379 testcases, zero failures/skips, and the matching exact commit. Search the XML for O12, A05/A06 and S04.
3. Open/download [Chromium #17574012346](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/artifacts/17574012346) and [Firefox #17574248639](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/artifacts/17574248639). Unzip privately; show `test-results/e2e-report.md`, `test-results/e2e-junit.xml`, and `playwright-report/index.html`. Select the lost-response or lifecycle case. Failure traces/screenshots are diagnostic evidence when generated, and may contain credentials; do not present secrets or fabricate a trace in a passing run.
4. Open [unit-only coverage #17574318272](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/artifacts/17574318272), [combined #17573263612](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/artifacts/17573263612) and [frontend #17573643933](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/artifacts/17573643933). Compare coverage-summary.json line numerators/denominators and identify the independent backend gate. [Sonar job](https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607/job/157872026901) is separate.
5. Open [formal performance report](final-performance-verification.md), [raw/SQL evidence archive](evidence/s4-25-formal20261221a.tar.gz) and [Emre's review](https://github.com/seng321-7th-team/PantryChef/pull/331#pullrequestreview-6447914683). Show warm-up versus measurement, sample minima, p95/error table and before/after evidence. Archive SHA-256 is `c371cea836c7f484f9e591f8d7d6d527e7d84d3d1d68b42fa5103d7b437d973b`.

Before the actual jury, update these references to exact RC/Final evidence after #301 and #302 are complete. CI artifacts expire after 30 days; six earlier develop E2E ZIPs (#914/#927/#959) were saved outside the repository during #299 closure with a verified SHA-256 manifest. Bring the accessible authorized Final release copies as a fallback, not a private credential-containing directory. Do not depend on live network access to explain archived results.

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

## 5. Individual QA contribution and peer evidence index

The following records attribute my implementation, reconciliation, coordination and independent reviews. Existing backend, frontend and CI production features belong to their authors; my QA contribution includes verifying them and reusing tests where appropriate.

| Task / status | My contribution and attributable GitHub record |
| --- | --- |
| [#297 S4-22](https://github.com/seng321-7th-team/PantryChef/issues/297) — Completed | Final plan and 43-case matrix, scope/traceability reconciliation. [PR #318](https://github.com/seng321-7th-team/PantryChef/pull/318), authored candidate `c4a93fb02a86024029fd0e89faaec71d41f6794c`, [Burcu approval](https://github.com/seng321-7th-team/PantryChef/pull/318#pullrequestreview-6413374535), merged `b4605fb42dfe9b845308fe4dfc94dc24da12418a`. |
| [#298 S4-23](https://github.com/seng321-7th-team/PantryChef/issues/298) — Completed | Six QA regressions in three files (A05/A06, O12, S04), reused owner tests mapped, real PostgreSQL/JUnit evidence, API scope reconciliation. [PR #325](https://github.com/seng321-7th-team/PantryChef/pull/325), authored evidence commit `e90a0065d5f9a3a9b3ae92df3081ab4f6df23355`, [Ayşe review](https://github.com/seng321-7th-team/PantryChef/pull/325#pullrequestreview-6438106976), merged `a09b74b82fbae6f6446b6cc5b058024ab6cf32dc`, [closure](https://github.com/seng321-7th-team/PantryChef/issues/298#issuecomment-7923200829). |
| [#299 S4-24](https://github.com/seng321-7th-team/PantryChef/issues/299) — Completed | Playwright suite of 11 scenarios in six files, isolated fixtures/selection, role lifecycle/retry/low-stock/polling/Staff, docs and merged CI evidence. [#328](https://github.com/seng321-7th-team/PantryChef/pull/328), authored `ee7a838eac31cf1505acd0e2442b5e5184a29e97`, [Tuğçe approval](https://github.com/seng321-7th-team/PantryChef/pull/328#pullrequestreview-6430462106); [evidence follow-up #337](https://github.com/seng321-7th-team/PantryChef/pull/337), authored `bd6d20aeab2a0d2007783adab45768bda391682f`, [independent review](https://github.com/seng321-7th-team/PantryChef/pull/337#pullrequestreview-6446948718), [closure](https://github.com/seng321-7th-team/PantryChef/issues/299#issuecomment-7959976924). |
| [#300 S4-25](https://github.com/seng321-7th-team/PantryChef/issues/300) — Completed | Reproducible k6 workload, SQL invariant snapshots, capacity calculation, formal measured run, raw ledger reconciliation and archive. [#331](https://github.com/seng321-7th-team/PantryChef/pull/331), authored evidence commit `a26468f2f206b14bdba24480aa644036e54167a3`, [Emre approval](https://github.com/seng321-7th-team/PantryChef/pull/331#pullrequestreview-6447914683), [closure](https://github.com/seng321-7th-team/PantryChef/issues/300#issuecomment-7960890725). |
| [#301 S4-26](https://github.com/seng321-7th-team/PantryChef/issues/301) — OPEN | Provisional RC checklist, exact-SHA register, HOLD, blockers and owner/retest handoff. [Draft #344](https://github.com/seng321-7th-team/PantryChef/pull/344), authored `fdbbe2f12dba39e02e2f0d930438f4eb64cb6e91`. |
| [#302 S4-27](https://github.com/seng321-7th-team/PantryChef/issues/302) — OPEN | Provisional Final reporting index, coverage/report links and 43-case traceability; publication SHA distinct from tested SHA. [Draft #345](https://github.com/seng321-7th-team/PantryChef/pull/345), authored `40ff62cd867f6ffb2fb421dcd01cf0a6add03b99`. |
| [#303 S4-28](https://github.com/seng321-7th-team/PantryChef/issues/303) — OPEN | This defense preparation and contribution index; independent review and actual rehearsal pending. |

### Independent review contributions (representative formal records)

| Scope | Attributable review |
| --- | --- |
| Sonar infrastructure, coverage baseline, gate policy (#271) | [#284 APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/284#pullrequestreview-6355737691), [#308 APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/308#pullrequestreview-6377502705), [#329 APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/329#pullrequestreview-6430393654); merged [policy](../devops/sonarqube.md). |
| Unit-only CI and E2E integration (#273) | [#295 APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/295#pullrequestreview-6355963332), [#330 APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/330#pullrequestreview-6431639251), [#333 APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/333#pullrequestreview-6446205056). |
| JUnit reliability (#315) | Three independent blocking findings: [missing/empty report](https://github.com/seng321-7th-team/PantryChef/pull/315#pullrequestreview-6393799696), [malformed XML and counts](https://github.com/seng321-7th-team/PantryChef/pull/315#pullrequestreview-6413468499), [unexplained surplus testcase outcomes](https://github.com/seng321-7th-team/PantryChef/pull/315#pullrequestreview-6424043691). Emre resolved the issues; [final APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/315#pullrequestreview-6430390693). |
| Staff authorization and order hardening | [#306 APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/306#pullrequestreview-6377400105), [#311 APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/311#pullrequestreview-6377639272). |
| CI PostgreSQL security and LAN fix | [#316 re-review APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/316#pullrequestreview-6413407774), [#332 APPROVED](https://github.com/seng321-7th-team/PantryChef/pull/332#pullrequestreview-6431745394); [my LAN finding](https://github.com/seng321-7th-team/PantryChef/issues/259#issuecomment-7875460521). |

The review links preserve actual formal decisions and reviewed revisions; an approval is specific to its PR evidence and does not imply acceptance of a different Final SHA.

### Coordination and meeting attribution

- [#265 QA feasibility/NFR confirmation](https://github.com/seng321-7th-team/PantryChef/issues/265#issuecomment-7780418558), [#300 performance fixture recommendation](https://github.com/seng321-7th-team/PantryChef/issues/300#issuecomment-7780652751), [#267 story estimates](https://github.com/seng321-7th-team/PantryChef/issues/267#issuecomment-7875011539), [#310 QA reservation scope](https://github.com/seng321-7th-team/PantryChef/pull/310#issuecomment-7922447483), [#273 QA CI policy](https://github.com/seng321-7th-team/PantryChef/issues/273#issuecomment-7960301206), [#338 F-02 evidence reply](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7960301870) record my individual decisions and feedback.
- [Sprint 4 task register](../sprint4-task-register.md) records the seven QA tasks and point allocation. [Draft meeting record #290](https://github.com/seng321-7th-team/PantryChef/pull/290) is the Scrum Master's meeting/decision evidence source; cite attributable entries once approved, without inventing attendance. [Draft runbook #327](https://github.com/seng321-7th-team/PantryChef/pull/327) / [#268](https://github.com/seng321-7th-team/PantryChef/issues/268) owns team demo/rehearsal. Individual rehearsal feedback has not occurred.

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
| What does 83.04% mean? | “It is backend unit-only line coverage on the recorded develop revision, 2,170 of 2,613 lines. The required minimum is 50 percent. Combined coverage includes integration tests; Sonar has another calculation. Coverage does not prove that every business rule is correct.” |
| Why use both integration reports and browser reports? | “They verify different things. PostgreSQL integration tests check transactions, constraints and persisted state. Browser tests check actual user journeys and visible outcomes across the real stack. Both are necessary evidence.” |
| How did you measure NFR-01/02? | “We used 20 virtual users, one second think time, a 60-second warm-up and 300-second measurement. We separated successful per-endpoint latency and sample counts. The achieved mix was 40/40/20. All 5,740 measured requests succeeded and inventory checks found no violation.” |
| What is p95? | “It is the latency at or below which 95 percent of the successful measured requests fall. We report it per endpoint. A read must be at or below two seconds and creation at or below three, with enough successful samples and at most one percent errors.” |
| How did you prove the benchmark did not oversell? | “Before and after snapshots and raw request keys were reconciled with actual orders, reservations and movements. All 1,380 write attempts including warm-up matched real orders. The final Tomato available quantity was 126,000 grams, and zero invariant violations were found.” |
| Why didn't you measure again after documentation changes? | “Evidence belongs to the exact measured SHA and environment. If changes do not affect the workload path, we preserve the result and document equivalence. If the Final candidate changes relevant behavior or constraints, we repeat the affected verification.” |
| Is green CI enough for Final release? | “No. The named RC must have all eight jobs green and the required coverage and reports, together with Docker startup, migration, recovery, smoke, performance reconciliation, Sonar and reviewed findings. A mandatory failure blocks release; missing evidence means HOLD.” |
| Why did you request changes on JUnit? | “A green job could hide missing or invalid reports, and a parser that ignored extra failed cases could produce false success. I requested validation and focused tests. The owner fixed the issues and I approved the reviewed revision.” |
| What is still outside your evidence? | “At preparation, the exact Final candidate and tag were pending. Native branded browser and some manual visual or LAN cases also need separate evidence. The two reservation read endpoints are planned outside delivered scope. Their underlying reservation behavior is covered.” |

## 7. Cross-role evidence consistency and open findings

This is a preparation-level consistency check of related owner records, not a formal approval of their deliverables. No other owner's files were modified.

| Cross-role record / finding | Current observation and required action | Owner |
| --- | --- | --- |
| [#273](https://github.com/seng321-7th-team/PantryChef/issues/273) CI policy | CLOSED / Completed (6/6) on 22 December; [Emre’s closure record](https://github.com/seng321-7th-team/PantryChef/issues/273#issuecomment-7961918514) confirms the policy and approved merged PRs. PR advisory checks become mandatory evidence on the exact RC under #275; the infrastructure closure is not release approval. | Emre |
| [#342](https://github.com/seng321-7th-team/PantryChef/pull/342) / [#261](https://github.com/seng321-7th-team/PantryChef/issues/261) user guide/smoke | [#342](https://github.com/seng321-7th-team/PantryChef/pull/342) is review-ready: initial d59744c tour checks 1–7 PASS and 8–9 partial; owner reports fresh real-stack order/cancel/late-cancel, audit, Staff permission, History and adjustment checks plus 16 responsive screenshots on `c66e71bc4815fa94e104835b216d6a8746674597`. Pre-freeze comparison at a867e7f found no application/API changes; exact-RC comparison and independent review pending. | Tuğçe / Bilgesu |
| [#338](https://github.com/seng321-7th-team/PantryChef/pull/338) / #282 UI acceptance | [PO v0.6 record](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7996446373): [F-02](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7964316713) four scoped Windows Chrome 1440×900 visual checks on `b7dfa33` (ambiguous cancellation, expired retry, duplicate warning, sign-out Stay) PASS with intercepted/simulated conditions; not full real-stack or RC evidence. F-05: [backend](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7964098029) on 76b9f80 reports 19 dev-only advisories, zero production; [frontend](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7964900470) zero advisories, with RC disposition pending. [F-07](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7996181759) on `c1ab597ffe828c66f4a11e0541fa6273afa9231b` real iPhone 12 Safari 27.3 plain HTTP LAN Waiter login/order/cancel 200/201/200; PO scoped acceptance, other roles/browsers and RC not verified. F-01/F-03 and remaining manual/independent acceptance require reconciliation. | Burcu, Ayşe/Emre for technical disposition |
| [#274](https://github.com/seng321-7th-team/PantryChef/issues/274) debt report | [#351](https://github.com/seng321-7th-team/PantryChef/pull/351) merged export tooling; trial on `1a99bb4` gate passed, 56 findings (25 fixed, 30 accepted, 1 false positive), zero open. [#353](https://github.com/seng321-7th-team/PantryChef/pull/353) follow-up remains open. Exact-RC/Final analysis ID, PDF/JSON and reviewed dispositions pending. | Emre / Ayşe |
| [#276](https://github.com/seng321-7th-team/PantryChef/issues/276) recovery | [#352](https://github.com/seng321-7th-team/PantryChef/pull/352) merged trial evidence: Windows 11 isolated DIND, `c66e71b` clean startup 148 s, restart/down/up retained data, each killed container healthy within 4.2 s, restore after data deletion 3.5 s and after new volumes 18 s; upgrade from sprint-3 on `1a99bb4` preserved old values in 14 tables. [Secret scan trial](https://github.com/seng321-7th-team/PantryChef/issues/276#issuecomment-7962567895) on 76b9f80 found no actual secrets. Exact-RC clean-machine, RPO/RTO, restore/restart, secrets and independent review pending. | Emre / Tuğçe |
| [#301](https://github.com/seng321-7th-team/PantryChef/issues/301), [#302](https://github.com/seng321-7th-team/PantryChef/issues/302), [#275](https://github.com/seng321-7th-team/PantryChef/issues/275) | Exact RC/tag identity and #301 verdict pending; #300 scoped measurement accepted but RC equivalence pending. Keep these distinctions in combined defense slides and final evidence. | QA, Emre, Burcu |
| [#267](https://github.com/seng321-7th-team/PantryChef/issues/267) / [#335](https://github.com/seng321-7th-team/PantryChef/pull/335) | Requirements freeze done; API 0.5.1 metadata now marks reservation reads planned. Some dated QA evidence describes API 0.5.0 and #335 pending at that earlier evidence date. Cite current baseline separately; no implemented mandatory reservation regression is removed. | Burcu / Ayşe / QA |

No additional contradiction requiring an immediate code change was established from these coordination records. The outstanding gaps must be reconciled before formal Final claims; record any actual defect, owner, retest and disposition in #301/#302. No external owner was assigned a new task or notified in this draft.

## 8. Rehearsal and peer feedback record

[Team demo runbook #327](https://github.com/seng321-7th-team/PantryChef/pull/327) remains draft. Internal rehearsal scheduled for **25 December 2026**; actual time and QA presentation duration will be finalized with Bilgesu against the team runbook before rehearsal. The formal jury date must be obtained from the official announcement; this draft does not establish attendance or completion.

| Activity | Status | Required evidence |
| --- | --- | --- |
| Individual QA script and linked examples | PREPARED | This file, reviewed by Bilgesu. |
| RC/Final evidence reconciliation before rehearsal | PENDING | #301/#302/#275 exact revision, verified verdict, accessible reports from the candidate/tag, with any gaps clearly disclosed. |
| Internal rehearsal | PENDING | Actual timestamp, participants and role, revision/environment, demonstrated steps and outcomes, link to #268 rehearsal record. |
| Individual feedback and peer evidence | PENDING | Dated attributable feedback from Bilgesu/team, issue/meeting link and corrections. |
| Rehearsal action/regression follow-up | PENDING | Actual finding, owner, impact, due date, retest or resolution and evidence. |
| Jury presentation | PENDING | Official date, actual participation and evidence after it occurs. |

After rehearsal, record actual values with the following template. Do not mark a practice run as the formal jury presentation.

| Actual date/time and participant | Tested revision / environment | Demonstrated / observed result | Feedback / owner / next action | Evidence link |
| --- | --- | --- | --- | --- |
| PENDING | PENDING | NOT RUN | PENDING | PENDING |

## 9. Acceptance Criteria and Definition of Done

| #303 criterion | Preparation status | Remaining proof |
| --- | --- | --- |
| AC1 strategy, risk, acceptance coverage, release decision | PREPARED — sections 1–2 | Confirm timing and actual RC decision. |
| AC2 representative rollback, concurrency, browser examples | PREPARED — section 3 | Confirm accessible Final-tested source and reports at rehearsal. |
| AC3 correct unit-only/combined, performance and limitations | PREPARED — section 4 | Reconcile #301/#302 Final figures; retain measured SHA attribution. |
| AC4 CI/report walkthrough | PREPARED — section 4 | Validate release links and fallback archive accessibility. |
| AC5 attributable individual contribution | PREPARED — section 5 | Add actual rehearsal/meeting record and remaining approved QA deliverables. |
| AC6 cross-role checks, rehearsal and peer evidence | PARTIAL — consistency notes; actual activity PENDING | Record actual feedback/rehearsal and dispositions; do not claim unperformed jury. |

**Definition of Done: PENDING.** Independent Scrum Master review, reconciliation with the available Final QA reports and actual rehearsal/peer feedback remain required. Formal jury presentation completion may only be recorded after it takes place.
