# Architecture defense and technical handoff

| Field | Value |
|---|---|
| Task | S4-21 Architecture Defense & Technical Handoff ([#294](https://github.com/seng321-7th-team/PantryChef/issues/294)) |
| Owner | Ayşe Dural, Lead Software Architect and Technical Lead |
| Reviewer | Burcu Ücük |
| State of the code | `develop` at `a202843` (S4-19, #335), 22 December 2026 |
| Related | [Architecture decisions](architecture-decisions.md), [architecture index](README.md), [backend debt register](backend-debt-register.md), [API contract](../../api/README.md) |

This is the architecture part of the jury presentation and a handoff for the team. It covers eight
topics. Each topic has the points to present, an example from our own pull requests and the
questions the jury may ask. The time per topic is set once the jury date and the slot length are
announced.

| Topic | Decision record | Evidence |
|---|---|---|
| Modular monolith | ADR-002 | #311 (`IdempotencyCleanupModule`) |
| Kysely and PostgreSQL | ADR-001, ADR-012 | #306, #323 |
| Locks and transactions | ADR-004, ADR-014 | #306, #311 |
| Authentication and the per-request account check | ADR-013, ADR-014 | #306 |
| Idempotency | ADR-005 | #311 |
| 415 and the negative authorization matrix | ADR-003 | #323 |
| Deployment | ADR-011 | #315, #330, #335 |
| Technical debt and SonarQube | debt register | #312, #320 |

## 1. Modular monolith

PantryChef runs as one NestJS process. Responsibilities are split into modules, and modules call each
other only through their service interfaces; a module never writes another module's tables (ADR-002).
The reason: an order must reserve every ingredient or none. Split across services, these steps would
need distributed transactions or compensation logic.

- **Five modules:** Auth/Users, Catalog/Recipes, Orders, Inventory/Reservations, Audit. They share one
  PostgreSQL database and one transaction context.
- **Trade-off:** we gave up scaling and deploying services on their own, and chose consistency and
  simplicity. The team is small and the project is one semester long.
- **Boundary fix in the Final release:** the 24-hour idempotency cleanup moved out of `OrdersModule` into
  its own `IdempotencyCleanupModule`, imported by `AppModule`. Before, every test module that imported
  `OrdersModule` also carried the scheduler; only a `NODE_ENV=test` guard kept it from starting. The
  service itself did not change, only its wiring.

**Example:** [#311 (S4-17)](https://github.com/seng321-7th-team/PantryChef/pull/311),
[`idempotency-cleanup.module.ts`](../../backend/src/orders/idempotency/idempotency-cleanup.module.ts);
decision record [`idempotency-cleanup-module.md`](idempotency-cleanup-module.md).

## 2. Kysely and PostgreSQL

Data access uses Kysely, a typed SQL query builder, over PostgreSQL 18.7 (ADR-012, ADR-011). ADR-012
lists what the tool must do: explicit transactions, `SELECT … FOR UPDATE` row locks in a chosen order,
the DDL of `database-schema.md` §5 unchanged (a stored generated column, partial unique indexes,
multi-column `CHECK` constraints, composite foreign keys), migrations when the API starts, and easy
mocking in unit tests.

- **Why Kysely:** its calls map one to one to SQL (`db.transaction().execute(...)`, `.forUpdate()`,
  `.orderBy(...)`), every value is a bind parameter, and there is no entity model that must mirror the
  schema. Rejected: TypeORM (its entities cannot describe the generated `available` column, the partial
  unique indexes or the composite foreign keys, and the transaction boundary is less visible), Prisma
  (no stored generated column, `FOR UPDATE` only through raw queries), Drizzle (before 1.0, keeps a
  second schema definition).
- **Why PostgreSQL:** the database itself protects stock consistency. A `CHECK` constraint stops
  over-reservation, and a test proves it
  ([`inventory-reservations.integration.spec.ts`](../../backend/test/integration/inventory-reservations.integration.spec.ts):
  "is stopped by the database CHECK if more is reserved than is available, and writes nothing").
- **Migrations:** the Kysely `Migrator` runs from `main.ts` before the API listens; a failed migration
  is rolled back and stops the start-up. A lock table keeps two `api` containers from migrating at the
  same time. Example:
  [`202612161300_audit_logs_user_status_changed.ts`](../../backend/src/database/migrations/202612161300_audit_logs_user_status_changed.ts)
  widens the audit action `CHECK`; both directions run in one transaction, and `down()` fails while a
  `USER_STATUS_CHANGED` entry exists, because audit entries are never deleted.
- **Known cost:** table types are written by hand; a wrong type is only caught when a query fails in an
  integration test (ADR-012).

**Example:** [#306 (S4-16)](https://github.com/seng321-7th-team/PantryChef/pull/306), the migration
above; [#323 (S4-18)](https://github.com/seng321-7th-team/PantryChef/pull/323),
`inventory-recipe-contract.integration.spec.ts` on a real PostgreSQL database.

## 3. Locks and transactions

Every business rule runs in one transaction with a fixed lock order. Two conflicting requests queue on
the same rows, or one of them gets a clear error, and stock stays consistent. The fixed order avoids
lock-order deadlocks between these paths; if PostgreSQL still reports a deadlock, the transaction is
rolled back and retried (ADR-004). The order side is ADR-004, the staff side ADR-014.

- **Create order (`POST /orders`):** first the ordered `menu_items` rows `FOR SHARE` (ascending id),
  then the `inventory` rows `FOR UPDATE` (ascending ingredient id). `available` is checked again for
  every ingredient; if one is short, everything is rolled back and the API returns
  `409 INSUFFICIENT_STOCK`. Evidence: the last 3 portions are sold to exactly 3 of 10 concurrent orders
  ([`orders-create.integration.spec.ts`](../../backend/test/integration/orders-create.integration.spec.ts)).
- **Staff update (`PUT /users/{userId}`, S4-16):** a request with `active: false` first locks every
  active manager in `id` order (`FOR UPDATE`), then the target row. When two managers deactivate each
  other at the same time, the second request waits for the first. After the wait (READ COMMITTED checks
  the rows again) its own caller is already inactive and its target is the only active manager left,
  so it gets `409 LAST_ACTIVE_MANAGER`.
  Evidence: [`users-concurrency.integration.spec.ts`](../../backend/test/integration/users-concurrency.integration.spec.ts).
- **Atomicity tests:** QA injects a failure at the last write with a database trigger (idempotency
  completion, the second audit entry) and checks that orders, stock and audit are exactly as before,
  and that the same request then succeeds
  ([#325](https://github.com/seng321-7th-team/PantryChef/pull/325),
  [`orders-create-rollback.integration.spec.ts`](../../backend/test/integration/orders-create-rollback.integration.spec.ts),
  [`staff-audit-rollback.integration.spec.ts`](../../backend/test/integration/staff-audit-rollback.integration.spec.ts)).

**Example:** [#306](https://github.com/seng321-7th-team/PantryChef/pull/306),
[`staff.service.ts`](../../backend/src/users/staff.service.ts) (the lock order is described in the
comment above `updateUser`); lock order in [`database-schema.md`](database-schema.md) §6.

## 4. Authentication and the per-request account check

The JWT only says who the caller is. Role and permissions are read from the database on every request
(ADR-013, ADR-014). A deactivated account, or a granted or removed permission, therefore applies from
the user's next request, before the token expires.

- **Flow:** `JwtAuthGuard` verifies the token, then `AccountAccessService.currentUser` uses only the
  token's `sub`. No account or an inactive one is `401 UNAUTHENTICATED`; otherwise the caller gets the
  role and permissions stored now, not those in the token. The token format did not change, so existing
  clients keep working.
- **Evidence:** [`account-check.integration.spec.ts`](../../backend/test/integration/account-check.integration.spec.ts):
  a token issued before the account was deactivated gets `401` on the next request, on every protected
  route; a permission granted after sign-in applies to the next request with the same token.
- **Passwords:** scrypt from `node:crypto`, no extra package, stored as `$scrypt$ln=15,r=8,p=3$…`,
  compared in constant time (ADR-013).
- **Trade-off:** one extra database read per request; in exchange no token deny list and no very short
  token lifetime is needed. In the S4-25 measurement
  ([#331](https://github.com/seng321-7th-team/PantryChef/pull/331), merged `76b9f80`) every request went
  through this check, and NFR-01/NFR-02 passed with 20 virtual users: p95 98.8 ms for `GET /v1/orders`,
  92.8 ms for `GET /v1/inventory`, 124.2 ms for `POST /v1/orders`. The workload does not measure the
  cost of the check on its own.

**Example:** [#306 (S4-16)](https://github.com/seng321-7th-team/PantryChef/pull/306),
[`account-access.service.ts`](../../backend/src/auth/account-access.service.ts) and
[`jwt-auth.guard.ts`](../../backend/src/auth/jwt-auth.guard.ts). ADR-014 supersedes ADR-006
([#335](https://github.com/seng321-7th-team/PantryChef/pull/335)).

## 5. Idempotency

A `POST /orders` retried on weak Wi-Fi does not create a second order, and a retried `PREPARING`
request does not deduct stock twice (ADR-005; FR-17, together with FR-06, FR-07, FR-09 and NFR-05). The key and a hash of the request
body are claimed in the same transaction as the business effect.

- **Storage:** `idempotency_records`, primary key `(user_id, operation_scope, idempotency_key)`; the
  response status, body and headers are saved on success.
- **Same key, same body:** the saved response with `Idempotent-Replayed: true`. **Same key, different
  body:** `422 IDEMPOTENCY_KEY_REUSED`.
- **Same key at the same time:** the second request waits on the key row; if the first commits, it gets
  the saved response, if the first rolls back, it is processed normally. A rollback also removes the
  claim, so a failed request never locks a key for good.
- **Cleanup:** records older than 24 hours are deleted every hour with the database clock, in
  `IdempotencyCleanupModule` since S4-17. Test: a record created 24 hours and 1 second ago is deleted,
  one created 23 hours 59 minutes ago is kept
  ([`orders-idempotency-cleanup.integration.spec.ts`](../../backend/test/integration/orders-idempotency-cleanup.integration.spec.ts)).
- **Client side:** the web client also creates keys without a secure context
  ([#332](https://github.com/seng321-7th-team/PantryChef/pull/332), S4-39).

**Example:** [#311 (S4-17)](https://github.com/seng321-7th-team/PantryChef/pull/311),
[`orders-lifecycle-regression.integration.spec.ts`](../../backend/test/integration/orders-lifecycle-regression.integration.spec.ts):
the last stock comes back with a pending cancellation, and the refused key then creates a new order
with the same body.

## 6. 415 and the negative authorization matrix

Before DTO validation (422), a request passes authentication (401), authorization (403) and the media
type check (415). The order comes from NestJS: guards, then interceptors, then
pipes (S4-18, #288).

- **415:** a `POST`, `PUT` or `PATCH` whose `Content-Type` is not `application/json` (any letter case,
  with or without `charset`) gets `415 UNSUPPORTED_MEDIA_TYPE`, so a body in another format, such as a
  form that Express would read, is never validated or used. A body without `Content-Type` goes on to
  validation and stays `422`; this is a known follow-up.
- **Matrix:** [`negative-authorization.spec.ts`](../../backend/test/negative-authorization.spec.ts)
  derives its cases from `api/openapi.yaml`: no token, a malformed token, forbidden roles and the reach
  of allowed roles for every operation. Operations marked `x-pantrychef-status: planned` are handled
  separately.
- **Limit:** this test uses a fake Kysely and trusted test claims; the real account enforcement is
  proved by PostgreSQL tests such as `account-check.integration.spec.ts` and
  `users-http.integration.spec.ts`.
- **Shared length validator:** `MaxCodePoints` and `MinCodePoints` live in one place,
  [`character-length.ts`](../../backend/src/common/validation/character-length.ts).

**Example:** [#323 (S4-18)](https://github.com/seng321-7th-team/PantryChef/pull/323),
[`json-content-type.interceptor.ts`](../../backend/src/common/http/json-content-type.interceptor.ts).

## 7. Deployment

One `docker compose up` starts three containers: `web` (the React build and a reverse proxy for `/v1`),
`api` (NestJS) and `db` (PostgreSQL with a named volume). The decision is ADR-011; the goal is a demo
that starts on a clean machine.

- **Pinned versions:** images by exact tag, npm dependencies through lock files; Node.js 26.14.0 and
  `postgres:18.7`. The `Docker Compose check` job compares the Node.js version of the Dockerfiles with
  `.nvmrc`.
- **Ports:** only `web` (port 80) is open to other devices; `api` and `db` are bound to 127.0.0.1. The
  Compose setup serves HTTP.
- **Migrations:** run when `api` starts, before it listens.
- **CI:** unit, PostgreSQL integration and E2E on the real stack, each with its own report
  ([#315](https://github.com/seng321-7th-team/PantryChef/pull/315),
  [#330](https://github.com/seng321-7th-team/PantryChef/pull/330)). CI runs on its own runner and
  pushes no images.
- **Diagram:** [`deployment-view.png`](deployment-view.png) (source
  [`deployment-view.drawio`](deployment-view.drawio)): setup, secrets, backup, images and container
  users ([#335](https://github.com/seng321-7th-team/PantryChef/pull/335)).

## 8. Technical debt and SonarQube

The backend has no open Sonar finding. The 35 findings left after S4-18 were all in the frontend: S4-40
([#336](https://github.com/seng321-7th-team/PantryChef/pull/336), merged `d59744c`) fixed 5, including
the only bug (S4822), and recorded 30 as accepted with a reason in
[`frontend-debt-register.md`](frontend-debt-register.md). The table below is historical, between the
baseline `40b2a50` and the S4-18 merge `734ef3d`. The release candidate figures come from the S4-33
report with its exact SHA and are pending.

| Measure | Baseline (`40b2a50`) | After S4-18 (`734ef3d`) |
|---|---|---|
| Bugs | 10 | 1 |
| Reliability rating | D | C |
| Vulnerabilities | 11 | 0 |
| Security rating | E | A |
| Code smells | 30 | 34 |
| Technical debt (min) | 195 | 200 |
| Open findings | 51 | 35 |
| Coverage (%) | 94.6 | 94.5 |
| Quality gate | — | OK |

**Debt decisions** ([`backend-debt-register.md`](backend-debt-register.md),
[#312](https://github.com/seng321-7th-team/PantryChef/pull/312),
[#320](https://github.com/seng321-7th-team/PantryChef/pull/320)):

- **S2871 (sorting):** `compareCodeUnits` sorts by code unit instead of `localeCompare`, so the order
  does not depend on the locale.
- **S8786:** base64 padding is trimmed without a regular expression (no `base64url`).
- **"Token" finding:** a false positive, marked as such.
- **Accepted exceptions with a reason:** `clock_timestamp`, the two queries of `/auth/me`, the debt
  candidates from S4-17 and the `LoginRequestDto` `@Length` difference (U+FE0E/U+FE0F). The `/auth/me`
  exception stays: the S4-25 k6 result
  ([#331](https://github.com/seng321-7th-team/PantryChef/pull/331)) met the targets.

## 9. Examples from our own pull requests

| Topic | Pull request and merge commit | File |
|---|---|---|
| Modular monolith | [#311](https://github.com/seng321-7th-team/PantryChef/pull/311), [`6ebef62`](https://github.com/seng321-7th-team/PantryChef/commit/6ebef62) | `backend/src/orders/idempotency/idempotency-cleanup.module.ts` |
| Kysely migration | [#306](https://github.com/seng321-7th-team/PantryChef/pull/306), [`53c8e21`](https://github.com/seng321-7th-team/PantryChef/commit/53c8e21) | `backend/src/database/migrations/202612161300_audit_logs_user_status_changed.ts` |
| Lock order | [#306](https://github.com/seng321-7th-team/PantryChef/pull/306), [`53c8e21`](https://github.com/seng321-7th-team/PantryChef/commit/53c8e21) | `backend/src/users/staff.service.ts` |
| Account check | [#306](https://github.com/seng321-7th-team/PantryChef/pull/306), [`53c8e21`](https://github.com/seng321-7th-team/PantryChef/commit/53c8e21) | `backend/src/auth/account-access.service.ts`, `backend/src/auth/jwt-auth.guard.ts` |
| Idempotency | [#311](https://github.com/seng321-7th-team/PantryChef/pull/311), [`6ebef62`](https://github.com/seng321-7th-team/PantryChef/commit/6ebef62) | `backend/test/integration/orders-lifecycle-regression.integration.spec.ts` |
| 415 | [#323](https://github.com/seng321-7th-team/PantryChef/pull/323), [`734ef3d`](https://github.com/seng321-7th-team/PantryChef/commit/734ef3d) | `backend/src/common/http/json-content-type.interceptor.ts` |
| Negative authorization | [#323](https://github.com/seng321-7th-team/PantryChef/pull/323), [`734ef3d`](https://github.com/seng321-7th-team/PantryChef/commit/734ef3d) | `backend/test/negative-authorization.spec.ts` |
| Technical debt | [#312](https://github.com/seng321-7th-team/PantryChef/pull/312), [`41e4205`](https://github.com/seng321-7th-team/PantryChef/commit/41e4205) | `backend/src/common/sort/compare-code-units.ts` |
| Architecture documents | [#335](https://github.com/seng321-7th-team/PantryChef/pull/335), [`a202843`](https://github.com/seng321-7th-team/PantryChef/commit/a202843) | `docs/architecture/architecture-decisions.md` (ADR-014) |

The deployment topic rests on the DevOps pull requests (#315, #330) and the deployment view of #335.

## 10. Question and answer bank

### Modular monolith

**Why not microservices?** An order must reserve every ingredient or none; across services that needs
distributed transactions or compensation. The team is small and the project is one semester (ADR-002).

**Where are the module boundaries?** Modules call each other only through their services and never
write another module's tables; they share one database and one transaction context (ADR-002).

**Why is `IdempotencyCleanupModule` a separate module?** The background job was taken out of
`OrdersModule`, which is HTTP and business flow; the service did not change, only its wiring (#311).

### Kysely and PostgreSQL

**Why not TypeORM or Prisma?** TypeORM cannot describe the generated `available` column, the partial
unique indexes or the composite foreign keys; Prisma cannot express a stored generated column and has
`FOR UPDATE` only through raw queries (ADR-012).

**How are the table types kept right?** They are written by hand with each migration; a wrong type is
caught in an integration test. ADR-012 accepts this cost.

**What if two `api` containers migrate at the same time?** The migrator's lock table prevents it
(ADR-012).

### Locks and transactions

**How do you avoid deadlocks?** Every path locks in the same order: for orders `menu_items`
(`FOR SHARE`) then `inventory` (`FOR UPDATE`), both by ascending id; for staff updates the active
managers by `id`, then the target (ADR-004, ADR-014). This avoids lock-order deadlocks between these
paths; if PostgreSQL still reports one, the transaction is rolled back and retried.

**Two waiters order the last portion at the same time?** One gets the lock, `available` is checked
again, the other gets `409 INSUFFICIENT_STOCK`. Test: exactly 3 of 10 concurrent orders succeed.

**Two managers deactivate each other?** The second request waits for the first. After the wait its own
caller is already inactive and its target is the only active manager left, so it gets
`409 LAST_ACTIVE_MANAGER`.

**What if a write fails halfway?** Each operation is one transaction and is rolled back. QA proves it
by injecting a failure at the last write with a trigger and checking that everything is as before
(#325).

### Authentication

**How is a token revoked?** Role and permissions are read on every request; an inactive account gets
`401` on its next request, and a granted permission applies to the next request with the same token
(ADR-014).

**Does that not add a query to every request?** Yes, one read. In exchange there is no separate deny
list. In the S4-25 k6 run (#331) every request included the check and all p95 values stayed under
125 ms, far below the targets; the run does not isolate the cost of the check itself.

**How are passwords stored?** scrypt from `node:crypto` (`ln=15, r=8, p=3`), constant-time comparison,
no extra package (ADR-013).

### Idempotency

**Same key with a different body?** `422 IDEMPOTENCY_KEY_REUSED`. With the same body, the saved
response with `Idempotent-Replayed: true` (ADR-005).

**Two identical requests at the same time?** The second waits on the key row; it gets the saved
response if the first commits, and is processed normally if the first rolls back.

**How long are keys kept?** At least 24 hours; cleaned every hour with the database clock.

### 415 and negative authorization

**Why is 415 an interceptor?** 401 and 403 are guards, and 415 must come before body validation; the
NestJS order guard, interceptor, pipe gives exactly that.

**A body without `Content-Type`?** It stays `422` for now; a known follow-up.

**Why does the negative authorization test use a fake database?** The matrix is fast and derived from
the contract; PostgreSQL integration tests prove the real account enforcement.

**Why are the reservation reads not implemented?** `GET /reservations` and
`GET /reservations/{reservationId}` are outside the Final scope and marked
`x-pantrychef-status: planned` in contract 0.5.1 (metadata only, #335; decision in #310).

### Deployment

**How does the system start?** `docker compose up`: `web`, `api`, `db`, with images pinned by exact
tag (ADR-011).

**Is the data kept?** `db` uses a named volume; backup and restore are in the deployment view (#335).

### Technical debt

**Why were some findings not fixed?** Security and reliability first, the rest by risk; what is left is
an accepted exception with a reason in `backend-debt-register.md`.

**Why did code smells go from 30 to 34?** They did, up to the S4-18 merge; at the same time
vulnerabilities went from 11 to 0 and bugs from 10 to 1. S4-40 then fixed 5 frontend findings and
recorded 30 as accepted. The release candidate figures come from the S4-33 report (pending).

**What is the quality gate result?** OK in the last measurement (Sonar way, new code); the release
candidate result is in the S4-33 report (pending).

## 11. Open items before the defense

- The S4-33 Sonar report of the release candidate: update section 8 with its exact SHA (pending).
- `Content-Type`-less body (`422`): keep it as a known limit unless a follow-up issue exists.
- The jury date and slot length: shorten the sections to fit.

## Change history

| Version | Date | Author | Change |
|---|---|---|---|
| 1.0 | 2026-12-22 | Ayşe Dural | First version for S4-21 (#294). |
| 1.1 | 2026-12-22 | Ayşe Dural | Review of #341: requirement references of section 5, the mutual deactivation case and the deadlock statement, the 415 wording, the S4-25 (#331) and S4-40 (#336) results; release candidate figures marked pending. |
