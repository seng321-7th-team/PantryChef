# Final PostgreSQL integration regression

[S4-23 / #298](https://github.com/seng321-7th-team/PantryChef/issues/298) — Owner: Beyzanur Alpay; independent reviewer: Ayşe Dural. Scenario IDs follow the merged [Final acceptance matrix](final-acceptance-matrix.md) and [Final QA plan](final-test-plan.md). PR #318 was formally APPROVED by Burcu on revision `c4a93fb02a86024029fd0e89faaec71d41f6794c` ([review](https://github.com/seng321-7th-team/PantryChef/pull/318#pullrequestreview-6413374535)) and squash-MERGED into develop at [`b4605fb42dfe9b845308fe4dfc94dc24da12418a`](https://github.com/seng321-7th-team/PantryChef/commit/b4605fb42dfe9b845308fe4dfc94dc24da12418a). [#297](https://github.com/seng321-7th-team/PantryChef/issues/297) is closed.

## Acceptance coverage

| #298 criterion | Mapped evidence and scope |
| --- | --- |
| AC1 — Real PostgreSQL, isolated and repeatable data | PostgreSQL 18.7; migrated run-specific schemas, test-specific schemas for A05/A06 and independent suites for O12/S04. Repeat the focused command and inspect schema cleanup. |
| AC2 — Atomic reservation, rollback, concurrency, no overselling | O02, O04, O12: reuse existing last-stock, shared-ingredient, shortage and status-rollback tests; add creation rollback after reservation. |
| AC3 — Idempotency, cancellation, lifecycle, single stock consumption | O01, O04–O11: reuse existing create, replay, retention, cancellation, READY race and deadlock tests. |
| AC4 — Recipe versions, thresholds, 51+ low-stock, pagination, history and audit | A04–A06, A08 and S04: reuse snapshot/history tests; verify both 51 → 50 (page size 50) and 52 → 51 qualifying-record transitions and dynamic restock. |
| AC5 — Negative authorization, API contract and approved staff scope | S01–S05, O01, O06–O07, Q01: reuse current account, negative access, authorization and staff race tests; add second-audit rollback. Q01 reconciliation awaits #323. |
| AC6 — JUnit, commands, tested SHA and scenario references, explicit failures/skips/gaps | Commands and reconciliation evidence below. CI JUnit publication awaits #315; CI for the locally reconciled revision and downloadable JUnit artifact are pending. |

## Reused integration coverage

All file paths in the following table are under `backend/test/integration/`. Reused tests remain in their owner suites; this mapping does not add duplicate tests.

| Scenario | Test file | Existing test or parameterized group |
| --- | --- | --- |
| O01, Q01 | `orders-create-http.integration.spec.ts` | `creates the order: Location, an Order body in request order, and the same body from GET`; `401 UNAUTHENTICATED without a token`; `403 FORBIDDEN for %s`; `400 BAD_REQUEST without Idempotency-Key` |
| O02, O09, O12 | `orders-create.integration.spec.ts` | `1. sells the last 3 portions to exactly 3 of 10 concurrent orders`; `1b. compares and adds in PostgreSQL numeric: 3 × 0.1 fits into 0.3, 3 × 12.35 is 37.05`; `2. two concurrent requests with the same key and body create one order; the second is its replay`; `3. two concurrent requests with the same key and different bodies: 201 and 422 IDEMPOTENCY_KEY_REUSED`; `6. a 409 or 422 leaves no order, item, reservation, movement or key, and the stock as it was` |
| O02, O12 | `inventory-reservations.integration.spec.ts` | `leaves no trace when the transaction rolls back`; `is stopped by the database CHECK if more is reserved than is available, and writes nothing` |
| O03, O05 | `orders-read.integration.spec.ts`; `orders-status.integration.spec.ts` | Order listing status/sort groups; `4. READY: no stock movement and ready_at set; PENDING → READY and READY → READY are 409` |
| O04, O05, O09 | `orders-status.integration.spec.ts` | `two concurrent PREPARING requests without a key: one 200, one 409; stock deducted once`; `two concurrent PREPARING requests with the same key: 200 and its replay; stock deducted once` |
| O06, O07, O12 | `orders-status-cancel.integration.spec.ts` | `releases the reservations: reserved falls, on_hand stays, RELEASE movements in item order, ORDER_CANCELLED audit`; `7. late cancellation`; `8. PREPARING and a PENDING cancellation at the same time: exactly one wins, stock stays consistent`; `rolls back $target when idempotency completion fails` (PREPARING and CANCELLED) |
| O06–O11 | `orders-lifecycle-regression.integration.spec.ts`; `orders-lifecycle-http.integration.spec.ts` | `1. the last stock comes back with a PENDING cancellation: the refused key then creates a new order with the same body`; `4. two late cancellations at the same time: exactly one cancels, one audit entry, no stock change`; `5. READY and a late cancellation at the same time: the lock order decides, stock never moves`; late cancellation key replay, deadlock retry, expired key and HTTP rejection cases |
| O11 | `orders-idempotency-cleanup.integration.spec.ts` | `deletes a record created 24 hours and 1 second ago and keeps one created 23 hours 59 minutes ago` |
| A04–A06 | `inventory.integration.spec.ts`; `history.integration.spec.ts` | `rejects going below the reserved amount with 409 and writes nothing`; `listInventory searches without case, filters by active and low stock, and pages by name`; `lists active ingredients at or under their threshold, lowest available first`; `drops an alert as soon as stock is added` |
| A08 | `orders-create.integration.spec.ts`; `recipes.integration.spec.ts` | `8. after a recipe change new orders use the new version and earlier orders keep theirs`; `leaves existing order items on the version they were ordered with (ADR-007)`; `publishes nothing when the lines equal the current version, in any line order and letter case` |
| A04, A08, S04 | `history.integration.spec.ts`; `audit.integration.spec.ts` | `keeps the unit of a movement after the unit of its ingredient changes`; `orders movements of one transaction by id, so pages do not overlap`; `is rolled back together with the business write of the caller transaction` |
| S01, S05 | `users-http.integration.spec.ts` | `pages with page and size: totalItems and totalPages follow the filter, a page past the end is empty`; `GET %s is 403 FORBIDDEN for a WAITER and a CHEF`; `GET %s is 401 UNAUTHENTICATED without a token`; invalid payload/role cases |
| S02, S03 | `users-concurrency.integration.spec.ts`; `account-check.integration.spec.ts` | `two active managers deactivate each other at the same time: one succeeds, the other gets 409 LAST_ACTIVE_MANAGER`; `a token issued before the account was deactivated gets 401 on the next request, on every protected route`; `a permission granted after sign-in applies to the next request with the same token` |
| S04 | `users-http.integration.spec.ts` | `a change of both writes two entries in the same transaction, and GET /audit-logs lists them`; `active: false for an account that is already inactive is a request that changes nothing` |

### Merged-plan reconciliation and coverage boundaries

- A01/A02/Q03 authentication and role checks reuse `account-check.integration.spec.ts` (deactivated-token rejection, role from database), `catalog-endpoints.integration.spec.ts` (401/403 write denials), and `seed.integration.spec.ts` (first API start and stable seed). Full browser role/session, credential exposure and deployment security evidence remain separate.
- A03 reuses catalog creation/update/negative validation cases; A09 reuses `recipes.integration.spec.ts` (`publishes nothing when the lines equal the current version, in any line order and letter case`, `publishes one version for two equal requests at the same time`). A10 reuses `history.integration.spec.ts` (`names the ingredient of every movement, also after a rename or a deactivation`, `keeps the unit of a movement after the unit of its ingredient changes`).
- O08 is explicitly covered by the READY/late-cancellation lock-order group in `orders-lifecycle-regression.integration.spec.ts`. O10 uses existing idempotency and retry coverage for database effects; response-loss, browser session recovery and other UI variants remain #299 evidence.
- A07/O13/Q02 and browser portions of mixed-level cases await #299. Q01 awaits #323; Q05 automated report evidence awaits #315 and #299. Q04 module review, Q06 performance, Q07–Q09 deployment/restore/static analysis and G01–G06 acceptance/handoff use their respective owner and release evidence. This suite does not establish execution of all 43 acceptance-matrix cases.

### Shared fixture coverage — #296 merged into develop

The S4-11 fixture implementation merged as [`545be84898059510add35586c1d82c38620d32bc`](https://github.com/seng321-7th-team/PantryChef/commit/545be84898059510add35586c1d82c38620d32bc); [#266](https://github.com/seng321-7th-team/PantryChef/issues/266#issuecomment-7869185126) is closed. These owner-authored suites are reused without changes. They establish fixture readiness and complement the existing HTTP pagination, reservation-sensitive threshold, transaction failure and staff audit regressions.

| Scenarios | Existing owner file under `backend/test/integration/` | Reused verification |
| --- | --- | --- |
| A01/A02/S01 | `final-demo-auth.integration.spec.ts` | Rejects an invalid demo account password; preserves account identity and authentication after reseeding. |
| A04/A05/A06 | `final-demo-seed.integration.spec.ts` | Loads 53 fixture ingredients through the real Manager API and preserves them on rerun; initializes Tomato stock and preserves it on rerun; rejects invalid opening stock or Manager credentials without changing data. |
| A05/A06 | `final-low-stock-fixtures.integration.spec.ts` | Creates 51 distinct active low-stock ingredients; provides active sufficient-stock and inactive controls; preserves unrelated data, detects fixture conflicts, and supports idempotent reruns. |
| O01/O04/O05/O06/O07/O09 | `final-order-fixtures.integration.spec.ts` | Complete order lifecycle with exact inventory changes; pending and authorized late cancellation; identical retries and conflicting payload rejection; rejects fixture initialization in an unrelated schema. |
| S01/S02/S03 | `final-staff-fixtures.integration.spec.ts` | Active/inactive login, Manager activation and permission management, stable 20+11 Staff paging and filters, identity/hash preservation, and atomic rollback for conflicting filler data. |

The 51→50 and 52→51 regression tests, O12 controlled idempotency completion failure, and S04 controlled second-audit-write failure remain unchanged. Shared fixture tests do not replace these regression assertions.

## New #298 regression tests

| Scenario | File | Test name / verification |
| --- | --- | --- |
| A05 | `inventory-low-stock.integration.spec.ts` | `A05 returns stable, complete active low-stock pages with global pagination totals` — reverse insertion, 52 IDs in three pages, repeated read and empty fourth page. |
| A06 | `inventory-low-stock.integration.spec.ts` | `A06 returns all active alerts globally and uses available stock at the inclusive threshold` — 51 below plus one equal after reservation, exclude inactive and sufficient stock. |
| A06 | `inventory-low-stock.integration.spec.ts` | `A06 restocking a qualifying ingredient updates the global alerts and every page without losing records` — real Manager adjustment, 52 → 51, removed ID excluded, full pagination reconciled. |
| A06 | `inventory-low-stock.integration.spec.ts` | `A06 splits exactly 51 qualifying records into 50 + 1 and reconciles 50 after restocking` — mixed-case names, equality and reservation-sensitive rows, inactive and sufficient-stock controls, unfiltered inventory, low-stock page size 50 and 51 → 50 after real restock. |
| O12 | `orders-create-rollback.integration.spec.ts` | `O12 rolls back creation when idempotency completion fails and safely retries the same request` — PostgreSQL trigger verifies preceding reserve writes, injects final-write failure, checks all order-table counts, stock and audit, retries and replays. |
| S04 | `staff-audit-rollback.integration.spec.ts` | `S04 rolls back both staff changes and the first audit when the second audit fails` — target-specific trigger verifies preceding mutations, checks HTTP Problem Details and original PostgreSQL error, verifies full rollback, successful retry and two distinct audit entries. |

## Isolation and reproduction

Use a disposable PostgreSQL 18 database with a role that can create schemas and functions. The existing Jest global setup and teardown name and drop only that run's schemas. Each A05/A06 case creates a fresh schema, and O12/S04 each use an independent schema and scoped trigger. Drop the trigger and function in a finally block. Never reset a shared or historical database.

Set `TEST_DATABASE_URL` to the disposable database connection string and install dependencies with the backend lockfile. From repository root:

```bash
cd backend
npm ci --ignore-scripts
: "${TEST_DATABASE_URL:?Set TEST_DATABASE_URL to a disposable PostgreSQL database}"
npm test -- --runInBand --runTestsByPath test/integration/inventory-low-stock.integration.spec.ts test/integration/orders-create-rollback.integration.spec.ts test/integration/staff-audit-rollback.integration.spec.ts
# Repeat the focused command against the same disposable server to verify independent schemas.
npm test -- --roots=test/integration
npm run typecheck
npm run lint
```

Without `TEST_DATABASE_URL`, database suites skip and provide no execution evidence.

## Historical evidence and dependencies (18 December candidate)

Local verification was performed on the uncommitted QA changes over merge commit `08aa8d824c7a0073a4b0194cb5ab421b63701598` (develop `38203d400c686353337cd81d585ee06cf016f3fe`, original QA commit `09af61585c781d005c557ae200f82d4de5e58b21`). Record the final committed SHA and CI run/attempt when available. Do not use these local results as Final release evidence.

- [#266 / #296](https://github.com/seng321-7th-team/PantryChef/pull/296): shared fixture PR is open at `2810a66e1a31eedc0f30be3c98bd3f6520f6ec88`; merge pending. QA capacity coordination is recorded in [#266](https://github.com/seng321-7th-team/PantryChef/issues/266#issuecomment-7845673200). The independent schemas use existing fixture helpers.
- [#297 / #318](https://github.com/seng321-7th-team/PantryChef/pull/318): Final QA plan APPROVED and MERGED; issue #297 automatically closed. The merged plan and matrix are included in this branch at develop SHA `b4605fb42dfe9b845308fe4dfc94dc24da12418a`.
- [#288 / #323](https://github.com/seng321-7th-team/PantryChef/pull/323): PR open at `cb4dd0cfa1c456a578bde08f7b65086b33f3a19d`; Q01 contract reconciliation and additional negative authorization evidence pending.
- [#273 / #315](https://github.com/seng321-7th-team/PantryChef/pull/315): PR open at `e4ed519c1f94eabcde36f3377afc1d29fc806630`; JUnit publication and validation changes pending following [REQUEST_CHANGES](https://github.com/seng321-7th-team/PantryChef/pull/315#pullrequestreview-6413468499). No machine-readable JUnit artifact is claimed. CI #867 passed for the preceding #325 revision; reconciliation CI remains pending.
- Full acceptance still requires independent review, reviewed merge, exact revision evidence and any remaining scenario variants. Browser, performance and Final release verification remain separate.

### Local run record — 18 December 2026

Environment: macOS 26.6.2 arm64; Docker Engine 29.10.1; PostgreSQL 18.7 (Debian 18.7-1.pgdg13+5) in a dedicated disposable container, isolated database and loopback-only dynamically assigned port; Node 26.14.0 and npm 11.21.3. Backend packages installed with the lockfile using `npm ci --ignore-scripts`. No shared database was used.

| Check | Suites | Passed | Failed | Skipped | Duration | Result |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| First development attempt (focused) | 3 | 4 | 1 | 0 | 2.484 s | FAIL — S04 expected UUID-sorted audit entries in insertion order. |
| Corrected focused run 1 | 3 | 5 | 0 | 0 | 2.542 s | PASS |
| Corrected focused run 2 | 3 | 5 | 0 | 0 | 1.898 s | PASS |
| Full PostgreSQL integration regression | 34 | 342 | 0 | 0 | 9.439 s | PASS |
| Backend TypeScript typecheck | — | — | — | — | — | PASS |
| Backend ESLint | — | — | — | — | — | PASS |

The initial lint run rejected untyped response access in A05/A06; the response helper now uses the existing inventory types. The S04 assertion checks exactly two audit entries regardless of UUID ordering. Both fixes change tests only and preserve the intended behavior. No application defect was observed in these runs. After the full suite, inspection of the disposable database found no remaining test schemas.

SHA-256 of the test files in the successful local working-tree runs (listed in the order of the focused command):

- `inventory-low-stock.integration.spec.ts`: `55c46b17e14ec84c9efc0f1005ed2e99cc84823702107ca152b75c330aceeb98`
- `orders-create-rollback.integration.spec.ts`: `31a30e33cf3023b6c204cd6b1b5031e9bb2ae25d659d4168960a95978154ba5a`
- `staff-audit-rollback.integration.spec.ts`: `e5e804bd8297fd7aab26992b6889548f1332563d097667edb8809261ec459cd1`

Final committed revision and CI JUnit artifact: pending / NOT RUN. The local result counts describe the observed Jest runs; they are not additive across repeated runs.

### A06 reconciliation — 18 December 2026

The approved #318 plan requires both the 51 → 50 and 52 → 51 variants. The new 51-record case uses mixed-case names, an inclusive-threshold record and a separate reservation-sensitive record, and independently checks unfiltered controls plus page size 50 for the low-stock-only filter before and after a real Manager stock adjustment. All cases use fresh, migrated schemas and the original 52-record tests are retained.

Local verification on uncommitted changes over PR #325 revision `b0afcf936a9ee3aa75ec69f12c9774e5b619bd9a` used the same host/runtime versions as above (Node 26.14.0, npm 11.21.3, Docker Engine 29.10.1, PostgreSQL 18.7) with a newly created disposable, loopback-only PostgreSQL database. The focused command was `npm test -- --runInBand --runTestsByPath test/integration/inventory-low-stock.integration.spec.ts`, executed twice. The complete regression command was `npm test -- --roots=test/integration`.

| Check | Suites | Passed | Failed | Skipped | Duration | Result |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Focused inventory run 1 | 1 | 4 | 0 | 0 | 3.288 s | PASS |
| Focused inventory run 2 | 1 | 4 | 0 | 0 | 2.723 s | PASS |
| Full PostgreSQL regression | 34 | 343 | 0 | 0 | 19.693 s | PASS |
| Backend TypeScript typecheck | — | — | — | — | — | PASS |
| Backend ESLint | — | — | — | — | — | PASS |

The final run adds one test to the historical 342/342 local baseline. Test-schema inspection returned zero remaining schemas. The final tested inventory file SHA-256 is `13bb9f3abc5483c4917ccd65881bc72a6b8c2690060b05fee7e347cebc0ef7d7`; O12 and S04 files remain unchanged. Reconciliation commit, CI and JUnit artifact evidence are pending / NOT RUN. #318 approval is confirmed, with merge still pending at the time of this verification.

### Verification after merged QA plan — 18 December 2026

Reconciled the #325 branch with develop `b4605fb42dfe9b845308fe4dfc94dc24da12418a` at merge commit `db789430099514e297f74208006f4a938d9678ec`. The A06 working-tree patch was preserved byte-for-byte during the merge. The approved and merged QA plan explicitly requires both 51 → 50 and 52 → 51 variants.

Fresh disposable PostgreSQL 18.7, Docker Engine 29.10.1, Node 26.14.0, npm 11.21.3. The three focused files named in the original reproduction command were run twice, followed by the complete integration suite and static checks.

| Check | Suites | Passed | Failed | Skipped | Duration | Result |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Focused regression run 1 | 3 | 6 | 0 | 0 | 1.993 s | PASS |
| Focused regression run 2 | 3 | 6 | 0 | 0 | 2.027 s | PASS |
| Full PostgreSQL integration regression | 34 | 343 | 0 | 0 | 8.349 s | PASS |
| Backend TypeScript typecheck | — | — | — | — | — | PASS |
| Backend ESLint | — | — | — | — | — | PASS |

Compared with the earlier 342/342 local regression, this is one additional passing test. No failed or skipped tests were reported in these runs. Test schema inspection found zero remaining test schemas. Test file hashes match the 51-record reconciliation and previously verified O12/S04 files; these are local execution results over the merge commit plus the working-tree changes. Final reconciliation commit CI and JUnit artifact remain pending at the time of writing.

## Develop reconciliation — 20 December 2026

- Tested local merge HEAD: `8dc3a39770aa3a8b6e3196e75dea44f8734ec4b3`, parents `7f9770bda64ec6f14afffb3c0eb6e353f341f6a7` and develop `864c62c4048f5a2191ac7d7aa2e06d008bdcff58`.
- Merge incorporated #296 shared fixtures, #316 CI/Docker hardening and #324 frontend history rendering without conflicts. Original QA commits `09af615`, `b0afcf9`, `7f9770b` and the three regression test files are unchanged. The only new QA working-tree edit is this traceability document.
- Environment: macOS arm64, Docker Engine 29.10.1, Node 26.14.0, npm 11.21.3 and PostgreSQL 18.7. A disposable PostgreSQL container labelled `pantrychef.qa=298-reconciliation`, database `pantrychef_298_regression` and a dynamically published loopback-only port were used. Installed backend dependencies via `npm ci --ignore-scripts`; `TEST_DATABASE_URL` selected this database, and `DATABASE_URL` was unset. No shared demo or E2E/performance fixture database was accessed.

| Check | Suites | Passed | Failed | Skipped | Duration | Status |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Focused regression run 1 | 3 | 6 | 0 | 0 | 1.860 s | PASS |
| Focused regression run 2 | 3 | 6 | 0 | 0 | 6.790 s | PASS |
| Full PostgreSQL integration regression | 39 | 375 | 0 | 0 | 57.291 s | PASS |
| Backend TypeScript | — | — | — | — | — | PASS |
| Backend ESLint | — | — | — | — | — | PASS |
| Schema cleanup | — | — | — | — | — | PASS — zero remaining non-system test schemas and zero public tables |

Commands were the focused and full integration commands documented above. The full suite includes all five merged S4-11 fixture suites; the increase from the previous 343 to 375 passing tests is 32, with five additional suites. The 343/343 result remains historical evidence on the previous revision, not the result of this run. Local Jest logs are retained in `/private/tmp/pantrychef-298-reconcile-20261220/`; CI evidence for the subsequent publication revision is tracked in PR #325.

### Current dependencies and acceptance gaps

- [#296](https://github.com/seng321-7th-team/PantryChef/pull/296) MERGED; [#266](https://github.com/seng321-7th-team/PantryChef/issues/266) closed. Fixture provisioning cases exercised in the current full run and mapped above.
- [#323](https://github.com/seng321-7th-team/PantryChef/pull/323) OPEN at `cb4dd0cfa1c456a578bde08f7b65086b33f3a19d`; Q01 API 0.5.0 contract/negative authorization reconciliation remains pending (AC5). No owner tests have been copied from the open PR.
- [#315](https://github.com/seng321-7th-team/PantryChef/pull/315) OPEN at `2bc8aa680238951cfcc260c0e09a693192c2503b`, [REQUEST_CHANGES](https://github.com/seng321-7th-team/PantryChef/pull/315#pullrequestreview-6424043691) remains unresolved. JUnit artifact validation and publication on the reconciled revision are NOT RUN (AC6). No reporting infrastructure has been copied.
- [#326](https://github.com/seng321-7th-team/PantryChef/pull/326) remains OPEN; README fixture guidance is coordination only. [#328](https://github.com/seng321-7th-team/PantryChef/pull/328) remains OPEN with local browser evidence and CI #885; browser acceptance and CI E2E publication remain separate.
- [#325](https://github.com/seng321-7th-team/PantryChef/pull/325) had remote head `7f9770bda64ec6f14afffb3c0eb6e353f341f6a7` at the time of local execution, awaiting Ayşe's independent review. The prior CI #870 is historical evidence on that revision. The reconciled candidate requires its own CI evidence and independent acceptance through the existing PR.
