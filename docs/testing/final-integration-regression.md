# Final PostgreSQL integration regression

[S4-23 / #298](https://github.com/seng321-7th-team/PantryChef/issues/298) — Owner: Beyzanur Alpay; independent reviewer: Ayşe Dural. Scenario IDs follow the [Final acceptance matrix in PR #318](https://github.com/seng321-7th-team/PantryChef/pull/318), whose formal approval is pending.

## Acceptance coverage

| #298 criterion | Mapped evidence and scope |
| --- | --- |
| AC1 — Real PostgreSQL, isolated and repeatable data | PostgreSQL 18.7; migrated run-specific schemas, test-specific schemas for A05/A06 and independent suites for O12/S04. Repeat the focused command and inspect schema cleanup. |
| AC2 — Atomic reservation, rollback, concurrency, no overselling | O02, O04, O12: reuse existing last-stock, shared-ingredient, shortage and status-rollback tests; add creation rollback after reservation. |
| AC3 — Idempotency, cancellation, lifecycle, single stock consumption | O01, O04–O11: reuse existing create, replay, retention, cancellation, READY race and deadlock tests. |
| AC4 — Recipe versions, thresholds, 51+ low-stock, pagination, history and audit | A04–A06, A08 and S04: reuse snapshot/history tests; verify 52 qualifying records and dynamic restock. |
| AC5 — Negative authorization, API contract and approved staff scope | S01–S05, O01, O06–O07, Q01: reuse current account, negative access, authorization and staff race tests; add second-audit rollback. Q01 reconciliation awaits #323. |
| AC6 — JUnit, commands, tested SHA and scenario references, explicit failures/skips/gaps | Commands and local evidence below. CI JUnit publication awaits #315; final exact committed SHA and downloadable CI artifact are pending. |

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

## New #298 regression tests

| Scenario | File | Test name / verification |
| --- | --- | --- |
| A05 | `inventory-low-stock.integration.spec.ts` | `A05 returns stable, complete active low-stock pages with global pagination totals` — reverse insertion, 52 IDs in three pages, repeated read and empty fourth page. |
| A06 | `inventory-low-stock.integration.spec.ts` | `A06 returns all active alerts globally and uses available stock at the inclusive threshold` — 51 below plus one equal after reservation, exclude inactive and sufficient stock. |
| A06 | `inventory-low-stock.integration.spec.ts` | `A06 restocking a qualifying ingredient updates the global alerts and every page without losing records` — real Manager adjustment, 52 → 51, removed ID excluded, full pagination reconciled. |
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

## Evidence and open dependencies

Local verification was performed on the uncommitted QA changes over merge commit `08aa8d824c7a0073a4b0194cb5ab421b63701598` (develop `38203d400c686353337cd81d585ee06cf016f3fe`, original QA commit `09af61585c781d005c557ae200f82d4de5e58b21`). Record the final committed SHA and CI run/attempt when available. Do not use these local results as Final release evidence.

- [#266 / #296](https://github.com/seng321-7th-team/PantryChef/pull/296): shared fixture merge pending. The independent schemas use existing fixture helpers.
- [#297 / #318](https://github.com/seng321-7th-team/PantryChef/pull/318): Final QA plan independent review pending.
- [#288 / #323](https://github.com/seng321-7th-team/PantryChef/pull/323): Q01 contract reconciliation and additional negative authorization evidence pending.
- [#273 / #315](https://github.com/seng321-7th-team/PantryChef/pull/315): JUnit publication and validation changes pending. No machine-readable JUnit artifact or new CI run is claimed.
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
