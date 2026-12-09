# PantryChef — Sprint 3 Software Test Plan

Owner Beyzanur Alpay · Reviewer Burcu Ücük · [S3-20](https://github.com/seng321-7th-team/PantryChef/issues/194)

## Scope and sources

Verify the order lifecycle and stock invariants across waiter, chef and manager workflows. Cover login and authorization, menu and recipe versions, stock adjustments, alerts and history. Staff administration, table reservations, procurement and goods receipt are outside Sprint 3. Use [OpenAPI 0.3.0](../../api/openapi.yaml), [ADR-004 to ADR-007](../architecture/architecture-decisions.md), and the [S3-01 scope decision](https://github.com/seng321-7th-team/PantryChef/issues/124). Track draft backlog and SRS/NFR criteria through [#128](https://github.com/seng321-7th-team/PantryChef/pull/128) and [#130](https://github.com/seng321-7th-team/PantryChef/pull/130).

| Level | Execution | Pass criteria |
|---|---|---|
| Unit | Jest for backend and Vitest for frontend. Use deterministic fixtures and existing implementation tests. | Aggregate shared recipe ingredients, scale quantities, preserve all-or-nothing reservation decisions, verify authorization and UI behavior within the tested boundary. |
| PostgreSQL integration | Exercise the real API and database using synthetic data and a migrated schema per suite. | Assert HTTP status and error codes alongside committed orders, reservations, stock, movements and audit records. Prove no partial writes, no excess reservation and exactly-once stock effects under concurrent or replayed requests. |
| MVP smoke | Use the real API-backed browser app with seeded waiter, chef and manager accounts. | One order follows Pending → Preparing → Ready. Pending reserves without changing physical stock; Preparing consumes the reservation and deducts stock once; replay and Ready cause no additional deduction. |
| Quality | Use the [quality protocol](quality-metrics.md) for contract, coverage and performance verification. | Capture reports for the same commit. Evaluate performance against confirmed conditions and objectives. |

## Cancellation and rejected transitions

Verify these in PostgreSQL integration using authenticated HTTP requests and database readback. Use the S3-22 [planned cases](test-cases.md) and the candidate tests in [#210](https://github.com/seng321-7th-team/PantryChef/pull/210), including backend/test/integration/orders-status-http.integration.spec.ts and orders-status.integration.spec.ts.

- Pending cancellation (TC-16): a permitted actor receives 200; reservations are released, available stock increases, and on-hand stock remains unchanged.
- Authorized late cancellation (TC-17): exercise manager and specifically permitted waiter with a valid reason. Verify the audit entry, prior status and actor, and confirm consumed stock is not restored.
- Unauthorized or malformed cancellation (TC-18/32) and rejected transitions (TC-13/28): exercise role denial, missing or invalid reason, and invalid source/target status. Assert the contract error and compare order, reservation, inventory, movement and audit state before and after.

The real MVP smoke is the seeded success path from Pending through Preparing to Ready and its stock effects. Cancellation and rejection results are recorded in the integration suite.

## Environment and data

Use the Node version in [.nvmrc](../../.nvmrc), lockfiles with npm ci, and disposable PostgreSQL 18 with TEST_DATABASE_URL pointed only at the test database. Use the migration and test commands in the [backend README](../../backend/README.md) and the [CI workflow](../../.github/workflows/ci.yml). Run backend npm test for the baseline, npm run test:cov for coverage, and frontend npm run test:coverage. Record whether PostgreSQL suites ran. Use a fresh Compose stack and the S3-11 seed for smoke. Confirm API /v1/health and working role sessions before beginning.

Use synthetic users, an authorized late-cancel waiter, two ingredients and versioned recipes. Include one shared ingredient, one exact stock boundary, and one recipe with a shortage on only its second ingredient. Use independently authenticated sessions, distinct connections and a common start signal for concurrent orders. Use fresh idempotency keys except in replay cases. Reset per-case data and capture readback after the transaction settles.

## Evidence and release criteria

Record case ID, expected and actual status and balances, commit SHA, API/schema version, date, environment, sanitized evidence and CI URL. For denials, rollback and races, capture before/after row counts and stock, reservation, movement and audit state. Report Planned, Passed, Failed or Blocked per case and link the dependency or defect. A pass requires the expected response and committed effects. Use the [existing cases](test-cases.md) as a planned baseline and the [matrix](traceability-matrix.md) for current mappings. Sprint 2 history is preserved in [#82](https://github.com/seng321-7th-team/PantryChef/pull/82) and [#93](https://github.com/seng321-7th-team/PantryChef/pull/93).

Release evidence requires passing critical cases, an actual MVP smoke result, and CI and test reports tied to the tagged release commit. Require at least **50% unit-only line coverage** on that commit and retain the standalone unit report. The combined backend CI percentage includes PostgreSQL integration coverage. Report it separately from the unit-only result. See the [coverage protocol](quality-metrics.md#sprint-3-quality-metrics-and-verification-criteria) for the test selection and production code scope. File blocking defects for unauthorized writes, partial commits, excess reservations or duplicate deductions. Rerun affected cases after changes. Burcu reviews acceptance coverage, Ayşe reviews transaction and API expectations, and Emre reviews CI/coverage evidence.

## Observed baseline and planned work

[CI run 47663639760](https://github.com/seng321-7th-team/PantryChef/actions/runs/47663639760) on develop commit 9f5b9b0700adfd03e3fe3cc596b0b0f6cf4b1210 passed the existing backend, frontend, OpenAPI, links and Compose checks. The PostgreSQL tests in that run cover migrations. The order creation tests from [#209](https://github.com/seng321-7th-team/PantryChef/pull/209) now have develop evidence, recorded below. Status and cancellation tests in [#210](https://github.com/seng321-7th-team/PantryChef/pull/210) remain PR evidence. Order lifecycle, authorization on the new order endpoints, concurrent last stock and demo smoke execution await [order implementation](https://github.com/seng321-7th-team/PantryChef/issues/145), [status](https://github.com/seng321-7th-team/PantryChef/issues/146), [cancellation](https://github.com/seng321-7th-team/PantryChef/issues/147), and the [demo seed and integration](https://github.com/seng321-7th-team/PantryChef/issues/150).

## S3-21 order reservation unit evidence

[S3-21 #195](https://github.com/seng321-7th-team/PantryChef/issues/195) was verified on develop commit [`3b9e5d5`](https://github.com/seng321-7th-team/PantryChef/commit/3b9e5d57e814693e8e4c8b3e0167388edf89516f) after [#209](https://github.com/seng321-7th-team/PantryChef/pull/209) merged. The targeted unit run used the backend lockfile and ran without `TEST_DATABASE_URL`.

| Acceptance criterion | Existing Jest evidence |
|---|---|
| Shared ingredients and portion scaling | [Order service spec](../../backend/src/orders/orders.service.spec.ts) checks the demand for every item and recipe line, including repeated menu items and the same ingredient across different items. [Reservation service spec](../../backend/src/inventory/reservations.service.spec.ts) verifies quantity multiplication and the per-ingredient reserved total. |
| Complete reservation | The order service spec verifies one reservation line per order item and ingredient with the locked stock rows. The reservation service spec checks ACTIVE rows, reserve movements and the inventory update within the caller's transaction. |
| Insufficient stock creates no order or partial reservation | The order service spec checks `409 INSUFFICIENT_STOCK` and verifies that execution stops at `findShortfalls` before order or reservation writes. |

From `backend/`:

```sh
npm test -- --runInBand --runTestsByPath src/orders/orders.service.spec.ts src/inventory/reservations.service.spec.ts
```

Result: 2 suites and 43 tests passed. [Develop CI](https://github.com/seng321-7th-team/PantryChef/actions/runs/48289038328) separately ran PostgreSQL integration tests against the same commit. The unit result covers the reservation decisions and port calls. The PostgreSQL run provides persisted-state evidence.
