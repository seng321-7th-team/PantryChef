# Idempotency cleanup module – decision record

| Field | Value |
|---|---|
| Task | S4-17 Order Lifecycle & Idempotency Hardening ([#286](https://github.com/seng321-7th-team/PantryChef/issues/286)) |
| Decision | Option C: `IdempotencyCleanupModule`, imported by `AppModule` |
| Related ADRs | [ADR-002 Modular monolith and ADR-005 Persistent idempotency keys](architecture-decisions.md) |
| Production change | Module wiring only; `IdempotencyCleanupService` is unchanged |

## 1. Context

The Sprint 3 retrospective listed "Moving the idempotency cleanup service into its own module" as a
proposed follow-up ([Sprint 3 meeting notes](../sprint3-meeting-notes.md), section 8.3). S4-17 takes it
up together with the order lifecycle regression tests.

ADR-005 keeps `Idempotency-Key` records for at least 24 hours. Since
[#213](https://github.com/seng321-7th-team/PantryChef/pull/213) the records are removed by
[`IdempotencyCleanupService`](../../backend/src/orders/idempotency/idempotency-cleanup.service.ts):
once at start-up and then every hour, inside the API process, with the database clock (`now()`), a
`NODE_ENV=test` guard, and a run that is skipped while the previous one is still going.

Before this change the service was a provider of `OrdersModule`. `OrdersModule` otherwise holds the
order read endpoints and the status changes (HTTP and business flow). Every test module that imports
`OrdersModule` therefore also carried the scheduler; only the `NODE_ENV=test` guard kept it from
starting.

## 2. Options

**A. Keep the service in `OrdersModule`.**
- For: no change; the service sits next to the order flows that write the keys.
- Against: a background job is mixed into a module that is otherwise HTTP and business flow; every test
  module built from `OrdersModule` carries the scheduler.

**B. Move the service into `IdempotencyModule`.**
- For: the service sits with `IdempotencyService`, the other user of `idempotency_records`.
- Against: `IdempotencyModule` is imported by both `OrdersModule` and `OrderCreationModule` and today has
  no imports. Adding `DatabaseModule` and a scheduler turns it from a pure service that works only in
  the caller's transaction into a module with a background job, and brings the scheduler into every
  test module that builds the order flows.

**C. Own `IdempotencyCleanupModule`, imported by `AppModule`.**
- For: the job is wired once, where the process is assembled; `OrdersModule` and `IdempotencyModule`
  keep a single purpose; a test module includes the scheduler only when it asks for it.
- Against: one more module; the wiring lives in `AppModule`, so losing that import would stop the
  cleanup without an error (see the risk table).

## 3. Decision

Option C.

- [`IdempotencyCleanupModule`](../../backend/src/orders/idempotency/idempotency-cleanup.module.ts) imports
  `DatabaseModule`, provides `IdempotencyCleanupService` and exports nothing.
- [`AppModule`](../../backend/src/app.module.ts) imports it; [`OrdersModule`](../../backend/src/orders/orders.module.ts)
  no longer provides the service. `IdempotencyModule` is unchanged.

Reasons:

- ADR-002 runs the API as one process; a background job of that process is wired once, in the module
  that assembles the process.
- `OrdersModule` stays focused on the order HTTP endpoints and business flow.
- Test modules compile `OrdersModule` and `OrderCreationModule` without the scheduler; a test that
  needs the cleanup imports `IdempotencyCleanupModule` explicitly.

## 4. Risk assessment

| Risk | Likelihood | Impact | Mitigation | Status |
|---|---|---|---|---|
| The `AppModule` import is removed or lost in a merge, so the cleanup stops silently | Low | Medium: `idempotency_records` grows without limit; replays stay correct | `idempotency-cleanup.module.spec.ts` compiles `AppModule` and requires exactly one `IdempotencyCleanupService`, provided by `IdempotencyCleanupModule` | Mitigated |
| The scheduler starts inside a test run | Low | Low: an extra `DELETE` in a test schema | `NODE_ENV=test` guard in the service (Jest sets it); `OrdersModule` and `OrderCreationModule` no longer include the module, which a unit test checks | Mitigated |
| More than one API replica runs the job | Low (ADR-002 assumes one process) | Low: the `DELETE` is idempotent, so a second run deletes nothing more; the work is repeated | Accepted under ADR-002; scaling out would need a PostgreSQL advisory lock or a single scheduled runner | Accepted |
| One `DELETE` removes every expired row of the table in a single statement | Low at MVP volumes | Medium on a large backlog: a long statement and many row locks at once | `ix_idempotency_records_created_at` exists (initial migration `202612011200_initial_schema`, [`database-schema.md`](database-schema.md) sections 5 and 8); runs are hourly, so a run normally covers about one hour of keys; overlapping runs are skipped | Accepted; batching is a follow-up candidate |
| A key is kept up to about one hour longer than 24 hours (until the next run) | Certain | None: the contract and ADR-005 require at least 24 hours | The regression test pins the boundary: a key older than 24 hours that the cleanup removed creates a new order | Accepted |
| Observability is only a log line per run (deleted count or error code); no metric or health signal | Medium | Low to medium: a failing cleanup is visible only in the logs | Failed runs are logged and retried by the next run; the API never stops for it | Open; follow-up candidate |

## 5. Technical debt

Follow-up candidates; none of them blocks this change.

- **ADR text.** ADR-002 lists `OrdersModule` "with `IdempotencyCleanupService`", and ADR-005
  Consequences names the service without this record. Both need the new module and a link to this
  record (ADR sync, S4-19 candidate). The module table of the architecture README does not list this
  record yet (same candidate).
- **Batch deletes.** The cleanup deletes all expired rows in one statement. A limited, repeated
  `DELETE` would bound the statement time if the table grows (S4-20 candidate).
- **Observability.** No counter of deleted rows, last successful run or failed runs outside the logs
  (S4-20 candidate).
- **Multiple replicas.** The job relies on a single API process (ADR-002). Running several replicas
  would need an advisory lock or an external scheduler.
- **Fixed timings.** The 24-hour age and the one-hour interval are constants in code, not
  configuration. This matches the contract; changing them needs a code change.

## 6. Verification

- [`backend/src/orders/idempotency/idempotency-cleanup.module.spec.ts`](../../backend/src/orders/idempotency/idempotency-cleanup.module.spec.ts)
  (unit, part of the unit-only coverage):
  - imports DatabaseModule, provides IdempotencyCleanupService and exports nothing;
  - compiles on its own and resolves the service;
  - is imported by AppModule, which resolves exactly one IdempotencyCleanupService, in this module;
  - is not part of OrdersModule / OrderCreationModule, so a test module built from it runs no cleanup scheduler;
  - leaves IdempotencyModule a provider-free service of the caller's transaction.
- [`backend/test/integration/orders-lifecycle-regression.integration.spec.ts`](../../backend/test/integration/orders-lifecycle-regression.integration.spec.ts),
  test 8: a key older than 24 hours is removed by the cleanup; the same key and body then create a new
  order, not a replay (ADR-005). The test takes the service from `IdempotencyCleanupModule`.
- [`backend/test/integration/orders-idempotency-cleanup.integration.spec.ts`](../../backend/test/integration/orders-idempotency-cleanup.integration.spec.ts)
  (unchanged): the 24-hour boundary, every user and scope, the database clock.

## 7. Links

- [ADR-002 Modular monolith, ADR-005 Persistent idempotency keys](architecture-decisions.md)
- [`database-schema.md`](database-schema.md), section 4 (`idempotency_records`) and section 8 (indexes)
- [#213 Idempotency cleanup](https://github.com/seng321-7th-team/PantryChef/pull/213)
- [#286 S4-17 Order Lifecycle & Idempotency Hardening](https://github.com/seng321-7th-team/PantryChef/issues/286)
