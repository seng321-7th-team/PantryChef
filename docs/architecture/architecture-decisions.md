# PantryChef – Architecture Decision Records

| Field | Value |
|---|---|
| Task | S2-16 Architecture Decision Records (ADR); updated in S3-19 (#148) and S4-19 (#291) |
| Owner | Ayşe Dural – Lead Software Architect and Technical Lead |
| Reviewer | Emre Boz (Sprint 2 final task table v2.0; S3-19 in the Sprint 3 task table) |
| Date | 2026-11-18; statuses checked against `develop` on 2026-12-10 (S3-19) and on 2026-12-20 (S4-19) |
| Status | Merged (PR #64, statuses updated in PR #87); S3-19 (#148) updated the statuses and added ADR-013 in PR #217 (`2bad79f`); S4-19 (#291) added ADR-014, which supersedes ADR-006. Each record below has its own status: Accepted, Proposed, Rejected or Superseded |
| Related artifacts | [`api/openapi.yaml`](../../api/openapi.yaml), C4 / UML / ER diagrams under [`docs/architecture/`](README.md), [`docs/system-vision.md`](../system-vision.md), [`docs/sprint1-meeting-notes.md`](../sprint1-meeting-notes.md), [`docs/architecture/infrastructure-requirements.md`](infrastructure-requirements.md) (S2-23), `docs/non-functional-requirements.md` (S2-03, PR #51) |

This document records the architecture decisions behind PantryChef: what was decided, why, which
alternatives were considered and what each decision costs. Each record keeps the context and the
trade-offs so that later changes can be judged against the original reasons.

## How to read this document

| Status | Meaning |
|---|---|
| **Accepted** | Approved by the team or already part of a merged, reviewed artifact. |
| **Proposed** | Recommended by the technical lead; waits for team review or for the linked pull request to be merged. |
| **Rejected** | Considered and not adopted. The record stays so the reasoning is not repeated. |
| **Superseded** | Replaced by a newer record. The old record stays for traceability. |

A record is never edited to say something different after it is accepted. A change of mind is a new
record that supersedes the old one.

The records were written in Sprint 2, before any code existed. Sprint 3 implements them; the status
of each record names the pull requests that implement it and what it still waits for.

## Index

| ID | Decision | Status | Main sources |
|---|---|---|---|
| [ADR-001](#adr-001-technology-stack) | React, NestJS (TypeScript) and PostgreSQL | Accepted (versions in ADR-012) | Team technology choice |
| [ADR-002](#adr-002-modular-monolith) | One NestJS backend organised as a modular monolith | Accepted (`OrderCreationModule` and `ReservationsService` merged in #209; `IdempotencyModule` merged in #210, `1e96b9c`; `IdempotencyCleanupModule` merged in #311, `6ebef62`) | C4 Container and Component, NFR-11 |
| [ADR-003](#adr-003-api-first-rest-contract) | API-first REST contract in OpenAPI 3.1, validated in CI | Accepted | PR #25, PR #6 |
| [ADR-004](#adr-004-stock-reservation-and-exactly-once-consumption) | Stock reservation and exactly-once consumption in one database transaction | Accepted (order creation merged in #209; status transitions merged in #210, `1e96b9c`; D-02 to D-06 and D-11 approved in #148) | D-02 to D-06, D-11, NFR-03, NFR-04 |
| [ADR-005](#adr-005-persistent-idempotency-keys) | Persistent, user-scoped idempotency keys | Accepted (cleanup merged in #213; key claim and replay merged in #209) | FR-15, FR-16, NFR-05 |
| [ADR-006](#adr-006-roles-permissions-and-late-cancellation) | Three roles plus one permission; server-side checks; audited late cancellation | Superseded by ADR-014 (2026-12-20); was Accepted (D-12; WAITER-only order creation merged in PR #62) | D-12, NFR-06, NFR-08 |
| [ADR-007](#adr-007-immutable-recipe-versions-and-order-snapshots) | Immutable recipe versions and order snapshots | Accepted (order snapshots merged in #209; D-07 approved in #148) | D-07 |
| [ADR-008](#adr-008-no-hard-deletes-for-referenced-data) | No hard deletes for referenced data | Accepted (merged in PR #62) | Backlog US-02 AC 8, PR #62 |
| [ADR-009](#adr-009-initial-stock-entered-at-ingredient-creation) | Initial stock entered at ingredient creation | Rejected – opening stock is a separate `INITIAL_STOCK` adjustment | SRS FR-02, US-02, CR-01 (PR #68) |
| [ADR-010](#adr-010-kitchen-board-refresh-by-polling) | Kitchen board refreshes by polling, not WebSockets | Accepted (team decision recorded in S2-23) | `infrastructure-requirements.md` |
| [ADR-011](#adr-011-container-based-deployment-and-version-pinning) | Docker Compose deployment; runtime and database versions pinned in Sprint 3 | Accepted (exact image tag `postgres:18.7`, PR #220, `4a9dd25`) | S2-23, S2-27 |
| [ADR-012](#adr-012-backend-versions-and-data-access) | Node.js 26, PostgreSQL 18, Kysely with its Migrator for data access and migrations | Accepted (PR #149) | S3-39 (#141), ADR-001, ADR-004, ADR-011 |
| [ADR-013](#adr-013-authentication-and-authorization-implementation) | Sign-in with scrypt password hashes, HS256 access tokens and global guards; the account is read on every request | Accepted (PR #173, PR #186; per-request account check merged in #306, `53c8e21`) | S3-40 (#144), S4-16 (#283), ADR-014, NFR-17 |
| [ADR-014](#adr-014-roles-and-permissions-read-on-every-request) | Roles, the one permission and audited late cancellation as in ADR-006; role, permissions and active status read from the database on every request | Accepted (S4-15 decision, #280; merged in #306, `53c8e21`) | D-12, NFR-06, NFR-08, contract 0.5.0 |

---

## ADR-001: Technology stack

**Status:** Accepted – team technology choice, reported by the technical lead. Exact versions are pinned
in ADR-012. The original decision was not written in a meeting record, and no such record is available;
this was confirmed in #267 (S4-02) on 20 December 2026. The decision stays as recorded here, without
reconstructed details.

### Context
Six students build a web MVP with three role-based screens (waiter, chef, restaurant manager). Orders,
recipe versions, reservations and stock must stay consistent under concurrent requests. The OpenAPI
contract does not prescribe a technology, and the infrastructure requirements (S2-23) leave the
frontend framework and backend language to this ADR.

### Decision
- **Frontend:** React with TypeScript. Role-based screens built from shared components. Business rules
  are not trusted to the client; the frontend only calls the API.
- **Backend:** NestJS with TypeScript. Controllers handle HTTP and DTO validation, services hold the
  business rules, and a data access layer runs parameterised SQL inside explicit transactions.
- **Database:** PostgreSQL. Relational model with foreign keys, `UNIQUE` and `CHECK` constraints, and
  ACID transactions with row-level locking.
- Frontend and backend communicate only through the `/v1` JSON API described in `api/openapi.yaml`.

### Alternatives considered
- **Vue or Angular instead of React:** both could build the same screens. React was chosen as the team
  preference; nothing in the requirements favours another framework.
- **Express instead of NestJS:** lighter, but leaves module boundaries, dependency injection and
  validation conventions to each developer. NestJS gives a shared structure that matches ADR-002, at
  the cost of a steeper learning curve.
- **A document database (for example MongoDB):** flexible schema, but the core rules (reservations,
  stock invariants, recipe versions) are relational and need multi-row transactions and constraints.

### Consequences
- One language (TypeScript) on both sides lowers context switching. It does not by itself guarantee
  contract compatibility, so DTO validation and contract checks are still required.
- PostgreSQL constraints back up the service rules (ER diagram, page 3), but cross-table rules such as
  `reserved = SUM(ACTIVE reservations)` still have to be maintained by the service.
- ORM choice, package versions and lock files are not decided here; they are fixed with the Sprint 3
  project skeleton (ADR-011).

---

## ADR-002: Modular monolith

**Status:** Accepted (S3-19, #148, change log 0.10). The S3-39 backend skeleton (PR #149, `d6ea09e`) and the module pull requests on
`develop` follow it. `OrderCreationModule` and `ReservationsService` are merged in #209 (`fd84aac`), `IdempotencyModule` in #210 (`1e96b9c`),
the staff operations of `UsersModule` in #306 (`53c8e21`) and `IdempotencyCleanupModule` in #311 (`6ebef62`). The module table
below matches the code on `develop` (2026-12-20).

### Context
Accepting an order must reserve every required ingredient or nothing at all, and starting preparation
must deduct stock exactly once. Splitting these steps across services would need distributed
transactions or compensation logic. The team is small and has one semester. NFR-11 asks for separated
order, inventory, recipe, authorization and audit responsibilities.

### Decision
One NestJS backend, deployed as one process, split into modules with explicit service interfaces:

| Module | Responsibility |
|---|---|
| Auth / Users | Sign-in, JWT, role and permission checks against the account as stored now (ADR-014); staff administration for managers: list accounts, change the active status and `ORDER_LATE_CANCEL` (no account creation, see below) |
| Catalog / Recipes | Menu items, ingredients, versioned recipes |
| Orders | Orders, status transitions, idempotency, transaction orchestration |
| Inventory / Reservations | Stock levels, reservations, stock movements, low-stock alerts |
| Audit | Actor, timestamp and reason records for sensitive operations |

Modules call each other only through their services and never write another module's tables directly.
All modules share one PostgreSQL database and one transaction context, so an order and its stock
effects commit or roll back together. This is the structure shown in the C4 Component diagram.

On `develop` (2026-12-20) the NestJS modules are `AuthModule` (with `AccountAccessService`), `UsersModule`
(with `UsersService` and `StaffService`), `CatalogModule`, `InventoryModule` (with `ReservationsService`),
`IdempotencyModule`, `OrdersModule` (with `OrderStatusService`) with `OrderLookupModule` and `OrderCreationModule`,
`IdempotencyCleanupModule` and `AuditModule`, plus `DatabaseModule` and `HealthModule`.
`IdempotencyCleanupModule` holds `IdempotencyCleanupService`, the hourly removal of expired `Idempotency-Key`
records (ADR-005). Only `AppModule` imports it, so the API process runs one scheduler and the test modules
built from `OrdersModule` or `OrderCreationModule` run none; `IdempotencyModule` stays a provider-free service
that works only in the caller's transaction (S4-17, #311; [decision record](idempotency-cleanup-module.md)).
In the Sprint 3 MVP the staff scope was sign-in only: accounts, roles and `ORDER_LATE_CANCEL` came from seed
data and `UsersModule` only read them (S3-01, #124 option A). In the Final release `StaffService` lets a
manager list staff accounts and change their active status and `ORDER_LATE_CANCEL` (S4-16, #306); accounts are
still created by seed data, because `POST /users` is planned and not implemented (S4-01, #265).
`OrderCreationModule` and `ReservationsService` came with #209 (`fd84aac`). `IdempotencyModule` came with #210 (`1e96b9c`); before that `IdempotencyService` was a provider of `OrderCreationModule`.
`IdempotencyCleanupService` was a provider of `OrdersModule` until #311 (`6ebef62`).

### Alternatives considered
- **Microservices:** independent deployment and scaling, but stock consistency across services would
  need sagas or two-phase commit, messaging, retries and distributed tracing. None of these needs is
  proven for a single-restaurant MVP.
- **Unstructured monolith:** fastest to start, but module boundaries erode and NFR-11 becomes hard to
  show in review.

### Consequences
- One deployable unit and one database keep the transaction rules in ADR-004 simple.
- Modules cannot be scaled or deployed independently. If measurements later show that need, this ADR is
  revisited with a new record.
- Module boundaries are protected by code review, not by the runtime.

---

## ADR-003: API-first REST contract

**Status:** Accepted – the contract was merged in PR #25 and is validated by the `OpenAPI lint` CI job
(PR #6).

### Context
Frontend, backend, tests and documentation are written by different people in parallel. They need one
shared description of operations, payloads, errors and permissions.

### Decision
- `api/openapi.yaml` (OpenAPI 3.1) is the single source of truth for the HTTP interface. Behaviour
  changes are made in the contract first and reviewed in a pull request.
- REST with JSON under `/v1`, over HTTPS on any public host; local and demo runs may use plain HTTP
  (S2-23, IR-10); plural kebab-case resources; one status endpoint,
  `PATCH /orders/{orderId}/status`.
- JWT bearer authentication; only `GET /health` and `POST /auth/login` are public.
- Errors use RFC 9457 Problem Details (`application/problem+json`) with a machine-readable `code`.
- Every pull request to `main` or `develop` runs Redocly lint on the contract (required status check).

### Alternatives considered
- **Code-first (generate the contract from the backend):** keeps code and contract in sync
  automatically, but the contract would only exist after the backend is written, which is too late for
  Sprint 2 design and test planning.
- **GraphQL:** flexible queries, but harder to express the explicit state transitions, idempotency and
  status codes that the order workflow relies on.

### Consequences
- Tests (S2-20, S2-21) and UI work (S2-28 to S2-32) can start before the backend exists.
- The implementation must be checked against the contract; a later sprint should add contract tests.

---

## ADR-004: Stock reservation and exactly-once consumption

**Status:** Accepted. The business rules come from decisions D-02 to D-06 and D-11, which Bilgesu approved in #148. The locking strategy is a technical
recommendation. On `develop` the retry helper of item 6 exists (PR #185); order creation is merged in #209
(`fd84aac`, S3-16) and the status transitions in #210 (`1e96b9c`, S3-17, S3-18). The record is Accepted: #210 is merged and
decisions D-02 to D-06 and D-11 are approved by Bilgesu in #148 ([comment](https://github.com/seng321-7th-team/PantryChef/issues/148#issuecomment-7556377889), 2026-12-09).

### Context
`available = onHand - reserved`. Two waiters can order the last portion at the same time. A chef can
press "start preparation" twice. Partial updates would leave stock wrong (NFR-03, NFR-04).

### Decision
1. **Create order (`POST /orders`):** one transaction locks the affected `inventory` rows with
   `SELECT … FOR UPDATE` in a stable order (ascending ingredient id), re-checks `available` for every
   ingredient, then saves the `PENDING` order, one `ACTIVE` reservation per order item and ingredient
   and the higher `reserved`. If any ingredient is short, everything rolls back and the API returns
   `409 INSUFFICIENT_STOCK`. Lock order (S3-16): the ordered `menu_items` rows `FOR SHARE` (ascending
   id), then the `inventory` rows `FOR UPDATE` (ascending ingredient id); `ingredients` rows are read
   without a lock (`database-schema.md` §7).
2. **Start preparation (`PENDING → PREPARING`):** one transaction locks the order row and then the
   stock rows in the same stable order, checks the current status, changes `ACTIVE` reservations to
   `CONSUMED` and lowers `onHand` and `reserved` by the same amount. A repeat with the same
   `Idempotency-Key` and body returns the saved response with `Idempotent-Replayed: true` (ADR-005);
   any other repeat finds the order no longer `PENDING` and gets `409 INVALID_STATUS_TRANSITION`.
   Stock is not touched again in either case. Lock order (S3-17, decision K13): the `orders` row
   `FOR UPDATE`, then the `inventory` rows of its `ACTIVE` reservations `FOR UPDATE` (ascending
   ingredient id); a `PENDING` cancellation uses the same order. No path locks an `orders` row after an
   `inventory` row, so status changes, order creation and stock adjustments cannot deadlock one another
   (`database-schema.md` §7).
3. **Ready:** no stock movement.
4. **Pending cancellation:** `ACTIVE → RELEASED`, `reserved` goes down, `onHand` is unchanged.
   **Late cancellation** (`PREPARING` or `READY`) does not restore stock (ADR-006).
5. The invariant `onHand >= reserved >= 0` is enforced by `CHECK` constraints; a partial unique index
   on `stock_movements(reservation_id) WHERE type = 'CONSUME'` prevents a second consumption.
6. A deadlock or serialization failure retries the whole transaction a bounded number of times; no
   partial effect is ever committed. `runInTransaction` (`backend/src/database/transaction.ts`) makes
   at most three attempts; when the last one fails the same way, the API returns
   `503 SERVICE_UNAVAILABLE` with `Retry-After: 5` (contract 0.3.0, `ServiceUnavailable`; CR3-26).

### Alternatives considered
- **Optimistic locking (version column and retry):** fewer locks, but many retries when popular items
  run low. Pessimistic row locks are simpler to reason about at MVP scale.
- **`SERIALIZABLE` isolation for everything:** correct, but higher abort rates and harder error
  handling than locking only the rows involved.
- **Deducting stock at `READY`:** rejected by D-11; stock is consumed when preparation starts.

### Consequences
- Correctness depends on every stock-changing path (orders, adjustments) using the same lock order.
- Proposed NFR-02 (95% of order transactions within 3 s for 20 concurrent users) must be measured
  once the backend exists; lock contention is the main risk.
- Required tests: concurrent last-portion orders, double "start preparation", start/cancel race,
  rollback on shortage (S2-21).
- These rules can only be verified on a real PostgreSQL server; S2-27 (PR #37) plans an integration
  test job with a PostgreSQL service container for this.

---

## ADR-005: Persistent idempotency keys

**Status:** Accepted – implementation design for the contract's `Idempotency-Key` rules. The 24-hour
cleanup is merged in #213 (`3b604ff`); the key claim and replay are merged in #209 (`fd84aac`, S3-16).

### Context
Waiters on weak Wi-Fi retry requests. A retried `POST /orders` must not create a second order, and a
retried `PREPARING` request must not deduct stock twice (FR-15, FR-16, NFR-05). The contract requires
the header on `POST /orders`, makes it optional on `PATCH /orders/{orderId}/status` and keeps keys for
at least 24 hours.

### Decision
- Keys are stored in `idempotency_records` with primary key `(user_id, operation_scope,
  idempotency_key)`; the status operation scope includes the order id.
- The key and a hash of the request body are claimed in the same transaction as the business effect.
  The response status, body and headers are saved on success.
- Same key and same body: the saved response is returned with `Idempotent-Replayed: true`.
  Same key and different body: `422 IDEMPOTENCY_KEY_REUSED`.
- A second request with the same key while the first is still running waits on the key row. When
  the first commits, it receives the saved response with `Idempotent-Replayed: true`; when the first
  rolls back, it is processed normally. There is no separate "in progress" response (QA review on
  PR #82, D-04).
- A rollback also removes the claim, so a failed request never leaves a permanently locked key.
- Records older than 24 hours are removed by a scheduled task in the `api` container (S2-23, S2-27).
  S3-16 (decision K8) implements it as `IdempotencyCleanupService`, a `setInterval` timer in the API
  process that runs once at start-up and then every hour, measures age with the database clock
  (`database-schema.md` §4) and relies on the single API process of ADR-002.

### Alternatives considered
- **In-memory cache (for example Redis):** fast, but adds a component and loses keys on restart; it
  also cannot share the database transaction with the order.
- **Relying only on status checks:** enough to prevent a double deduction, but not to prevent a
  duplicate order from a retried `POST`.

### Consequences
- Every write that uses a key costs one extra row in the same transaction.
- The cleanup task planned in S2-27 (PR #37) exists since #213 (`IdempotencyCleanupService`). Since #311
  (S4-17, `6ebef62`) it is in its own `IdempotencyCleanupModule`, which only `AppModule` imports, so the API
  process runs it once and test modules run none; the options and the reasons are in the
  [idempotency cleanup module decision record](idempotency-cleanup-module.md).

---

## ADR-006: Roles, permissions and late cancellation

**Status:** Superseded by [ADR-014](#adr-014-roles-and-permissions-read-on-every-request) on 2026-12-20
(S4-19, #291). Since #306 (S4-16, `53c8e21`) the server reads role, permissions and active status from the
database on every request, so the sentence "The JWT carries role and permissions" below no longer describes
how authorization works. The record is kept unchanged for traceability. It was Accepted: the cancellation
policy is decision D-12 (approved by the team on 2026-11-04); restricting order creation to WAITER is part of
API v0.2.0, merged in PR #62.

### Context
The system has three staff actors. Some waiters may cancel orders after preparation has started; the
team did not want a fourth role for that. Exceptional actions must be traceable (NFR-06, NFR-08).

### Decision
- Roles: `WAITER`, `CHEF`, `MANAGER`. One extra permission: `ORDER_LATE_CANCEL`.
- Order creation: WAITER (PR #62). Start preparation and mark ready: CHEF.
- Pending cancellation: WAITER or MANAGER. Late cancellation (`PREPARING` or `READY`): MANAGER, or
  WAITER with `ORDER_LATE_CANCEL`; a reason of 3–500 characters is required.
- Late cancellation never restores consumed stock and never releases reservations again. Corrections
  are separate manager adjustments (`LATE_CANCELLATION_CORRECTION`).
- Every check runs on the server. The JWT carries role and permissions; the UI may hide actions, but
  hiding is never the protection.
- Late cancellations, stock adjustments, recipe changes and permission changes write immutable audit
  entries; API v0.2.0 (PR #62) adds ingredient deactivation and reactivation to this list.
- Sprint 3 MVP scope (S3-01, #124 option A): sign-in only. Accounts, roles and `ORDER_LATE_CANCEL`
  come from seed data (S3-11); there is no staff management, so `USER_PERMISSIONS_CHANGED` has no
  writer in the MVP (consistency review CR3-09).
- How S3-40 (#144) implements sign-in, password hashing, access tokens and the guards is recorded in
  [ADR-013](#adr-013-authentication-and-authorization-implementation).

### Alternatives considered
- **A separate "Senior Waiter" role:** clearer in the UI, but more role combinations to test and
  maintain for one extra right.
- **Automatic stock restore on late cancellation:** rejected by D-12 because the food was already
  prepared or partly used.

### Consequences
- Authorization tests must cover each role and the permission flag (positive and negative cases).
- Changing who may create orders (PR #62) also requires the SRS, use case diagram and tests to agree.

---

## ADR-007: Immutable recipe versions and order snapshots

**Status:** Accepted. Based on decision D-07, approved by Bilgesu in #148 ([comment](https://github.com/seng321-7th-team/PantryChef/issues/148#issuecomment-7556377889), 2026-12-09). Recipe versions are
implemented on `develop` (S3-37B, PR #161); the order snapshots are merged in #209 (`fd84aac`, S3-16).

### Context
Managers change recipes while orders are open. An order must keep the quantities it was accepted with,
and history must stay readable after a menu item or ingredient is renamed.

### Decision
- Every recipe change inserts a new version; old versions are never updated. A partial unique index
  allows at most one current version per menu item.
- Each order item stores `recipeVersion`, the menu item name and the unit price at ordering time.
- Each reservation stores the ingredient name, unit and quantity at reservation time.
- New recipe versions may only reference active ingredients (`422 INGREDIENT_INACTIVE`).

### Alternatives considered
- **Updating recipes in place:** simpler, but existing reservations would no longer match their recipe
  and reports would change retroactively.

### Consequences
- Recipe tables grow with every change; this is acceptable at restaurant scale.
- Reads of "the current recipe" must always filter on the current version.

---

## ADR-008: No hard deletes for referenced data

**Status:** Accepted – part of API v0.2.0, merged in PR #62.

### Context
Orders, reservations, stock movements and audit entries refer to users, menu items and ingredients.
Deleting a referenced row would either fail on a foreign key or break history. Backlog US-02 asks for
ingredients to be deactivated, and AC 8 (AC 6 before the backlog refinement; CR3-16) says deactivation
must not invalidate historical orders.

### Decision
- Users are deactivated (`active: false`), menu items are archived, ingredients are deactivated with
  `DELETE /ingredients/{ingredientId}` used as a soft delete (MANAGER only).
- Foreign keys use `ON DELETE RESTRICT`.
- An inactive ingredient keeps its stock record and history. It cannot be used in new recipe versions;
  menu items whose current recipe uses it cannot be ordered. `PENDING` orders created before the
  deactivation finish normally.

### Alternatives considered
- **Hard delete only when unused (the Sprint 1 contract):** keeps the table small, but most
  ingredients are used somewhere, so the operation would almost always fail and US-02 could not be met.
- **Cascade delete:** would silently remove order and stock history; rejected.

### Consequences
- Queries for new orders and new recipes must filter on `active`.
- Reactivation is possible with `PUT /ingredients/{ingredientId}` and is audited.

---

## ADR-009: Initial stock entered at ingredient creation

**Status:** Rejected – consistency review CR-01 (PR #68). The proposal is kept for traceability.

### Context
The Sprint 1 backlog (US-02 AC 1) let the manager enter a quantity when creating an ingredient, while
the Sprint 1 contract required a separate `POST /inventory/adjustments` call. Every stock change must
stay traceable (US-04, NFR-08).

### Proposed decision (rejected)
`POST /ingredients` would accept an optional `initialQuantity` and write the ingredient, its stock row
and an `ADJUSTMENT` / `INITIAL_STOCK` movement in one transaction.

### Why it was rejected
The Sprint 2 requirements resolved the same gap the other way: SRS FR-02 (PR #54), the refined backlog
US-02 AC 1 (PR #55) and Figma frame 04d all start a new ingredient at zero stock and record the opening
stock through a separate adjustment. Following the requirements baseline keeps one rule for every stock
change.

### Outcome
- `POST /ingredients` creates the ingredient and its stock row with `onHand = 0` (PR #62).
- The opening stock is entered with `POST /inventory/adjustments` and reason `INITIAL_STOCK`, which
  writes the `ADJUSTMENT` movement and the `STOCK_ADJUSTED` audit entry like any other adjustment.
- The manager screen needs two steps (create, then adjust); Figma 04d already shows this.

---

## ADR-010: Kitchen board refresh by polling

**Status:** Accepted – recorded as a team decision in `docs/architecture/infrastructure-requirements.md`
(S2-23).

### Context
The chef's screen has to show new `PENDING` orders. The MVP has a handful of concurrent users.

### Decision
The kitchen board polls `GET /v1/orders` every 15 to 30 seconds for the `PENDING` and `PREPARING`
orders (FR-08). The `status` filter can be repeated, for example
`GET /v1/orders?status=PENDING&status=PREPARING&sort=createdAt` (contract 0.3.0, CR3-06; the Sprint 2
text named `PENDING` only). No WebSocket or server-sent events in the MVP.

### Alternatives considered
- **WebSockets or server-sent events:** instant updates, but extra connection handling in the backend
  and in the reverse proxy, and more to test.

### Consequences
- A new order can take up to the polling interval to appear in the kitchen; acceptable for the MVP.
- The Sprint 3 kitchen board (`frontend/src/features/kitchen/kitchenModel.ts`) polls every 20 seconds
  with one query per column: `PENDING` and `PREPARING` oldest first, `READY` newest first.
- If the delay becomes a problem, server-sent events can be added later without changing the REST
  contract.

---

## ADR-011: Container-based deployment and version pinning

**Status:** Accepted – S2-23 and S2-27 (Emre Boz). The containers run on `develop`
(`docker-compose.yml`, S3-29: PR #122, PR #171 and PR #220, `4a9dd25`) with the versions of ADR-012. The
`db` service and the CI database use the exact image tag `postgres:18.7`, as the decision below asks.

### Context
The final demo must start on a clean machine (IR-01). The infrastructure requirements leave the
PostgreSQL version and container image open and point to this ADR.

### Decision
- The system runs as containers started with `docker compose up`: a `web` container (built React files
  plus a reverse proxy for `/v1`), an `api` container (NestJS) and a `db` container (PostgreSQL with a
  named volume).
- Versions are pinned once, in the Sprint 3 project skeleton, with these rules: a Node.js release that
  is in Active LTS at that time, and a PostgreSQL major version that is still supported by the
  PostgreSQL project. Images are referenced by exact tag; npm dependencies are locked with a lock file.
- Until then, documents refer to "Node.js LTS" and "PostgreSQL" without a version number.

### Alternatives considered
- **Picking versions now:** gives certainty earlier, but the backend skeleton does not exist yet and
  the choice could not be tested.
- **A managed cloud database:** less setup, but adds cost and network dependency for the demo.

### Consequences
- S2-27 (PR #37) has a versions table that is filled with the Sprint 3 skeleton; this ADR is then
  followed by a new record that names the versions.

---

## ADR-012: Backend versions and data access

**Status:** Accepted – implemented by the Sprint 3 backend skeleton (S3-39, Issue #141, PR #149,
`d6ea09e`); the CI and container versions follow it (S3-26, S3-29). Follows ADR-011 and closes the ORM
question left open by ADR-001.

### Context
ADR-011 pins the Node.js and PostgreSQL versions in the Sprint 3 skeleton: a Node.js release in
Active LTS and a PostgreSQL major version still supported by the PostgreSQL project. ADR-001 leaves
the ORM and migration tool to the same skeleton. The tool has to:

- run explicit transactions with `SELECT … FOR UPDATE` row locks in a chosen order (ADR-004);
- apply the DDL of `database-schema.md` §5 unchanged: a stored generated column, partial unique
  indexes, multi-column `CHECK` constraints and composite foreign keys;
- run migrations when the `api` container starts (`docs/devops/sprint3-readiness.md` §4);
- be easy to mock in unit tests and quick for the team to learn.

### Decision
| Item | Choice | Reason |
|---|---|---|
| Node.js | 26 (Lithium); `engines.node` is `^26.0.0` | Active LTS since October 2026. Node.js 24 is in Maintenance LTS, so it no longer meets the ADR-011 rule. The exact version goes in the root `.nvmrc` (S3-29). |
| PostgreSQL | 18 | Supported until November 2030. PostgreSQL 19 was released on 2026-11-19 and has no minor release yet; 14 reached end of life on 2026-11-12. The DDL needs 13 or later. |
| TypeScript | 6.0 | The NestJS 12 CLI and `ts-jest` do not support TypeScript 7 yet; the frontend also uses 6.0. |
| Framework and tests | NestJS 12, Jest 30 with `ts-jest` | NestJS default test runner, as planned in sprint3-readiness §3. |
| Data access | Kysely (typed SQL query builder) over the `pg` driver | Its calls map one-to-one to SQL: `db.transaction().execute(...)`, `.forUpdate()`, `.orderBy(...)`. Every value is sent as a bind parameter. No entity model that must mirror the schema. |
| Migrations | Kysely `Migrator` (`backend/src/database/migrator.ts`), run from `main.ts` before the API listens | Programmatic, so the runtime image needs no extra CLI. Migrations are TypeScript files in `backend/src/database/migrations/` that can hold the §5 DDL as raw SQL; they are loaded from the compiled `dist/database/migrations/`, and every build empties `dist/` so a deleted migration cannot run from an old build. A failed migration is rolled back and stops the start-up. |

Kysely table types are written by hand in `src/database/database.types.ts`, next to the migration
that changes the table. Business code reaches the database only through `DatabaseService`, which
unit tests replace with a fake.

### Alternatives considered
- **TypeORM 1.x (`@nestjs/typeorm`):** the most common choice in NestJS guides, so the learning
  cost is low, and pessimistic locks and migrations are supported. Its entities cannot describe the
  generated `available` column, the partial unique indexes or the composite foreign keys, so the
  schema would live in two places (raw SQL migrations and entities) that can drift apart. The
  Active Record and Repository styles also make the transaction boundary less visible than ADR-004
  needs.
- **Prisma 7:** good developer experience and type safety, but its schema language cannot express a
  stored generated column, so the §5 DDL would conflict with `schema.prisma`. `FOR UPDATE` is only
  available through raw queries, and `prisma migrate` needs the Prisma CLI in the runtime image. At
  the time of the decision the `latest` npm tag of the `prisma` CLI pointed to an 8.0 release
  candidate while the client was 7.10, a version-pinning risk.
- **Drizzle ORM 0.45 with drizzle-kit:** close to Kysely in style and supports `FOR UPDATE`, but it
  is still before 1.0 and keeps a second TypeScript schema definition that drizzle-kit compares
  with the database; hand-written SQL migrations work against that model.

### Consequences
- The §5 DDL becomes the first migration in S3-15 (#143) without changes, and the database stays
  the only source of truth for constraints.
- Table types must be updated by hand together with each migration; a wrong type is not caught
  until a query fails in an integration test. `kysely-codegen` can generate them later if this
  becomes a burden.
- NestJS 12 and Kysely are ES modules; the backend compiles to CommonJS and loads them through
  Node's `require(esm)`, and Jest runs with `--experimental-vm-modules`, as in the NestJS 12 project
  template.
- The migrator adds two bookkeeping tables, `kysely_migration` and `kysely_migration_lock`. The lock
  table keeps two `api` containers from migrating at the same time.
- S3-26 and S3-29 (Emre Boz) filled in the versions: the root `.nvmrc` is `26.14.0`; the CI jobs
  that set up Node.js read it (`node-version-file: .nvmrc`), and both Dockerfiles use the same value
  (`ARG NODE_VERSION=26.14.0`, image `node:26.14.0-alpine3.24`), which the `Docker Compose check` job
  compares with `.nvmrc`. The `db` service and the CI database use `postgres:18.7` (PR #220, `4a9dd25`). The versions table
  in `docs/devops/sprint3-readiness.md` §5 lists the same values.

---

## ADR-013: Authentication and authorization implementation

**Status:** Accepted – implemented in S3-40 (#144) by PR #173 (`f70c640`); PR #186 (`e5d4627`)
completed the error mapping of the same task, and #306 (S4-16, `53c8e21`) added the per-request account
check. All three are merged and reviewed, so the record is part of a merged, reviewed artifact (S4-19, #291).
ADR-014 (which supersedes ADR-006) keeps the role and permission decision; this record describes how the
backend implements it.

### Context
ADR-006, now ADR-014, decides the three roles, the `ORDER_LATE_CANCEL` permission and that every check runs on the
server. The contract requires a JWT bearer token on every operation except `GET /health` and
`POST /auth/login` (ADR-003), and NFR-17 limits an access token to one hour. The Sprint 3 MVP has
sign-in only; accounts, roles and the permission come from seed data (S3-01, #124 option A).

### Decision
- **Passwords:** scrypt from `node:crypto`, no extra package (`backend/src/auth/password-hash.ts`).
  N = 2^15 (`ln=15`), r = 8, p = 3, a 16-byte random salt and a 64-byte key, stored in
  `users.password_hash` as `$scrypt$ln=15,r=8,p=3$<salt>$<hash>` (standard base64 without padding).
  Verification reads the parameters from the stored value, accepts only `ln` 10–20, `r` 1–32,
  `p` 1–16, a 16–64-byte salt and a 32–64-byte key, limits scrypt memory to 64 MiB, compares in
  constant time and returns `false` instead of an error for a malformed value. The file has no NestJS
  dependency, so the seed script uses it too.
- **Sign-in (`POST /auth/login`, public):** a wrong password, an unknown username and an inactive
  account all return the same `401 INVALID_CREDENTIALS`. An unknown username is checked against a
  dummy hash made once per process, so the response time does not show which usernames exist.
  Usernames are matched exactly. The response is sent with `Cache-Control: no-store`.
- **Access tokens:** JWT signed with HS256 through `@nestjs/jwt`; verification accepts HS256 only
  (`algorithms: ['HS256']`), so `alg: none` and every other algorithm are rejected. The claims are
  `sub` (user ID), `role`, `permissions`, `iat` and `exp`; a token without `exp`, or with an unknown
  role or permission, is rejected. The lifetime is `JWT_EXPIRES_IN_SECONDS`, 1–3600 seconds, default
  3600 (NFR-17).
- **Signing key:** `JWT_SECRET` from the environment, at least 32 bytes (UTF-8, after trimming) and
  without a default: the API does not start without it, and the error names the variable, never the
  value. The backend CI job sets a test value. `docker-compose.yml` takes it from `.env`; when it is
  missing there, the `setup` service generates a random one on the first start and the API reads it
  from a file (`JWT_SECRET_FILE`). The root `.env.example` leaves it empty and shows a command that
  generates one.
- **Route protection:** `AuthModule` registers two global guards (`APP_GUARD`) that run in this order.
  `JwtAuthGuard` requires `Authorization: Bearer <token>` on every route that is not marked
  `@Public()` (only `GET /health` and `POST /auth/login` are); after the token is verified it reads the
  account through `AccountAccessService` (see below); every failure is the same
  `401 UNAUTHENTICATED`. `RolesGuard` returns `403 FORBIDDEN` when the route's `@Roles(...)` does not
  list the caller's role; a route without `@Roles` is open to every signed-in user.
- **Late cancellation:** `ORDER_LATE_CANCEL` is not checked by a guard, because the rule depends on
  the order's status. `canLateCancel(user)` (`backend/src/auth/authenticated-user.ts`) is true for a
  MANAGER and for a WAITER with the permission; the order status service returns
  `403 LATE_CANCEL_NOT_PERMITTED` (S3-18, merged in #210, `1e96b9c`).
- **`GET /auth/me`:** returns the profile from the database, not from the token; an account that no
  longer exists or is inactive gets `401 UNAUTHENTICATED`.
- **Account status and permissions on every request (S4-15 decision, #280; implemented in
  S4-16, #306, `53c8e21`):** the server checks the account's active status and current permissions on every
  request, not only the token claims. A deactivated account or a removed permission takes effect on
  the user's next request: a token issued before the deactivation gets `401 UNAUTHENTICATED` at
  once, and a permission change applies without signing in again (API 0.5.0, `PUT /users/{userId}`).
  `JwtAuthGuard` passes only the token's subject to `AccountAccessService.currentUser`
  (`backend/src/auth/account-access.service.ts`), which reads the account with
  `UsersService.findAccessById` (one query: `users` left-joined with `user_permissions` by the user ID).
  A missing or inactive account is `401 UNAUTHENTICATED`; otherwise `request.user` gets the role and
  permissions stored now. The token still carries `role` and `permissions`, so the token format and the
  clients do not change, but those claims are not used for authorization.

### Alternatives considered
- **Passport with a JWT strategy (`@nestjs/passport`):** the usual NestJS pattern. Not used (PR #173):
  the global guard calls `JwtService.verifyAsync` with an explicit algorithm list, which needs no
  package beyond `@nestjs/jwt`.
- **A password-hashing package (for example bcrypt or argon2):** not needed, because scrypt is part of
  `node:crypto` (PR #173: no extra dependency).

### Consequences
- Every route is protected unless it is marked `@Public()`; a new public route also needs
  `security: []` in the contract.
- Until S4-16, role and permissions were read from the token, so a role or permission change took
  effect at the latest when the user's current token expired (at most one hour). Since #306 (S4-16,
  `53c8e21`) the per-request check above applies them on the user's next request, without signing in again.
  The cost is one extra query on every authenticated request; `GET /auth/me` reads the account a second time
  for the profile (accepted exception R6 in the [backend debt register](backend-debt-register.md)).
- A deactivated account cannot use a token it received before the deactivation, and no token list or
  revocation store is needed: the account row is the only state.
- `JWT_SECRET` (at least 32 bytes) is required and has no default: the API does not start without it.
  Every environment has its own value (CI; `.env` or a generated one for Docker Compose). Changing it signs
  everyone out, because tokens signed with the old value are rejected.
- The guards run before validation, so a request without a valid token gets `401` even when its body
  is invalid. Since #323 (S4-18, `734ef3d`) the global `JsonContentTypeInterceptor`
  (`backend/src/common/http/json-content-type.interceptor.ts`) answers a `POST`, `PUT` or `PATCH` whose
  `Content-Type` is not `application/json` with `415 UNSUPPORTED_MEDIA_TYPE`. Interceptors run after the
  guards and before the pipes, so the order is: `401` (`JwtAuthGuard`), `403` (`RolesGuard`), `415`
  (interceptor), then `422 VALIDATION_FAILED` (validation pipe).
- The two gaps found on `develop` on 2026-12-07 are closed by PR #218 (`5c26178`, S3-40 follow-up):
  `GET /auth/me` also sends `Cache-Control: no-store`, and every `401` sends `WWW-Authenticate: Bearer`,
  with `error="invalid_token"` when the request sent a Bearer token that was rejected (RFC 6750).
- S3-40 also maps an unreachable database and the two `pg-pool` connection timeouts to
  `503 SERVICE_UNAVAILABLE` with `Retry-After: 5` (PR #173, PR #186). That follows the contract's
  error model and is not part of this record.

---

## ADR-014: Roles and permissions read on every request

**Status:** Accepted – supersedes ADR-006. The per-request check is the S4-15 decision (#280, API contract
0.5.0) and is implemented in S4-16 by #306 (`53c8e21`); the staff scope is the S4-01 decision (#265).
Recorded in S4-19 (#291) on 2026-12-20.

### Context
ADR-006 says that the JWT carries the role and the permissions. With that design a deactivation or a removed
permission took effect only when the user's token expired, up to one hour later (NFR-17). The Final release
lets a manager deactivate staff accounts and grant or remove `ORDER_LATE_CANCEL` (`PUT /users/{userId}`,
contract 0.5.0), and the contract says such a change applies from the user's next request. The rest of
ADR-006 (roles, the one permission, the cancellation policy D-12 and the audit) stays valid and is repeated
below, so that this record can replace ADR-006 as a whole.

### Decision
- Roles: `WAITER`, `CHEF`, `MANAGER`. One extra permission: `ORDER_LATE_CANCEL`.
- Order creation: WAITER (PR #62). Start preparation and mark ready: CHEF.
- Pending cancellation: WAITER or MANAGER. Late cancellation (`PREPARING` or `READY`): MANAGER, or
  WAITER with `ORDER_LATE_CANCEL`; a reason of 3–500 characters is required.
- Late cancellation never restores consumed stock and never releases reservations again. Corrections
  are separate manager adjustments (`LATE_CANCELLATION_CORRECTION`).
- Every check runs on the server. The access token identifies the user (`sub`); the role, the permissions
  and the active status used for every check are read from `users` and `user_permissions` on every request.
  A token of an account that no longer exists or is inactive gets `401 UNAUTHENTICATED`. The token still
  carries the `role` and `permissions` claims, so its format does not change, but they are not used for
  authorization. The UI may hide actions, but hiding is never the protection.
- Staff administration in the Final release (S4-01, #265): a MANAGER lists staff accounts and changes their
  active status and `ORDER_LATE_CANCEL` (`GET /users`, `GET /users/{userId}`, `PUT /users/{userId}`).
  Accounts are not created (`POST /users` is planned), roles and passwords do not change, and accounts are
  never deleted (ADR-008). `ORDER_LATE_CANCEL` is given only to a WAITER (`422 VALIDATION_FAILED`), a manager
  cannot deactivate their own account (`409 CANNOT_DEACTIVATE_SELF`), and the last active manager cannot be
  deactivated (`409 LAST_ACTIVE_MANAGER`).
- Late cancellations, stock adjustments, recipe changes, ingredient deactivation and reactivation, and
  changes of a staff account's active status (`USER_STATUS_CHANGED`) or permissions
  (`USER_PERMISSIONS_CHANGED`) write immutable audit entries in the same transaction as the change.
- How the backend implements the check is recorded in
  [ADR-013](#adr-013-authentication-and-authorization-implementation).

### Alternatives considered
- **Keep the claims in the token and shorten its lifetime:** no extra query, but a change still waits for
  the token to expire, and a shorter lifetime signs staff out more often during service.
- **A token version or deny list checked on every request:** also one read per request, plus a write on
  every change and a second place that must agree with the account row.
- **A separate "Senior Waiter" role (from ADR-006):** still rejected; more role combinations to test and
  maintain for one extra right.
- **Automatic stock restore on late cancellation (from ADR-006):** still rejected by D-12, because the food
  was already prepared or partly used.

### Consequences
- One extra query on every authenticated request (ADR-013); acceptable at restaurant scale.
- A deactivation or a permission change applies on the next request, without signing in again.
- Authorization tests cover each role and the permission flag, positive and negative, and an existing token
  after a deactivation or a permission change (S4-16, #306); the negative authorization matrix of #323
  derives its cases from the roles in the contract.
- Changing who may do what still requires the contract, the SRS, the use case diagram and the tests to agree.

---

## Open questions

| Question | Owner | Needed for |
|---|---|---|
| Team confirmation of D-01 to D-11 (affects ADR-004 and ADR-007) | Bilgesu (meeting record), whole team | Changing those records to Accepted |
| Final demo host: team laptop or cloud VM | Emre, Bilgesu | ADR-011 |
| Written record of the React + NestJS + PostgreSQL choice (ADR-001) | Bilgesu (S2-08), Ayşe | Source for ADR-001 |

## Change log

| Version | Date | Author | Change |
|---|---|---|---|
| 0.1 | 2026-11-18 | Ayşe Dural | First ADR set for S2-16 (ADR-001 to ADR-011) |
| 0.2 | 2026-11-18 | Ayşe Dural | ADR-009 rejected after consistency review CR-01 (PR #68); added the Rejected status |
| 0.3 | 2026-11-18 | Ayşe Dural | Emre's review: ADR-001 source note, HTTP/HTTPS per IR-10 (ADR-003), PostgreSQL integration tests (ADR-004), cleanup task and versions table in S2-27 (ADR-005, ADR-011) |
| 0.4 | 2026-11-20 | Ayşe Dural | ADR-006 and ADR-008 Accepted after PR #62 was merged; links to the merged diagrams and infrastructure requirements |
| 0.5 | 2026-11-21 | Ayşe Dural | Document status changed from draft to merged; the status of each record is unchanged |
| 0.6 | 2026-12-01 | Ayşe Dural | ADR-012 (Proposed): Node.js 26, PostgreSQL 18, Kysely and the Kysely Migrator, for the S3-39 backend skeleton (#141) |
| 0.7 | 2026-12-02 | Ayşe Dural | ADR-006: password hashing (scrypt) and access tokens (HS256, `@nestjs/jwt`, at most 3600 seconds) for S3-40 (#144); `JWT_SECRET` required |
| 0.8 | 2026-12-07 | Ayşe Dural | S3-19 (#148): statuses checked against `develop`; ADR-012 Accepted (PR #149); ADR-001 points to ADR-012 for versions; ADR-002, ADR-004, ADR-005, ADR-007 and ADR-011 stay Proposed and name what they wait for; ADR-013 (Proposed) records the S3-40 authentication implementation (#144, PR #173, PR #186), moved from ADR-006; ADR-002 and ADR-006 state the S3-01 scope (#124); ADR-004 item 6 states the `503` after exhausted retries; ADR-008 cites US-02 AC 8; ADR-010 names the repeated `status` filter (consistency review §8.4 item 9) |
| 0.9 | 2026-12-08 | Ayşe Dural | S3-19 (#148) phase 2: ADR-005 and the index record the 24-hour cleanup merged in #213 (`3b604ff`); ADR-013 records the gaps closed by PR #218 (`5c26178`); ADR-002 names the modules that #209 added (`fd84aac`) and that #210 added (merged, `1e96b9c`); ADR-005 Accepted (key claim and replay merged in #209); ADR-011 Accepted and ADR-012 name `postgres:18.7` (PR #220, `4a9dd25`); ADR-002, ADR-004 and ADR-013 marked what changes when #210 is merged |
| 0.10 | 2026-12-10 | Ayşe Dural | S3-19 (#148): #210 merged (`1e96b9c`); ADR-002, ADR-004 and ADR-007 Accepted after the approval of decisions D-01 to D-11 in #148; ADR-002 names `IdempotencyModule`, `OrderStatusService` and `IdempotencyCleanupService`; ADR-013 records the late-cancel check as merged |
| 0.11 | 2026-12-16 | Ayşe Dural | S4-15 (#280): ADR-013 (Proposed) records that account status and permissions are checked on every request, so a deactivation or a removed permission takes effect on the next request (implementation in S4-16) |
| 0.12 | 2026-12-20 | Ayşe Dural | S4-19 (#291), checked against `develop` at `734ef3d`: ADR-014 (Accepted) supersedes ADR-006, because #306 reads role, permissions and active status from the database on every request; ADR-006 marked Superseded and otherwise unchanged; ADR-013 Accepted, records the account check of #306 and the `415` interceptor of #323 in the request order; ADR-002 status line Accepted as in 0.10, module list with `AccountAccessService`, `StaffService` and `IdempotencyCleanupModule` (#311); ADR-005 links the idempotency cleanup module decision record; ADR-001 unchanged (its source waits for S4-02, #310) |
| 0.13 | 2026-12-21 | Ayşe Dural | S4-19 (#291): ADR-001 status line records that the original decision was not written in a meeting record, as confirmed in #267 (S4-02) on 20 December 2026; the decision is unchanged |
| 0.14 | 2026-12-21 | Ayşe Dural | S4-19 (#291): ADR-001 status line no longer says that the decision is to be added to `docs/sprint2-meeting-notes.md` (S2-08): no meeting record of it is available (#267; noted in the S4-02 pull request #310); the decision is unchanged |
