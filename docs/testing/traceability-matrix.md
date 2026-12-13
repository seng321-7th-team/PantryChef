# PantryChef — Requirements–Test Traceability Matrix

**Task:** S2-22 · **Owner:** Beyzanur Alpay · **Reviewer:** Burcu Ücük  
**Status:** Planned coverage. Test execution pending.

The mapping uses the current pull request drafts for [SRS PR #54](https://github.com/seng321-7th-team/PantryChef/pull/54), [Backlog PR #55](https://github.com/seng321-7th-team/PantryChef/pull/55), [FR/NFR PR #51](https://github.com/seng321-7th-team/PantryChef/pull/51) and [API PR #62](https://github.com/seng321-7th-team/PantryChef/pull/62). Functional rows summarize coverage. The acceptance-criterion table below shows individual test links and decision gates. For quality coverage, the [NFR verification table](quality-metrics.md) maps NFR-01 through NFR-15 to execution or review evidence.

| FR | Backlog story | Acceptance area | Planned test cases |
|---|---|---|---|
| FR-01 | US-01 | Role authorization | TC-03, TC-18, TC-23, TC-25, TC-28 |
| FR-02 | US-02 | Ingredient management | TC-04, TC-05, TC-14, TC-30, TC-31 |
| FR-03 | US-03 | Available inventory | TC-02, TC-06, TC-07, TC-08, TC-12, TC-16, TC-20 |
| FR-04 | US-04 | Inventory adjustments | TC-03, TC-05, TC-19 |
| FR-05 | US-05 | Recipe management | TC-01, TC-14 |
| FR-06 | US-06 | Order creation | TC-03, TC-06, TC-07, TC-09, TC-10, TC-21 |
| FR-07 | US-07 | Atomic reservation | TC-01, TC-06, TC-07, TC-08, TC-09, TC-15, TC-26, TC-33 |
| FR-08 | US-08 | Kitchen visibility | TC-03, TC-11, TC-21, TC-23 |
| FR-09 | US-09 | Preparation and consumption | TC-03, TC-11, TC-12, TC-13, TC-15, TC-21, TC-24, TC-27 |
| FR-10 | US-10 | Order completion | TC-11, TC-13, TC-21, TC-24, TC-28, TC-29 |
| FR-11 | US-11 | Pending cancellation | TC-13, TC-15, TC-16, TC-22 |
| FR-12 | US-12 | Exceptional cancellation | TC-17, TC-18, TC-19, TC-22, TC-23, TC-25, TC-32 |
| FR-13 | US-13 | Operation history | TC-05, TC-17, TC-19 |
| FR-14 | US-14 | Low-stock alerts | TC-02, TC-20, TC-31 |

US-15 and US-16 are tracked by the backlog as post-MVP. See [test definitions](test-cases.md) for expected outcomes.

## Decisions to confirm

| ID | Decision and evidence | Owner / follow-up |
|---|---|---|
| D-01 | Waiter-only order creation is confirmed by SRS FR-06, OpenAPI on develop and updated backlog #55. | TC-03 expects Manager 403 FORBIDDEN without mutation. |
| D-02 | [Burcu confirmed Emre’s configuration](https://github.com/seng321-7th-team/PantryChef/pull/82#issuecomment-7038967983) as the [Sprint 2 QA load-test baseline](quality-metrics.md#sprint-2-qa-load-test-baseline-d-02) for NFR-01/02. | Confirmed for Sprint 2 QA planning. Execution and measurements are pending. |
| D-03 | Emre and proposed NFR-16 in #51 suggest RPO ≤24 hours and RTO ≤30 minutes. | Proposed. Infrastructure owner and QA confirmation and restore evidence pending. |
| D-04 | [OpenAPI v0.2.1](../../api/openapi.yaml) and [ADR-005](../architecture/architecture-decisions.md#adr-005-persistent-idempotency-keys) confirm that a concurrent request with the same key waits for the first transaction. If it commits, the waiting request receives the saved response with `Idempotent-Replayed: true`; if it rolls back, the waiting request is processed normally. There is no separate in-progress response. | Confirmed by PR #91. TC-26/27. |
| D-05 | Ayşe confirmed 200 replay for same key/body, 409 for different or omitted key and 422 for same key with changed body. | Technical review confirmed. TC-16/17 capture responses and no duplicate effects. |
| D-06 | [OpenAPI v0.2.1](../../api/openapi.yaml) confirms HTTP 400 for `POST /orders` without `Idempotency-Key`. Malformed input returns 400; business-rule violations with valid input formats return 422 `VALIDATION_FAILED`. | Confirmed. TC-04/10/32. |
| D-07 | Use two Chef sessions or direct PATCH calls. Disable polling or stub 409 for UI feedback. | Review-confirmed strategy. TC-29 separates live stock verification from stubbed UI feedback. |
| D-08 | Confirmed in merged [PR #89](https://github.com/seng321-7th-team/PantryChef/pull/89): SRS FR-14 excludes deactivated ingredients from low-stock alerts, consistent with OpenAPI v0.2.0. | Confirmed. TC-31 covers the inactive-ingredient rule and remains planned. |
| D-09 | Ayşe confirmed keys are scoped by user and operation, consistent with the schema. | Confirmed. TC-33 remains planned. |
| D-10 | Architecture review #68 CR-02 records conflicting FR numbering in System Vision, the earlier SRS and the Sprint 2 SRS. | Burcu to confirm the canonical numbering. This matrix uses PR #54/#51 identifiers only. CR-01 opening stock follows the consistent current drafts, with Burcu’s final confirmation tracked by #68. |
| D-11 | [OpenAPI v0.2.1](../../api/openapi.yaml) and the [architecture decisions](../architecture/architecture-decisions.md) align with one reservation per order item and ingredient pair. Two items using the same ingredient create two reservations. | Contract aligned in PR #91. TC-06/26 include a shared-ingredient variant. |

## Acceptance-criterion coverage

Numbers follow the acceptance criteria order in backlog PR #55. Planned refers to test design. Blocked marks the variant or assertion requiring a decision. Partial marks a specific assertion that still needs a fixture or test step.

| Story | AC → planned case(s) | Exceptions |
|---|---|---|
| US-01 | 1 → TC-03/23; 2 → TC-06/16; 3 → TC-11/28; 4 → TC-04/05/14; 5 → TC-03/18/28; 6 → TC-17/18/25 | Planned |
| US-02 | 1/2/5 → TC-04; 8 → TC-04/30/31; 3/4 → TC-05; 6 → TC-02/05; 7 → TC-04 | Planned |
| US-03 | 1/2 → TC-02/06; 3 → TC-05/08; 4 → TC-06/12/16/20 | Planned |
| US-04 | 1 → TC-03/05; 2/3/4/5 → TC-05 | Planned |
| US-05 | 1–6 → TC-14, with TC-01 for quantities | Planned |
| US-06 | 1 → TC-03/06; 2 → TC-10; 3/4/5 → TC-06; 6 → TC-06/07/15 | AC1 confirmed (D-01); missing-key HTTP 400 confirmed (D-06) |
| US-07 | 1 → TC-01/06; 2–4 → TC-06/07; 5/6 → TC-07/15; 7 → TC-08; 8 → TC-09/26/33 | Replay, scope and shared-ingredient model confirmed (D-04/09/11) |
| US-08 | 1/2/3 → TC-11/21; 4 → TC-03/28 | Planned |
| US-09 | 1 → TC-03/24; 2 → TC-12/13/24; 3–5 → TC-12/27; 6/8 → TC-15; 7 → TC-12/27 | AC7 replay confirmed in OpenAPI and ADR-005 (D-04) |
| US-10 | 1 → TC-28; 2 → TC-11/13/24; 3 → TC-11/21/28; 4 → TC-13/29; 5 → TC-21 | TC-29 separates fixture-based UI feedback from live API evidence (D-07) |
| US-11 | 1–4 → TC-16; 3 → TC-15 as well; 5 → TC-16 retry variants; 6 → TC-13/24 | AC5 response and stock expectations confirmed by technical review (D-05) |
| US-12 | 1/2/3 → TC-17/18/25; 4/5/6/7 → TC-17; 3 also → TC-32; 8 → TC-18 | AC7 response, stock and audit expectations confirmed by technical review (D-05) |
| US-13 | 1/2/3 → TC-19 (2/3 also TC-05/17); 4 → TC-19 audit read access; 5 → TC-19 immutability evidence | Access checks planned. Contract evidence is separate from pending implementation verification for AC5 |
| US-14 | 1 → TC-04/20; 2 → TC-02/20; 3/4/5 → TC-20; FR-14 inactive-ingredient rule → TC-31 | D-08 confirmed by PR #89. TC-31 remains planned. |

## Sprint 3 acceptance and execution matrix

Owner Beyzanur Alpay · Reviewer Burcu Ücük · [S3-24](https://github.com/seng321-7th-team/PantryChef/issues/198)

Use [OpenAPI 0.3.0](../../api/openapi.yaml) for HTTP expectations. FR and US identifiers below refer to the Sprint 3 drafts in [#130](https://github.com/seng321-7th-team/PantryChef/pull/130) and [#128](https://github.com/seng321-7th-team/PantryChef/pull/128). The older Sprint 2 mapping above retains its original planned case IDs. The previous execution baseline is [develop CI run 47691116361](https://github.com/seng321-7th-team/PantryChef/actions/runs/47691116361) at `e5d462776e994ee741269999ff32c2ea4a0afe5d`. The backend job passed 35 suites (557 tests, 97.15% combined line coverage), including PostgreSQL 18 migration, order-read and transaction-retry suites. Frontend passed 15 files (233 tests, 96.37% line coverage). Use the document-qualified business-rule crosswalk in the [current backlog draft](https://github.com/seng321-7th-team/PantryChef/blob/ece090c2819603b6d688225010dffe3583696c4e/docs/product-backlog.md) when linking criteria. The crosswalk and updated US-07 criteria are drawn from that draft.

An earlier baseline is [develop CI run 47693274341](https://github.com/seng321-7th-team/PantryChef/actions/runs/47693274341) at `a6bff08a64a938e4ffcdb25c2e1affadafd9c9cc`. [Backend](https://github.com/seng321-7th-team/PantryChef/actions/runs/47693274341/job/146220400421) passed 46 suites (666 tests, **97.89% combined backend line coverage** with Jest and PostgreSQL 18). [Frontend](https://github.com/seng321-7th-team/PantryChef/actions/runs/47693274341/job/146220400453) passed 15 files (233 tests, 96.37% line coverage). These are develop results; release evidence remains open.

The current baseline is [develop CI run 47883676989](https://github.com/seng321-7th-team/PantryChef/actions/runs/47883676989) at `9fa8eda7f5210ebeee0584bbfc37a2bfdeae194d`. [Backend](https://github.com/seng321-7th-team/PantryChef/actions/runs/47883676989/job/146854871552) passed 57 suites (903 tests, **97.04% combined backend line coverage**, including PostgreSQL integration). [Frontend](https://github.com/seng321-7th-team/PantryChef/actions/runs/47883676989/job/146854872197) passed 21 files (317 tests, 97.28% line coverage). These runs verify develop only.

Passed means the named scope has evidence on the cited commit. Failed means a recorded execution differed from its assertion. Not run means execution evidence is missing. Blocked means a dependency prevents verification. No failed Sprint 3 acceptance case is recorded here. Report owner-PR evidence separately until those tests run on develop.

| FR / Story | Acceptance case | Develop evidence and still-open verification |
|---|---|---|
| FR-01 / US-01 | Login, identity, role and exceptional permission | **Passed, auth scope.** backend/src/auth/auth.controller.spec.ts, auth.service.spec.ts, jwt-auth.guard.spec.ts and roles.guard.spec.ts, plus backend/test/http-pipeline.spec.ts in baseline CI. Order-route denials are **Blocked** by [#145](https://github.com/seng321-7th-team/PantryChef/issues/145) and [#147](https://github.com/seng321-7th-team/PantryChef/issues/147). |
| FR-02 / US-02 | Ingredient lifecycle, unique name, initial stock only through adjustment | **Passed, PostgreSQL schema and opening-stock HTTP.** `ingredient-name-and-initial-stock.integration.spec.ts` checks constraints; `stock-recipe-endpoints.integration.spec.ts` verifies the manager adjustment and stock readback ([#188](https://github.com/seng321-7th-team/PantryChef/pull/188)). The remaining ingredient-management HTTP lifecycle is pending under [#140](https://github.com/seng321-7th-team/PantryChef/issues/140). |
| FR-03 / US-03 | Available stock equals physical minus reserved | **Passed, PostgreSQL schema and inventory service.** `initial-schema.integration.spec.ts` verifies generated availability; `inventory.integration.spec.ts` verifies stock reads and adjustment constraints ([#162](https://github.com/seng321-7th-team/PantryChef/pull/162)). Live order and stock readback is **Blocked** by [#145](https://github.com/seng321-7th-team/PantryChef/issues/145) and [#146](https://github.com/seng321-7th-team/PantryChef/issues/146). |
| FR-04 / US-04 | Authorized stock adjustment with reason and audit, physical never below reserved | **Passed, PostgreSQL service.** `inventory.integration.spec.ts` verifies opening stock with movement and audit, rejection below reserved stock without writes, and caller rollback of an initial stock row ([#162](https://github.com/seng321-7th-team/PantryChef/pull/162)). **Passed, HTTP with PostgreSQL.** `stock-recipe-endpoints.integration.spec.ts` verifies manager opening stock once and stock readback ([#188](https://github.com/seng321-7th-team/PantryChef/pull/188)). `backend/test/stock-recipe-endpoints.spec.ts` separately checks HTTP role guards with stubbed services. |
| FR-05 / US-05 | Versioned recipes, available portions, inactive ingredient, existing order snapshot | **Passed, PostgreSQL service.** `recipes.integration.spec.ts` verifies version preservation, an existing seeded order item's stored version, available portions and inactive ingredients ([#161](https://github.com/seng321-7th-team/PantryChef/pull/161)). **Passed, HTTP with PostgreSQL.** `stock-recipe-endpoints.integration.spec.ts` publishes and lists recipe versions ([#188](https://github.com/seng321-7th-team/PantryChef/pull/188)). Verification through actual order creation remains **Blocked** by [#145](https://github.com/seng321-7th-team/PantryChef/issues/145). |
| FR-06/07 / US-06/07 | Waiter-only write, atomic reservation, insufficient stock, replay, last-stock race | **Blocked on develop** by [#145](https://github.com/seng321-7th-team/PantryChef/issues/145). [US-07 AC 8–9](https://github.com/seng321-7th-team/PantryChef/blob/ece090c2819603b6d688225010dffe3583696c4e/docs/product-backlog.md#us-07--reserve-ingredients-atomically) maps to TC-09 (replay original success for identical requests, HTTP 422 IDEMPOTENCY_KEY_REUSED for a changed body, no duplicates). AC 7 maps to TC-08 (last-stock race). [#185](https://github.com/seng321-7th-team/PantryChef/pull/185) passed PostgreSQL reads and transaction retry on develop. **Unmerged PR evidence:** [#209 CI](https://github.com/seng321-7th-team/PantryChef/actions/runs/47721270745) at `f060a60edc9c467354eda6f710900eaa2788e150` covers order creation, reservation, shortage, concurrency and idempotency with branch fixtures. Develop verification remains open under S3-21 and S3-22. |
| FR-08 / US-08 | Chef sees active orders | **Passed, frontend component scope.** frontend/src/features/kitchen/KitchenBoardPage.test.tsx in baseline CI. **Passed, backend order reads.** backend/test/integration/orders-read.integration.spec.ts passed against PostgreSQL in the baseline after [#185](https://github.com/seng321-7th-team/PantryChef/pull/185) merged. The live browser flow still depends on [#181](https://github.com/seng321-7th-team/PantryChef/issues/181) and [#182](https://github.com/seng321-7th-team/PantryChef/issues/182). |
| FR-09/10 / US-09/10 | Preparing consumes exactly once, Ready has no additional stock effect | **Blocked on develop**, pending [#146](https://github.com/seng321-7th-team/PantryChef/issues/146) and [S3-25 smoke](https://github.com/seng321-7th-team/PantryChef/issues/199). TC-11/12/21/27. **Unmerged PR evidence:** [#210](https://github.com/seng321-7th-team/PantryChef/pull/210) at `770cca915e6ac5654d6ad00f4ec41614b3312718` reports local PostgreSQL service and HTTP tests for state transitions, one-time deduction and replay. No Actions run was found for that PR head. |
| FR-11/12 / US-11/12 | Pending release, late permission and reason, audit, no restitution | **Passed, PostgreSQL audit helper on develop.** `audit.integration.spec.ts` verifies late-cancellation audit fields, DB error propagation and rollback of both the ingredient update and audit insert ([#160](https://github.com/seng321-7th-team/PantryChef/pull/160)). `test-run.spec.ts` covers schema-name validation separately. **Blocked on develop** for cancellation ([#147](https://github.com/seng321-7th-team/PantryChef/issues/147), TC-16–19/22/25/32). **Unmerged PR evidence:** [#210](https://github.com/seng321-7th-team/PantryChef/pull/210) reports local PostgreSQL HTTP and service cases for pending release, permitted late cancellation, reason and authorization rejection, and no restoration of consumed stock. |
| FR-13 / US-13 | Manager-only immutable stock movement and audit history | **Passed, PostgreSQL service.** `history.integration.spec.ts` checks movement and audit filtering, ordering and pagination ([#169](https://github.com/seng321-7th-team/PantryChef/pull/169)). **Passed, PostgreSQL HTTP on develop.** `stock-recipe-endpoints.integration.spec.ts` verifies manager reads after a real adjustment, date filtering, long fractional dates and an empty page when from is later than to ([#206](https://github.com/seng321-7th-team/PantryChef/pull/206)). **Passed, HTTP pipeline with stubbed services.** `backend/test/stock-recipe-endpoints.spec.ts` verifies 403 for waiter and chef on both routes and rejects malformed queries. #206 implements shared count/page snapshots using repeatable-read transactions. A targeted concurrent-write snapshot or history immutability regression is not claimed. |
| FR-14 / US-14 | Alert for active item at equality and below using available stock, never for inactive ingredient | **Passed, PostgreSQL service.** `history.integration.spec.ts` covers equality, below/above threshold, reserved stock, inactive ingredients and the effect of adding stock ([#169](https://github.com/seng321-7th-team/PantryChef/pull/169)). The low-stock route is merged in [#188](https://github.com/seng321-7th-team/PantryChef/pull/188); `backend/test/stock-recipe-endpoints.spec.ts` supplies stubbed-service HTTP role-guard coverage. Alert changes across an actual order lifecycle remain blocked by the order writes. |
| NFR-01/02 | Agreed load profile and route-level p95 | **Not run**. Confirm targets in [S3-03](https://github.com/seng321-7th-team/PantryChef/issues/129) and link the [measurement protocol](quality-metrics.md). |
| NFR-12/14 | OpenAPI lint, automated CI and minimum 50% unit coverage | **Passed, develop CI and combined coverage.** OpenAPI lint, green CI and combined backend figures are recorded above for their own SHA. **Pending, release unit-only coverage.** The tagged release needs a standalone report with at least 50% unit-only line coverage per [S3-23](https://github.com/seng321-7th-team/PantryChef/issues/197); combined backend coverage includes PostgreSQL integration. MVP smoke ([S3-25](https://github.com/seng321-7th-team/PantryChef/issues/199)) and release sign-off ([#118](https://github.com/seng321-7th-team/PantryChef/issues/118)) remain open. |
