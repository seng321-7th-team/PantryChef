# PantryChef API — OpenAPI Contract (Sprint 3 MVP)

| Field | Value |
|---|---|
| Contract | [`api/openapi.yaml`](openapi.yaml) — OpenAPI **3.1.0**, API version `0.5.1` |
| Owner (A/R) | Ayşe Dural — Lead Software Architect and Technical Lead |
| Consulted | Burcu Ücük (requirements), Beyzanur Alpay (testability), Emre Boz (CI), Tuğçe Çevik (integration) |
| Sprint tasks | S3-14 (#142); earlier S1-08, S1-09, S1-10, S1-25 (API part) — see `docs/sprint1-task-board.md` |
| Sources | `docs/srs.md`, `docs/non-functional-requirements.md`, `docs/architecture/architecture-decisions.md`, `docs/architecture/consistency-review.md` §8, S3-01 scope decision (#124); earlier `docs/project-proposal.md`, `docs/system-vision.md`, decision D-12 |
| Status | Final contract 0.5.1 (S4-15, #280; S4-19, #291), merged to `develop`: 0.5.0 in PR #305 (`38d582c`), 0.5.1 in PR #335; the Sprint 3 MVP contract was merged in PR #158 (S3-14, #142; `03d8796`) |

---

## 1. Validation

The contract is validated with [Redocly CLI](https://redocly.com/docs/cli/). The CI job
`OpenAPI lint` (`.github/workflows/ci.yml`) runs the first command below with the repository's
[`redocly.yaml`](../redocly.yaml) on every push and pull request to `main` and `develop`. The
contract is also checked against Redocly's stricter `recommended` ruleset.

```bash
# CI check (repository ruleset)
npx --yes @redocly/cli@2.64.1 lint api/openapi.yaml

# Stricter check (Redocly recommended ruleset)
npx --yes @redocly/cli@2.64.1 lint api/openapi.yaml --extends recommended
```

Result on 2026-12-21 (v0.5.1): **valid with both rulesets — 0 errors, 0 warnings**, no lint-ignore file.
All request and response examples are validated against their schemas, also with the stricter
example rules described in `docs/architecture/consistency-review.md` §8.1.

| Metric | Value |
|---|---|
| Paths | 23 |
| Operations | 33 (4 of them `x-mvp-scope: final`, not implemented in the MVP; 3 of them `x-pantrychef-status: planned`, not implemented in the Final release) |
| Schemas | 52 |
| Parameters | 20 |
| Tags | 10 |

Preview the documentation locally:

```bash
npx --yes @redocly/cli@2.64.1 preview-docs api/openapi.yaml
```

Build a static HTML page (for the Sprint 1 ZIP):

```bash
npx --yes @redocly/cli@2.64.1 build-docs api/openapi.yaml -o pantrychef-api.html
```

---

## 2. Design Conventions

| Topic | Convention |
|---|---|
| Base path | `/v1` (server URL is relative to the host) |
| Authentication | JWT bearer token from `POST /auth/login`; `GET /health` and `POST /auth/login` are public |
| Authorization | Roles `WAITER`, `CHEF`, `MANAGER`; extra permission `ORDER_LATE_CANCEL` (no fourth actor). In the MVP, accounts, roles and the permission come from seed data (S3-01, #124 option A) |
| MVP scope | Operations marked `x-mvp-scope: final` (`/users`, `/users/{userId}`) stay in the contract for the Final stage but are not implemented in the Sprint 3 MVP |
| Resource naming | Plural, kebab-case nouns (`/menu-items`, `/audit-logs`) |
| Status transitions | One endpoint: `PATCH /orders/{orderId}/status` with body `{ "status": …, "reason": … }` |
| Idempotency | `Idempotency-Key` header: **required** on `POST /orders`, optional on `PATCH /orders/{orderId}/status`; replays return `Idempotent-Replayed: true`; only successful (`2xx`) responses are stored and replayed |
| Errors | RFC 9457 Problem Details (`application/problem+json`) plus a machine-readable `code`. General codes: `BAD_REQUEST` (400), `VALIDATION_FAILED` (422 or 400, see below), `PAYLOAD_TOO_LARGE` (413), `UNSUPPORTED_MEDIA_TYPE` (415), `RATE_LIMITED` (429), `CLIENT_ERROR` (any other 4xx), `INTERNAL_ERROR` (500), `SERVICE_UNAVAILABLE` (503: database unreachable or retries exhausted, ADR-004) |
| Validation (#149) | Request body errors: `422 VALIDATION_FAILED` with `errors[]`. Query and path parameter errors, and an `Idempotency-Key` outside 8–64 characters: `400 VALIDATION_FAILED` with `errors[]` (`field`: `Idempotency-Key` for the header). Malformed JSON and a missing `Idempotency-Key`: `400 BAD_REQUEST`. Recipe lines: an empty `lines` or a repeated `ingredientId` returns `422 VALIDATION_FAILED` with `errors[]` |
| Menu items | Names do not have to be unique (no `DUPLICATE_RESOURCE`); `POST /menu-items` has no `409`, and on `PUT` `409` only means `RESOURCE_IN_USE` (archiving an item in a `PENDING` or `PREPARING` order). `availablePortions` is `0` for an archived item or when the current recipe uses an inactive ingredient |
| Request bodies | Only documented fields are accepted (`additionalProperties: false`); an unknown field returns `422 VALIDATION_FAILED` |
| Names (#135) | Ingredient and menu item names are trimmed (leading and trailing whitespace) before validation; length 1–100 and ingredient uniqueness (`409 DUPLICATE_RESOURCE`) use the trimmed name; a spaces-only name returns `422 VALIDATION_FAILED`; responses return the trimmed name. Ingredient names are also compared ignoring letter case, inactive ingredients included ("tomato" when "Tomato" exists → `409 DUPLICATE_RESOURCE`; CR3-17) |
| Pagination | `page` (from 1) and `size` (1–100, default 20); responses return `{ items, page }` |
| Time | ISO 8601 `date-time` in UTC |
| Units | `g`, `ml`, `piece`; no unit conversion in the MVP |
| Initial stock | New ingredients start with `onHand = 0`; the opening stock is entered with `POST /inventory/adjustments` and reason `INITIAL_STOCK`, at most once per ingredient: a second `INITIAL_STOCK` returns `409 DUPLICATE_RESOURCE` and leaves the stock unchanged (CR3-25b, decided in #158) |
| Deletion | Nothing referenced is hard-deleted (ADR-008). Users would be deactivated (`active: false`) through `PUT /users/{userId}`, which is not implemented in the MVP (`x-mvp-scope: final`); menu items are archived (archived = `active: false`; `DELETE` and `PUT` with `active: false` apply the same `409 RESOURCE_IN_USE` rule); ingredients are deactivated with `DELETE /ingredients/{ingredientId}` (soft delete, `active: false`) and never hard-deleted |

---

## 3. Order Lifecycle in the API

```mermaid
stateDiagram-v2
    [*] --> PENDING : POST /orders<br/>reserve (ACTIVE)
    PENDING --> PREPARING : PATCH status=PREPARING (CHEF)<br/>CONSUMED + onHand deducted once
    PREPARING --> READY : PATCH status=READY (CHEF)<br/>no stock movement
    PENDING --> CANCELLED : PATCH status=CANCELLED (WAITER, MANAGER)<br/>reservations RELEASED
    PREPARING --> CANCELLED : PATCH status=CANCELLED + reason<br/>(MANAGER / WAITER+ORDER_LATE_CANCEL)<br/>no stock restore, audited
    READY --> CANCELLED : PATCH status=CANCELLED + reason<br/>(MANAGER / WAITER+ORDER_LATE_CANCEL)<br/>no stock restore, audited
    READY --> [*]
    CANCELLED --> [*]
```

| Request | From | Allowed roles | Success | Typical errors |
|---|---|---|---|---|
| `POST /orders` | — | WAITER | `201` order in `PENDING` | `409 INSUFFICIENT_STOCK`, `422 MENU_ITEM_UNAVAILABLE`, `422 IDEMPOTENCY_KEY_REUSED` |
| `PATCH …/status` `PREPARING` | `PENDING` | CHEF | `200` | `409 INVALID_STATUS_TRANSITION` (also on a repeated start) |
| `PATCH …/status` `READY` | `PREPARING` | CHEF | `200` | `409 INVALID_STATUS_TRANSITION` |
| `PATCH …/status` `CANCELLED` | `PENDING` | WAITER, MANAGER | `200`, `ORDER_CANCELLED` audit entry | `403 FORBIDDEN` (chef) |
| `PATCH …/status` `CANCELLED` | `PREPARING`, `READY` | MANAGER, WAITER + `ORDER_LATE_CANCEL` | `200`, `ORDER_LATE_CANCELLED` audit entry | `403 LATE_CANCEL_NOT_PERMITTED`, `422 CANCELLATION_REASON_REQUIRED` |
| any | `CANCELLED` | — | — | `409 INVALID_STATUS_TRANSITION` |

**Error precedence for `PATCH /orders/{orderId}/status`.** When several checks fail, the first
one in this order decides the response:

1. `401` – missing, invalid or expired token.
2. `400 BAD_REQUEST` (malformed JSON), `400 VALIDATION_FAILED` (invalid `orderId` or `Idempotency-Key`) or `422 VALIDATION_FAILED` (invalid `OrderStatusUpdate` body).
3. `404 RESOURCE_NOT_FOUND` – the order does not exist.
4. `403 FORBIDDEN` – the role may never request this target status (CHEF → `CANCELLED`; WAITER or MANAGER → `PREPARING`/`READY`).
5. `409 INVALID_STATUS_TRANSITION` – the current status does not allow the transition.
6. `403 LATE_CANCEL_NOT_PERMITTED` – late cancellation by a WAITER without `ORDER_LATE_CANCEL`.
7. `422 CANCELLATION_REASON_REQUIRED` – late cancellation without a `reason`.

A replay with the same `Idempotency-Key` and body is answered before step 3 with the saved
response; the same key with a different body returns `422 IDEMPOTENCY_KEY_REUSED` at that point.
Example: a chef cancelling an already cancelled order gets `403 FORBIDDEN`, not `409`.

### Stock effects (example: 20 eggs, order needs 5)

| Step | Reservation | `onHand` | `reserved` | `available` |
|---|---|---:|---:|---:|
| Initial | — | 20 | 0 | 20 |
| `POST /orders` → `PENDING` | `ACTIVE` | 20 | 5 | 15 |
| → `PREPARING` | `CONSUMED` | 15 | 0 | 15 |
| → `READY` | `CONSUMED` | 15 | 0 | 15 |
| *(alternative)* `PENDING` → `CANCELLED` | `RELEASED` | 20 | 0 | 20 |
| *(alternative)* `PREPARING` → `CANCELLED` | `CONSUMED` (unchanged) | 15 | 0 | 15 |

---

## 4. Traceability

### 4.1 Functional requirements (`docs/srs.md` §4.1, FR-01 to FR-14) → operations

The SRS numbering is the baseline (consistency review CR-02). The last column keeps the
System Vision §13 numbers (Sprint 1, FR-01 to FR-20) so that older references stay traceable.

| SRS FR | Requirement (short) | Operation(s) | System Vision FR (Sprint 1) |
|---|---|---|---|
| FR-01 | Authentication and role-based authorization; accounts and `ORDER_LATE_CANCEL` from seed data (S3-01, #124 option A) | `login`, `getCurrentUser`, `bearerAuth`, `Role`, `Permission`, `403 FORBIDDEN`; `/users` operations are `x-mvp-scope: final` | FR-01 |
| FR-02 | Ingredient management | `createIngredient`, `listIngredients`, `getIngredient`, `updateIngredient`, `deactivateIngredient`; opening stock through `createStockAdjustment` (`INITIAL_STOCK`, positive only, at most once per ingredient) | FR-12 |
| FR-03 | Available inventory | `InventoryItem.available`, `listInventory`, `getInventoryItem` | FR-19 |
| FR-04 | Inventory adjustments | `createStockAdjustment` → `409 NEGATIVE_AVAILABLE_STOCK` | FR-20 |
| FR-05 | Recipe management | `createMenuItem`, `replaceRecipe`, `getRecipe`, `listRecipes`, `listRecipeVersions`, `OrderItem.recipeVersion` | FR-03, FR-12 |
| FR-06 | Order creation by every authenticated `WAITER`, no separate permission (S3-01, #124) | `createOrder` (WAITER; CHEF and MANAGER → `403 FORBIDDEN`); `listOrders?createdBy=` for a waiter's own orders (#156) | FR-02 |
| FR-07 | Atomic ingredient reservation | `createOrder` (all-or-nothing) → `409 INSUFFICIENT_STOCK` with `shortages`; `Reservation.status = ACTIVE`; `Idempotency-Key` (required) | FR-04, FR-05, FR-15 |
| FR-08 | Kitchen order visibility | `listOrders?status=PENDING&status=PREPARING&sort=createdAt`, `getOrder` | FR-06 |
| FR-09 | Preparation and stock consumption | `updateOrderStatus` (`PREPARING`); `Idempotency-Key`; `409` on repeat | FR-07, FR-16 |
| FR-10 | Order completion | `updateOrderStatus` (`READY`) | FR-08 |
| FR-11 | Pending order cancellation | `updateOrderStatus` (`CANCELLED` from `PENDING`), `RELEASED` reservations, `ORDER_CANCELLED` audit entry | FR-09 |
| FR-12 | Exceptional cancellation | `updateOrderStatus` → `403 LATE_CANCEL_NOT_PERMITTED`, `422 CANCELLATION_REASON_REQUIRED`; `Order.cancellation`, `ORDER_LATE_CANCELLED`; no stock restore, corrections with `createStockAdjustment` | FR-10, FR-11, FR-18 |
| FR-13 | Operation history | `listStockMovements`, `listAuditLogs`, `Order.statusHistory`, `listReservations` | FR-14 |
| FR-14 | Low-stock alerts | `listLowStockAlerts`, `listInventory?lowStock=true`, `InventoryItem.lowStock` | FR-13 |

System Vision FR-17 (reject invalid transitions) is a business rule in the SRS (BR-10) rather
than a numbered FR; it maps to `409 INVALID_STATUS_TRANSITION` on `updateOrderStatus`. Every
System Vision FR-01 to FR-20 therefore appears above or in this note.

### 4.2 Team decisions (`docs/sprint1-meeting-notes.md`) → contract

| Decision | Topic | How the contract reflects it |
|---|---|---|
| D-02 | Reserve during Pending | `createOrder` creates `ACTIVE` reservations; `onHand` unchanged |
| D-03 | Pending cancellation releases reservations | `RELEASED` reservations, `RELEASE` stock movements |
| D-04 | Atomic deduction at Preparing | `updateOrderStatus` (`PREPARING`) — single transaction |
| D-05 | Prevent repeated deduction | `Idempotency-Key` + `409` on repeat |
| D-06 | No deduction at Ready | `updateOrderStatus` (`READY`) — no stock movement |
| D-07 | Preserve recipe version per order | `Recipe.version`, `OrderItem.recipeVersion`, `listRecipeVersions` |
| D-11 | Deduction at Preparing (not Ready) | As D-04 |
| D-12 | Late cancel by Manager / authorized Waiter, audited, no restore | `ORDER_LATE_CANCEL`, mandatory `reason`, `Cancellation`, `ORDER_LATE_CANCELLED` audit entry |
| D-01 | Lifecycle | `PENDING → PREPARING → READY`, or `CANCELLED`; no `DELIVERED` state — see §5, A-1 |

### 4.3 Sprint 1 tasks

| Task | Deliverable in this contract |
|---|---|
| S1-08 Prepare initial OpenAPI YAML | `api/openapi.yaml`, validated (0 errors, 0 warnings) |
| S1-09 Order, inventory and recipe operations | `Orders`, `Inventory`, `Ingredients`, `Recipes`, `Menu Items`, `Reservations` tags |
| S1-10 Errors, idempotency, cancel checks (403/409) | `Problem`, `ErrorCode` (16 codes in Sprint 1; 22 since v0.3.0), `Idempotency-Key`, `403`/`409`/`422` responses |
| S1-25 Late-cancel policy: actor, reason, timestamp, server-side checks | `updateOrderStatus`, `Cancellation`, `AuditLogEntry`, `Permission` |

---

## 5. API Design Decisions and Assumptions

| ID | Decision / assumption | Basis |
|---|---|---|
| A-1 | The order lifecycle ends at `READY`; there is no `DELIVERED` state in the MVP. | Project Proposal §5.1 and §6.6, System Vision §9 and §14.2, the team workflow diagram, `docs/git-workflow.md` §4 and the PR template. Some coordination notes still mention `Delivered`; the API follows the requirements documents. |
| A-2 | Late cancellation (`PREPARING`/`READY` → `CANCELLED`) is allowed for MANAGER and for WAITER with `ORDER_LATE_CANCEL`; `reason` is mandatory; consumed stock is not restored. | Decision D-12 (approved 2026-11-04), System Vision §11 |
| A-3 | Low-stock alerts are read in-app through `GET /inventory/low-stock-alerts`; no email or SMS in the MVP. | System Vision §7.1 and §12.3 (channel not specified) |
| A-4 | Prices are in Turkish lira (TRY). | Single-restaurant MVP (Proposal §9.1) |
| A-5 | Units are `g`, `ml` and `piece`; no unit conversion. | Proposal §9.1, recipe quantities per portion |
| A-6 | Each order item keeps the recipe version used for its reservations. | Decision D-07, RACI §3.9 |
| A-7 | Ingredients are soft-deleted: `DELETE /ingredients/{ingredientId}` (MANAGER only) sets `active: false`. History (recipe versions, orders, reservations, stock movements, audit) is kept; inactive ingredients cannot be used in new recipe versions (`422 INGREDIENT_INACTIVE`) and menu items whose current recipe uses one cannot be ordered (`422 MENU_ITEM_UNAVAILABLE`). Existing `PENDING` orders continue normally. `PUT` with `active: true` reactivates. | Backlog US-02 (AC 8), US-05 (AC 4) |
| A-8 | New ingredients start with `onHand = 0`. The opening stock is entered with `POST /inventory/adjustments` and reason `INITIAL_STOCK`, like every other stock change, so it always has an `ADJUSTMENT` movement and an audit entry. | SRS FR-02 (PR #54), backlog US-02 AC 1 (PR #55), Figma 04d; consistency review CR-01 (PR #68) |
| A-9 | Sprint 3 MVP staff scope is login only: `POST /auth/login` and `GET /auth/me`. Accounts, roles and `ORDER_LATE_CANCEL` come from seed data (S3-11). The `/users` operations, `UserCreate` and `UserUpdate` stay in the contract with `x-mvp-scope: final`; `USER_PERMISSIONS_CHANGED` and `entityType: USER` stay in the enums (and in the database `CHECK`) but have no writer in the MVP. Every `WAITER` may create orders; there is no order-creation permission. | S3-01 decision by Burcu (#124, option A); consistency review CR3-07, CR3-09 |

---

## 6. Change Log

| Version | Date | Author | Change |
|---|---|---|---|
| 0.1.0 | 2026-11-05 | Ayşe Dural | Initial Sprint 1 draft; aligned with Proposal, Vision, RACI and D-12 |
| 0.2.0 | 2026-11-17 | Ayşe Dural | Ingredient soft delete (`deactivateIngredient`, `Ingredient.active`, `INGREDIENT_INACTIVE`, `INGREDIENT_DEACTIVATED`/`INGREDIENT_REACTIVATED` audit actions); initial stock entered through a separate `INITIAL_STOCK` adjustment (A-7, A-8); `POST /orders` restricted to WAITER |
| 0.2.1 | 2026-11-20 | Ayşe Dural | Wording only, no schema change (QA review on PR #82, D-04, D-06, D-11): one reservation per order item and ingredient; keys scoped per user and operation; a same-key request in flight waits and receives the saved response; a missing `Idempotency-Key` on `POST /orders` returns `400` |
| 0.3.0 | 2026-12-02 | Ayşe Dural | S3-14 (#142), consistency review §8. Phase 1: new general codes `BAD_REQUEST`, `CLIENT_ERROR`, `PAYLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE`, `RATE_LIMITED`, `SERVICE_UNAVAILABLE` (22 codes in all) with shared 413/415/429/500/503 responses; `additionalProperties: false` on request bodies (unknown field → `422`); error precedence for `PATCH /orders/{orderId}/status`; repeated `status` filter on `GET /orders`; idempotency stores and replays only `2xx`; `ORDER_CANCELLED` audit on Pending cancellation; `StockMovement.quantity` sign rules; `INITIAL_STOCK` needs a positive delta; one archived state for menu items (`PUT active:false` follows the `DELETE` rule); `expiresIn` ≤ 3600; §4.1 re-mapped to SRS FR-01 to FR-14. Phase 2: S3-01 decisions (#124: login-only staff scope, `/users` marked `x-mvp-scope: final`, WAITER role creates orders); validation status rule (#149: body `422`, query/path `400 VALIDATION_FAILED`, `400` on operations with path parameters); an `Idempotency-Key` outside 8–64 characters returns `400 VALIDATION_FAILED` (`field`: `Idempotency-Key`), a missing one still `400 BAD_REQUEST`; an empty `lines` or a repeated `ingredientId` returns `422 VALIDATION_FAILED` with `errors[]`; `availablePortions` is `0` for archived menu items; `POST /menu-items` has no `409` (names are not unique), and `409` on `PUT /menu-items/{menuItemId}` means only `RESOURCE_IN_USE` (#119, #140); name trimming (#135); `createdBy` filter on `GET /orders` (#156); description and README status updated. Phase 3 (#158 review): case-insensitive ingredient names (CR3-17); at most one `INITIAL_STOCK` adjustment per ingredient, a second one returns `409 DUPLICATE_RESOURCE` (CR3-25b, decided); `SERVICE_UNAVAILABLE` states that the result is unknown when the connection is lost during the commit (CR3-32). Phase 4 (#158, Tuğçe's questions for S3-32): which responses to a retried `POST /orders` settle earlier attempts, and the start of the 24-hour key retention (CR3-33); `INTERNAL_ERROR` no longer says that nothing was committed (CR3-34); CR3-25b decided by Burcu and confirmed by Emre (#158) |
| 0.4.0 | 2026-12-04 | Ayşe Dural | S3-16 (#145): `maximum: 9999999999.99` on the `price` of `MenuItemCreate`, `MenuItemUpdate` and `MenuItem`, the `numeric(12,2)` limit of `menu_items.price`; this is a schema change, not wording: a larger price used to be valid in the contract but cannot be stored, and the menu item service (#175) rejects it with `422 VALIDATION_FAILED`, so the accepted range of a request field narrows (minor version). `422 MENU_ITEM_UNAVAILABLE` on `POST /orders` also covers a `menuItemId` that does not exist (it stays a settled response returned after the key is claimed, CR3-33). `Order.items` are returned in the sequence of the `POST /orders` request body |
| 0.5.0 | 2026-12-16 | Ayşe Dural | S4-15 (#280): `StockMovement` gains the required `ingredientName` (current name) and `unit` (unit at the time of the movement, with a compatibility note for older rows), `GET /inventory` guarantees the order `lower(name)`, `name`, `id`, `GET /users` order, every `401` documents `WWW-Authenticate` and `POST /auth/login` and `GET /auth/me` document `Cache-Control: no-store` (#218), `PUT /recipes/{menuItemId}` creates no new version when the lines equal the current version (compared with the version current when the request is processed; requests for the same menu item are applied one at a time, so concurrent identical requests create at most one version), and `PUT /users/{userId}` (Manager only) changes only `active` and `permissions` with `409 CANNOT_DEACTIVATE_SELF`, `409 LAST_ACTIVE_MANAGER`, `ORDER_LATE_CANCEL` for waiters only and effect on the next request, while `POST /users` is marked not implemented in the Final release (`x-pantrychef-status: planned`, S4-01, #265) |
| 0.5.1 | 2026-12-21 | Ayşe Dural | S4-19 (#291): `GET /reservations` and `GET /reservations/{reservationId}` are marked not implemented in the Final release (`x-pantrychef-status: planned`, with a note in their description). Metadata only: no schema, parameter, response or behaviour change |
