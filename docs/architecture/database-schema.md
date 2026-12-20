# PantryChef – Database Schema

| Field | Value |
|---|---|
| Task | S2-15 ER Diagram & Database Schema; migrations in S3-15 (#143); header updated in S3-19 (#148) and S4-19 (#291) |
| Owner | Ayşe Dural – Lead Software Architect and Technical Lead |
| Reviewer | Emre Boz (Sprint 2 final task table v2.0) |
| Date | 2026-11-18; header checked against `develop` on 2026-12-08 and on 2026-12-20 (S4-19) |
| Status | Implemented – migrations in `backend/src/database/migrations/`: `202612011200_initial_schema` (S3-15, PR #157), `202612031730_ingredient_name_and_initial_stock_indexes` (S3-15 follow-up, PR #180), `202612040640_order_items_line_no` (S3-16, PR #209), `202612161300_audit_logs_user_status_changed` (S4-16, #283) and `202612161400_stock_movements_unit_snapshot` (S4-31, #272) |
| Database | PostgreSQL 18 (ADR-012) |
| Related artifacts | ER diagram `docs/architecture/database/PantryChef_ER.drawio` (drawn for API contract v0.2.1, PR #62; updated in S3-19, #148, to the migrations and to the order code of #209 and #210, and in S4-19, #291, to the five migrations), API contract v0.5.0 ([`api/openapi.yaml`](../../api/openapi.yaml), #305), `docs/architecture/architecture-decisions.md` (PR #64) |

This document is the textual companion of the ER diagram. It lists every table, the keys and
constraints, the rules that the database enforces and the rules that the service must enforce, and the
PostgreSQL DDL of the migrations. It was written for API contract v0.2.0 (ingredient soft delete,
opening stock through a separate `INITIAL_STOCK` adjustment, order creation by WAITER) and follows
contract v0.3.0 (case-insensitive ingredient names, CR3-17; one `INITIAL_STOCK` per ingredient,
CR3-25b), contract v0.4.0 (items in request order, `order_items.line_no`, #209) and contract v0.5.0
(`USER_STATUS_CHANGED`, `stock_movements.unit_snapshot`, #305).

> The DDL of section 5 is the project's initial migration, followed by the later migrations. The API
> applies pending migrations before it listens (ADR-012), and CI runs them on PostgreSQL 18 (see
> [section 10](#10-validation-and-open-points)).

## 1. Conventions

| Topic | Rule |
|---|---|
| Naming | Tables and columns in `snake_case`; the API uses `camelCase` (mapping in [section 9](#9-api-to-column-mapping)). |
| Identifiers | `uuid`, generated with `gen_random_uuid()`. `orders.order_number` is a human-friendly `bigint` identity. |
| Time | `timestamptz`, stored in UTC; the API returns ISO 8601 `date-time`. |
| Quantities | `numeric` (no float). Prices and totals `numeric(12,2)`, in Turkish lira. |
| Enumerations | `text` with a `CHECK (... IN (...))` list. Adding a value is a one-line migration. |
| Nullability | Columns are `NOT NULL` unless the ER diagram marks them with `?`. |
| Deletion | No hard deletes for referenced data (ADR-008). Every foreign key is `ON DELETE RESTRICT`. |
| Updates | `updated_at` is set by the service in the same statement that changes the row. |

## 2. Tables

| Table | Purpose | API schema |
|---|---|---|
| `users` | Staff accounts, role, active flag, password hash | `User` |
| `user_permissions` | Extra permissions per user (`ORDER_LATE_CANCEL`) | `User.permissions` |
| `menu_items` | Orderable dishes; archived with `active = false` | `MenuItem` |
| `recipes` | Immutable recipe versions per menu item | `Recipe` |
| `recipe_lines` | Ingredient quantities per portion for one recipe version | `RecipeLine` |
| `ingredients` | Ingredient catalogue; deactivated with `active = false` | `Ingredient` |
| `inventory` | One stock row per ingredient: `on_hand`, `reserved`, derived `available` | `InventoryItem` |
| `orders` | Order header, status, timestamps and cancellation data | `Order`, `Cancellation` |
| `order_items` | Ordered menu items with name, price and recipe version snapshot | `OrderItem` |
| `reservations` | Ingredient reservation per order item; `ACTIVE`, `CONSUMED` or `RELEASED` | `Reservation` |
| `order_status_history` | Every status change of an order | `StatusChange` |
| `stock_movements` | Immutable history of reserve, release, consume and adjustment effects | `StockMovement` |
| `audit_logs` | Sensitive operations: actor, time, reason, details | `AuditLogEntry` |
| `idempotency_records` | Stored requests and responses for `Idempotency-Key` replays | (headers) |

## 3. Relationships

| Parent | Child | Cardinality | Key |
|---|---|---|---|
| `menu_items` | `recipes` | 1 to 1..n versions | `recipes.menu_item_id` |
| `recipes` | `recipe_lines` | 1 to 1..n | `(menu_item_id, recipe_version)` |
| `ingredients` | `recipe_lines` | 1 to 0..n | `recipe_lines.ingredient_id` |
| `ingredients` | `inventory` | 1 to 1 | `inventory.ingredient_id` (PK and FK) |
| `orders` | `order_items` | 1 to 1..n | `order_items.order_id` |
| `recipes` | `order_items` | 1 to 0..n | `(menu_item_id, recipe_version)` |
| `order_items` | `reservations` | 1 to 1..n | `(order_id, order_item_id)` → `order_items(order_id, id)` |
| `ingredients` | `reservations` | 1 to 0..n | `reservations.ingredient_id` |
| `orders` | `order_status_history` | 1 to 1..n | `order_status_history.order_id` |
| `inventory` | `stock_movements` | 1 to 0..n | `stock_movements.ingredient_id` |
| `reservations` | `stock_movements` | 0..1 to 0..n | `(reservation_id, order_id, ingredient_id)` |
| `users` | `user_permissions`, `orders`, `recipes`, `order_status_history`, `stock_movements`, `audit_logs`, `idempotency_records` | 1 to 0..n | `*_by`, `actor_id`, `user_id` |

"At least one child" (a recipe has one or more lines, an order has one or more items) cannot be
expressed with a foreign key; the service checks it inside the creating transaction.

## 4. Table notes

**`users`** – `username` is unique and follows the API pattern `^[a-z0-9._-]+$` (3–50 characters).
Only a secure password hash is stored, never the password. Users are deactivated, not deleted.

**`menu_items`** – `active = false` means archived: it cannot be ordered, but historical order items
still point to it.

**`recipes` / `recipe_lines`** – Primary key `(menu_item_id, version)`. Every change inserts a new
version with `is_current = true` and sets the previous one to `false` in the same transaction. A
partial unique index allows at most one current version per menu item. Lines are never updated.

**`ingredients`** – `name` is unique regardless of letter case, including inactive ingredients
(`uq_ingredients_name_lower` on `lower(name)`, `409 DUPLICATE_RESOURCE`; CR3-17): "tomato" is rejected
when "Tomato" exists, but changing only the letter case of an ingredient's own name is allowed. The
API trims names before storing them (#135), so the index does not trim.
`active = false` is the soft delete from `DELETE /ingredients/{ingredientId}`.

**`inventory`** – `available` is a stored generated column (`on_hand - reserved`) and is never written
directly. `CHECK (reserved >= 0 AND on_hand >= reserved)` guarantees that no successful write leaves
negative available stock.

**`orders`** – `order_number` is a generated identity. Cancellation columns are `NULL` until the order
is cancelled and are then all required (`previous_status`, `late_cancellation`, `cancelled_by`,
`cancelled_at`); a late cancellation also requires a reason of 3–500 characters.

**`order_items`** – Stores `menu_item_name_snapshot`, `unit_price` and `recipe_version` at ordering
time. `UNIQUE (order_id, id)` exists so that reservations can reference the pair. `line_no` is the
item's position in the `POST /orders` request, starting at 1, and is unique per order
(`uq_order_items_order_id_line_no`, `ck_order_items_line_no`; S3-16, #145).

**`reservations`** – One row per order item and ingredient. Snapshots of ingredient name and unit
keep history readable after an ingredient is renamed or deactivated. `resolved_at` is `NULL` exactly
while the reservation is `ACTIVE`.

**`stock_movements`** – Append-only. Order movements (`RESERVE`, `RELEASE`, `CONSUME`) must name the
order and the reservation; the composite foreign key guarantees that reservation, order and ingredient
belong together. `ADJUSTMENT` rows carry a reason and no reservation. An ingredient has at most one
`INITIAL_STOCK` adjustment (`uq_stock_movements_one_initial_stock`; a second one is
`409 DUPLICATE_RESOURCE`, CR3-25b). `unit_snapshot` is the unit of the row's quantities at the time of
the movement (`ck_stock_movements_unit`; S4-31, #272), because an ingredient's unit can change while
it has no stock and no reservations.

**`audit_logs`** – Append-only. `entity_id` is a logical reference qualified by `entity_type`, not a
foreign key, because it can point to different tables.

**`idempotency_records`** – Primary key `(user_id, operation_scope, idempotency_key)`. The scope of a
status change includes the order id. A row is kept for at least 24 hours from its `created_at` (set
when the transaction that claims the key starts); the cleanup job deletes only rows whose `created_at`
is more than 24 hours before the database's `now()`. This is the only table where rows are removed.

## 5. DDL (migrations)

```sql
-- PantryChef schema, proposed for PostgreSQL 13 or later (gen_random_uuid() is built in).
-- Order of creation follows the foreign keys.

CREATE TABLE users (
    id            uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    username      varchar(50)  NOT NULL,
    full_name     varchar(100) NOT NULL,
    password_hash text         NOT NULL,
    role          text         NOT NULL,
    active        boolean      NOT NULL DEFAULT true,
    created_at    timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT uq_users_username UNIQUE (username),
    CONSTRAINT ck_users_username CHECK (username ~ '^[a-z0-9._-]{3,50}$'),
    CONSTRAINT ck_users_full_name CHECK (char_length(full_name) >= 1),
    CONSTRAINT ck_users_role CHECK (role IN ('WAITER', 'CHEF', 'MANAGER'))
);

CREATE TABLE user_permissions (
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    permission text NOT NULL,
    CONSTRAINT pk_user_permissions PRIMARY KEY (user_id, permission),
    CONSTRAINT ck_user_permissions_permission CHECK (permission IN ('ORDER_LATE_CANCEL'))
);

CREATE TABLE menu_items (
    id          uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    name        varchar(100)  NOT NULL,
    description varchar(500),
    price       numeric(12,2) NOT NULL,
    active      boolean       NOT NULL DEFAULT true,
    created_at  timestamptz   NOT NULL DEFAULT now(),
    updated_at  timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT ck_menu_items_name CHECK (char_length(name) >= 1),
    CONSTRAINT ck_menu_items_price CHECK (price >= 0)
);

CREATE TABLE ingredients (
    id                  uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    name                varchar(100) NOT NULL,
    unit                text         NOT NULL,
    low_stock_threshold numeric      NOT NULL,
    active              boolean      NOT NULL DEFAULT true,
    created_at          timestamptz  NOT NULL DEFAULT now(),
    updated_at          timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT uq_ingredients_name UNIQUE (name), -- replaced by uq_ingredients_name_lower, see "Later migrations"
    CONSTRAINT ck_ingredients_name CHECK (char_length(name) >= 1),
    CONSTRAINT ck_ingredients_unit CHECK (unit IN ('g', 'ml', 'piece')),
    CONSTRAINT ck_ingredients_threshold CHECK (low_stock_threshold >= 0)
);

CREATE TABLE inventory (
    ingredient_id uuid        PRIMARY KEY REFERENCES ingredients (id) ON DELETE RESTRICT,
    on_hand       numeric     NOT NULL DEFAULT 0,
    reserved      numeric     NOT NULL DEFAULT 0,
    available     numeric     GENERATED ALWAYS AS (on_hand - reserved) STORED,
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_inventory_reserved CHECK (reserved >= 0),
    CONSTRAINT ck_inventory_on_hand CHECK (on_hand >= reserved)
);

CREATE TABLE recipes (
    menu_item_id uuid        NOT NULL REFERENCES menu_items (id) ON DELETE RESTRICT,
    version      integer     NOT NULL,
    is_current   boolean     NOT NULL,
    updated_by   uuid        NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    updated_at   timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT pk_recipes PRIMARY KEY (menu_item_id, version),
    CONSTRAINT ck_recipes_version CHECK (version >= 1)
);

CREATE TABLE recipe_lines (
    menu_item_id   uuid    NOT NULL,
    recipe_version integer NOT NULL,
    ingredient_id  uuid    NOT NULL REFERENCES ingredients (id) ON DELETE RESTRICT,
    quantity       numeric NOT NULL,
    CONSTRAINT pk_recipe_lines PRIMARY KEY (menu_item_id, recipe_version, ingredient_id),
    CONSTRAINT fk_recipe_lines_recipe FOREIGN KEY (menu_item_id, recipe_version)
        REFERENCES recipes (menu_item_id, version) ON DELETE RESTRICT,
    CONSTRAINT ck_recipe_lines_quantity CHECK (quantity > 0)
);

CREATE TABLE orders (
    id                     uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    order_number           bigint        GENERATED ALWAYS AS IDENTITY,
    status                 text          NOT NULL,
    table_label            varchar(20),
    note                   varchar(500),
    total_price            numeric(12,2) NOT NULL,
    created_by             uuid          NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    created_at             timestamptz   NOT NULL DEFAULT now(),
    updated_at             timestamptz   NOT NULL DEFAULT now(),
    preparation_started_at timestamptz,
    ready_at               timestamptz,
    cancelled_by           uuid          REFERENCES users (id) ON DELETE RESTRICT,
    cancelled_at           timestamptz,
    cancel_reason          varchar(500),
    previous_status        text,
    late_cancellation      boolean,
    CONSTRAINT uq_orders_order_number UNIQUE (order_number),
    CONSTRAINT ck_orders_status CHECK (status IN ('PENDING', 'PREPARING', 'READY', 'CANCELLED')),
    CONSTRAINT ck_orders_total CHECK (total_price >= 0),
    CONSTRAINT ck_orders_previous_status
        CHECK (previous_status IS NULL OR previous_status IN ('PENDING', 'PREPARING', 'READY')),
    -- cancellation data is complete exactly when the order is cancelled
    CONSTRAINT ck_orders_cancellation CHECK (
        (status = 'CANCELLED'
            AND cancelled_by IS NOT NULL AND cancelled_at IS NOT NULL
            AND previous_status IS NOT NULL AND late_cancellation IS NOT NULL)
        OR
        (status <> 'CANCELLED'
            AND cancelled_by IS NULL AND cancelled_at IS NULL AND cancel_reason IS NULL
            AND previous_status IS NULL AND late_cancellation IS NULL)
    ),
    -- a late cancellation is a cancellation from PREPARING or READY
    CONSTRAINT ck_orders_late_flag
        CHECK (late_cancellation IS NULL OR late_cancellation = (previous_status IN ('PREPARING', 'READY'))),
    CONSTRAINT ck_orders_cancel_reason_length
        CHECK (cancel_reason IS NULL OR char_length(cancel_reason) BETWEEN 3 AND 500),
    CONSTRAINT ck_orders_late_reason
        CHECK (late_cancellation IS DISTINCT FROM true OR cancel_reason IS NOT NULL),
    CONSTRAINT ck_orders_preparation_time
        CHECK (status NOT IN ('PREPARING', 'READY') OR preparation_started_at IS NOT NULL),
    CONSTRAINT ck_orders_ready_time
        CHECK (status <> 'READY' OR ready_at IS NOT NULL)
);

CREATE TABLE order_items (
    id                      uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id                uuid          NOT NULL REFERENCES orders (id) ON DELETE RESTRICT,
    menu_item_id            uuid          NOT NULL,
    recipe_version          integer       NOT NULL,
    menu_item_name_snapshot text          NOT NULL,
    quantity                integer       NOT NULL,
    unit_price              numeric(12,2) NOT NULL,
    note                    varchar(200),
    CONSTRAINT uq_order_items_order_id_id UNIQUE (order_id, id),
    CONSTRAINT fk_order_items_recipe FOREIGN KEY (menu_item_id, recipe_version)
        REFERENCES recipes (menu_item_id, version) ON DELETE RESTRICT,
    CONSTRAINT ck_order_items_quantity CHECK (quantity BETWEEN 1 AND 50),
    CONSTRAINT ck_order_items_unit_price CHECK (unit_price >= 0)
);

CREATE TABLE reservations (
    id                       uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id                 uuid        NOT NULL,
    order_item_id            uuid        NOT NULL,
    ingredient_id            uuid        NOT NULL REFERENCES ingredients (id) ON DELETE RESTRICT,
    ingredient_name_snapshot text        NOT NULL,
    unit_snapshot            text        NOT NULL,
    quantity                 numeric     NOT NULL,
    status                   text        NOT NULL,
    created_at               timestamptz NOT NULL DEFAULT now(),
    resolved_at              timestamptz,
    CONSTRAINT fk_reservations_order_item FOREIGN KEY (order_id, order_item_id)
        REFERENCES order_items (order_id, id) ON DELETE RESTRICT,
    CONSTRAINT uq_reservations_item_ingredient UNIQUE (order_item_id, ingredient_id),
    CONSTRAINT uq_reservations_id_order_ingredient UNIQUE (id, order_id, ingredient_id),
    CONSTRAINT ck_reservations_unit CHECK (unit_snapshot IN ('g', 'ml', 'piece')),
    CONSTRAINT ck_reservations_quantity CHECK (quantity > 0),
    CONSTRAINT ck_reservations_status CHECK (status IN ('ACTIVE', 'CONSUMED', 'RELEASED')),
    CONSTRAINT ck_reservations_resolved_at CHECK ((status = 'ACTIVE') = (resolved_at IS NULL))
);

CREATE TABLE order_status_history (
    id          uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id    uuid         NOT NULL REFERENCES orders (id) ON DELETE RESTRICT,
    from_status text,
    to_status   text         NOT NULL,
    changed_by  uuid         NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    changed_at  timestamptz  NOT NULL DEFAULT now(),
    reason      varchar(500),
    CONSTRAINT ck_history_from_status
        CHECK (from_status IS NULL OR from_status IN ('PENDING', 'PREPARING', 'READY')),
    CONSTRAINT ck_history_to_status
        CHECK (to_status IN ('PENDING', 'PREPARING', 'READY', 'CANCELLED')),
    -- only the creation entry has no previous status, and it always creates a PENDING order
    CONSTRAINT ck_history_creation CHECK ((from_status IS NULL) = (to_status = 'PENDING'))
);

CREATE TABLE stock_movements (
    id             uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    ingredient_id  uuid         NOT NULL REFERENCES inventory (ingredient_id) ON DELETE RESTRICT,
    order_id       uuid         REFERENCES orders (id) ON DELETE RESTRICT,
    reservation_id uuid,
    type           text         NOT NULL,
    quantity       numeric      NOT NULL,
    on_hand_after  numeric      NOT NULL,
    reserved_after numeric      NOT NULL,
    reason         text,
    note           varchar(500),
    performed_by   uuid         NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    created_at     timestamptz  NOT NULL DEFAULT now(),
    -- reservation, order and ingredient must describe the same reservation
    CONSTRAINT fk_stock_movements_reservation FOREIGN KEY (reservation_id, order_id, ingredient_id)
        REFERENCES reservations (id, order_id, ingredient_id) ON DELETE RESTRICT,
    CONSTRAINT ck_stock_movements_type CHECK (type IN ('RESERVE', 'RELEASE', 'CONSUME', 'ADJUSTMENT')),
    CONSTRAINT ck_stock_movements_sign CHECK (
        (type = 'RESERVE' AND quantity > 0)
        OR (type IN ('RELEASE', 'CONSUME') AND quantity < 0)
        OR (type = 'ADJUSTMENT' AND quantity <> 0)
    ),
    CONSTRAINT ck_stock_movements_after CHECK (reserved_after >= 0 AND on_hand_after >= reserved_after),
    CONSTRAINT ck_stock_movements_order_link CHECK (
        (type <> 'ADJUSTMENT' AND order_id IS NOT NULL AND reservation_id IS NOT NULL)
        OR (type = 'ADJUSTMENT' AND reservation_id IS NULL)
    ),
    CONSTRAINT ck_stock_movements_reason CHECK (
        (type = 'ADJUSTMENT' AND reason IS NOT NULL AND reason IN ('INITIAL_STOCK', 'PURCHASE_RECEIVED',
            'PHYSICAL_COUNT_CORRECTION', 'WASTE', 'LATE_CANCELLATION_CORRECTION', 'OTHER'))
        OR (type <> 'ADJUSTMENT' AND reason IS NULL)
    )
);

CREATE TABLE audit_logs (
    id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    action          text        NOT NULL,
    actor_id        uuid        NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    entity_type     text        NOT NULL,
    entity_id       uuid        NOT NULL,
    previous_status text,
    reason          text,
    details         jsonb       NOT NULL DEFAULT '{}'::jsonb,
    occurred_at     timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_audit_logs_action CHECK (action IN (
        'ORDER_CANCELLED', 'ORDER_LATE_CANCELLED', 'STOCK_ADJUSTED', 'RECIPE_UPDATED',
        'USER_PERMISSIONS_CHANGED', 'INGREDIENT_DEACTIVATED', 'INGREDIENT_REACTIVATED')),
    CONSTRAINT ck_audit_logs_entity_type CHECK (entity_type IN ('ORDER', 'INGREDIENT', 'MENU_ITEM', 'USER')),
    CONSTRAINT ck_audit_logs_previous_status
        CHECK (previous_status IS NULL OR previous_status IN ('PENDING', 'PREPARING', 'READY', 'CANCELLED')),
    CONSTRAINT ck_audit_logs_details CHECK (jsonb_typeof(details) = 'object')
);

CREATE TABLE idempotency_records (
    user_id          uuid        NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    operation_scope  text        NOT NULL,
    idempotency_key  text        NOT NULL,
    request_hash     bytea       NOT NULL,
    state            text        NOT NULL,
    response_status  smallint,
    response_body    jsonb,
    response_headers jsonb,
    created_at       timestamptz NOT NULL DEFAULT now(),
    completed_at     timestamptz,
    CONSTRAINT pk_idempotency_records PRIMARY KEY (user_id, operation_scope, idempotency_key),
    CONSTRAINT ck_idempotency_key_length CHECK (char_length(idempotency_key) BETWEEN 8 AND 64),
    CONSTRAINT ck_idempotency_state CHECK (state IN ('IN_PROGRESS', 'COMPLETED')),
    CONSTRAINT ck_idempotency_completed CHECK (
        (state = 'COMPLETED' AND response_status IS NOT NULL AND completed_at IS NOT NULL)
        OR (state = 'IN_PROGRESS' AND response_status IS NULL AND completed_at IS NULL)
    )
);

-- Partial unique indexes (business rules)
CREATE UNIQUE INDEX uq_recipes_one_current
    ON recipes (menu_item_id) WHERE is_current;
CREATE UNIQUE INDEX uq_stock_movements_one_consume
    ON stock_movements (reservation_id) WHERE type = 'CONSUME';
-- uq_ingredients_name_lower and uq_stock_movements_one_initial_stock: see "Later migrations"

-- Query and foreign-key indexes
CREATE INDEX ix_orders_status_created_at        ON orders (status, created_at);
CREATE INDEX ix_orders_created_by               ON orders (created_by);
CREATE INDEX ix_order_items_order_id            ON order_items (order_id);
CREATE INDEX ix_order_items_recipe              ON order_items (menu_item_id, recipe_version);
CREATE INDEX ix_reservations_order_id           ON reservations (order_id);
CREATE INDEX ix_reservations_active_ingredient  ON reservations (ingredient_id) WHERE status = 'ACTIVE';
CREATE INDEX ix_recipe_lines_ingredient_id      ON recipe_lines (ingredient_id);
CREATE INDEX ix_stock_movements_ingredient_time ON stock_movements (ingredient_id, created_at);
CREATE INDEX ix_stock_movements_order_id        ON stock_movements (order_id);
CREATE INDEX ix_stock_movements_reservation     ON stock_movements (reservation_id, order_id, ingredient_id);
CREATE INDEX ix_order_status_history_order_time ON order_status_history (order_id, changed_at);
CREATE INDEX ix_audit_logs_occurred_at          ON audit_logs (occurred_at);
CREATE INDEX ix_audit_logs_entity_id            ON audit_logs (entity_id);
CREATE INDEX ix_idempotency_records_created_at  ON idempotency_records (created_at);
```

### Later migrations

The block above is the DDL of the initial migration `202612011200_initial_schema` and stays as it was
applied. Each later migration adds a block here, in the order the migrations run, and the block starts
with the migration's name. Unit tests compare every block with its migration file.

```sql
-- 202612031730_ingredient_name_and_initial_stock_indexes (S3-15 follow-up, #143)

-- Ingredient names are unique regardless of letter case, inactive ingredients included (CR3-17).
ALTER TABLE ingredients DROP CONSTRAINT uq_ingredients_name;
CREATE UNIQUE INDEX uq_ingredients_name_lower
    ON ingredients (lower(name));

-- At most one INITIAL_STOCK adjustment per ingredient (CR3-25b).
CREATE UNIQUE INDEX uq_stock_movements_one_initial_stock
    ON stock_movements (ingredient_id) WHERE reason = 'INITIAL_STOCK';
```

Its down migration drops both indexes and adds `uq_ingredients_name UNIQUE (name)` back. Up fails, and
changes nothing, if two existing names differ only in letter case or an ingredient already has two
`INITIAL_STOCK` adjustments.

```sql
-- 202612040640_order_items_line_no (S3-16, #145)

-- Position of the item in the POST /orders request, starting at 1.
ALTER TABLE order_items ADD COLUMN line_no smallint;
UPDATE order_items
    SET line_no = numbered.line_no
    FROM (SELECT id, row_number() OVER (PARTITION BY order_id ORDER BY id) AS line_no
          FROM order_items) AS numbered
    WHERE order_items.id = numbered.id;
ALTER TABLE order_items ALTER COLUMN line_no SET NOT NULL;
ALTER TABLE order_items ADD CONSTRAINT uq_order_items_order_id_line_no UNIQUE (order_id, line_no);
ALTER TABLE order_items ADD CONSTRAINT ck_order_items_line_no CHECK (line_no >= 1);
```

Existing rows are numbered 1..n within each order, in `id` order, before the column becomes
`NOT NULL`. Its down migration drops `ck_order_items_line_no`, then `uq_order_items_order_id_line_no`,
then the column, and keeps every row.

```sql
-- 202612161300_audit_logs_user_status_changed (S4-16, #283)

-- PUT /users/{userId} audits a change of a staff account's active status (contract 0.5.0).
ALTER TABLE audit_logs DROP CONSTRAINT ck_audit_logs_action;
ALTER TABLE audit_logs ADD CONSTRAINT ck_audit_logs_action CHECK (action IN (
        'ORDER_CANCELLED', 'ORDER_LATE_CANCELLED', 'STOCK_ADJUSTED', 'RECIPE_UPDATED',
        'USER_PERMISSIONS_CHANGED', 'USER_STATUS_CHANGED', 'INGREDIENT_DEACTIVATED', 'INGREDIENT_REACTIVATED'));
```

The new list keeps every earlier action, so existing rows pass the check. Its down migration adds the
list of the initial schema back; because audit entries are never deleted, it fails, and changes
nothing, while a `USER_STATUS_CHANGED` entry exists.

```sql
-- 202612161400_stock_movements_unit_snapshot (S4-31, #272)

-- Unit of the movement's quantities at the time of the movement (contract 0.5.0, StockMovement.unit).
ALTER TABLE stock_movements ADD COLUMN unit_snapshot text;
UPDATE stock_movements
    SET unit_snapshot = ingredients.unit
    FROM ingredients
    WHERE ingredients.id = stock_movements.ingredient_id;
ALTER TABLE stock_movements ALTER COLUMN unit_snapshot SET NOT NULL;
ALTER TABLE stock_movements ADD CONSTRAINT ck_stock_movements_unit CHECK (unit_snapshot IN ('g', 'ml', 'piece'));
```

Compatibility: existing movements have no recorded unit, so they get the unit the ingredient has when
the migration runs. No row is removed and no quantity changes. New movements of an order copy
`reservations.unit_snapshot`; an adjustment reads `ingredients.unit` after it has locked the stock row,
which a unit change locks too. The down migration drops `ck_stock_movements_unit` and then the column.

## 6. Database rules and service rules

| Rule | Enforced by | How |
|---|---|---|
| `available = on_hand - reserved`, never negative | Database | Generated column; `ck_inventory_on_hand`, `ck_inventory_reserved` |
| Quantities, prices and thresholds in range | Database | `CHECK` constraints mirroring the OpenAPI limits |
| Valid statuses, roles, units, reasons, audit actions | Database | `CHECK ... IN (...)` lists |
| At most one current recipe version per menu item | Database | `uq_recipes_one_current` |
| A reservation belongs to the order of its item | Database | `fk_reservations_order_item` |
| A movement's reservation, order and ingredient agree | Database | `fk_stock_movements_reservation` |
| A reservation is consumed at most once | Database | `uq_stock_movements_one_consume` |
| Ingredient names unique regardless of letter case, inactive ones included | Database | `uq_ingredients_name_lower` (CR3-17) |
| At most one `INITIAL_STOCK` adjustment per ingredient | Database | `uq_stock_movements_one_initial_stock`; the adjustment service checks first, under the stock row lock (CR3-25b) |
| Cancellation data complete; late cancellation has a reason | Database | `ck_orders_cancellation`, `ck_orders_late_flag`, `ck_orders_late_reason` |
| `reserved = SUM(quantity) of ACTIVE reservations` | Service | Updated in the same transaction as the reservation change (cross-table rule) |
| Legal status transitions and who may perform them | Service | Status checked under `SELECT ... FOR UPDATE`; role and permissions read from `users` and `user_permissions` on every request (S4-16, #283) |
| At least one active manager; a manager cannot deactivate their own account | Service | `PUT /users/{userId}` with `active: false` locks the active managers in `id` order (`FOR UPDATE`), then the target user, in one transaction; other requests lock only the target user (S4-16, #283) |
| A recipe has at least one line; an order has at least one item | Service | Checked inside the creating transaction |
| New recipe versions use only active ingredients | Service | `422 INGREDIENT_INACTIVE` |
| Inactive menu items and recipes with inactive ingredients are not orderable | Service | `422 MENU_ITEM_UNAVAILABLE` |
| Ingredient and its stock row are created together | Service | One transaction (section 7) |
| Idempotency records are kept for at least 24 hours | Service | Hourly cleanup on `created_at` by the database clock (section 4) |

## 7. Transaction outlines

Every outline runs in one transaction. Stock rows are always locked in ascending `ingredient_id`
order to avoid deadlocks (ADR-004). A deadlock or serialization failure retries the whole
transaction.

**Create ingredient (`POST /ingredients`)**
1. `INSERT INTO ingredients` (`active = true`).
2. `INSERT INTO inventory (ingredient_id)`; `on_hand` and `reserved` start at their default `0`.
3. The opening stock is a separate request: the stock adjustment below with reason `INITIAL_STOCK`
   (SRS FR-02, backlog US-02 AC 1, consistency review CR-01).

**Create order (`POST /orders`, WAITER)** – `OrdersService.createOrder` (S3-16). The steps run in this
order; the first failure rolls everything back, the key claim included, so a failed request stores
nothing.
1. Claim the idempotency key (`INSERT ... ON CONFLICT DO NOTHING`). A request with the same key in
   another open transaction waits here until that transaction ends. If a record exists: same body →
   its saved response (`Idempotent-Replayed: true`) and no other statement; other body →
   `422 IDEMPOTENCY_KEY_REUSED`.
2. Lock the ordered menu items: `SELECT ... FROM menu_items WHERE id IN (...) ORDER BY id FOR SHARE`
   (`CatalogService.lockMenuItemsForOrder`). Unknown or archived → `422 MENU_ITEM_UNAVAILABLE`. Archiving
   (an `UPDATE` of the row) and a recipe change (`FOR UPDATE` on the row) conflict with `FOR SHARE`, so
   they wait for the order, and the current recipe version cannot change during the transaction.
3. Read the current recipe versions and lines (`RecipesService.getCurrentRecipesForOrder`, no lock).
   No current recipe → `422 MENU_ITEM_UNAVAILABLE`.
4. Lock the stock rows of every ingredient: `SELECT ... FROM inventory WHERE ingredient_id IN (...)
   ORDER BY ingredient_id FOR UPDATE` (`InventoryService.lockStockRows`). A missing stock row breaks
   an invariant: `500`.
5. Read name, unit and `active` of the ingredients without a lock
   (`IngredientsService.getIngredientsForOrder`). An inactive ingredient in a current recipe →
   `422 MENU_ITEM_UNAVAILABLE`.
6. Demand per ingredient = Σ recipe quantity × ordered quantity over all items (the same menu item may
   appear in several items), compared with the locked `available`, both in `numeric`. Any shortage →
   `409 INSUFFICIENT_STOCK` with every short ingredient in `shortages[]`.
7. Insert `orders` (`PENDING`, `total_price` = Σ price × quantity in `numeric`), `order_items` (`line_no`
   1…n in request order; name, price and recipe version as snapshots) and the first
   `order_status_history` row (`NULL → PENDING`).
8. `ReservationsService.reserveForOrder`: one `ACTIVE` reservation per order item and ingredient, one
   `RESERVE` movement each (`on_hand_after = on_hand`, `reserved_after` = the running total of the
   ingredient in `line_no` order), `inventory.reserved` increased; `on_hand` unchanged.
9. Read the order back with the queries of `GET /orders/{orderId}`, save it in `idempotency_records`
   (`COMPLETED`, `201`, `Location`) and commit.

Lock order of order creation: `menu_items` (`FOR SHARE`, ascending id) → `inventory` (`FOR UPDATE`,
ascending `ingredient_id`). `ingredients` rows are not locked (S3-16 decision K4). The contract lets
`PENDING` orders created before a deactivation continue, so an order that read an ingredient as active
may commit after a concurrent deactivation as if it had come first; a lock would only make the two
wait for each other without changing an outcome the contract allows. The foreign key from `reservations` takes `FOR KEY SHARE` on the
ingredient row, which conflicts only with key changes and deletes (none happen, ADR-008), not with
`UPDATE ingredients SET active = false`.

**Change the status of an order (`PATCH /orders/{orderId}/status`)** – `OrderStatusService.updateStatus`
(S3-17, #146; S3-18, #147). One transaction for every target. The checks follow the contract's error
precedence, and the first failure rolls everything back, the key claim included, so a failed request
writes nothing (no history row, movement, audit entry or key record).
1. Only when an `Idempotency-Key` is sent: claim it in scope `PATCH /orders/{orderId}/status` (the
   order id in lower case) with the hash of the body, as in order creation step 1. Same key and body →
   the saved `200` response (`Idempotent-Replayed: true`) and no other statement; other body →
   `422 IDEMPOTENCY_KEY_REUSED`. Without the header nothing is claimed or saved.
2. `SELECT id, order_number, status FROM orders WHERE id = $1 FOR UPDATE`. No row →
   `404 RESOURCE_NOT_FOUND`.
3. Under the order lock, in this order: the role may never request the target (a CHEF asking for
   `CANCELLED`, a WAITER or MANAGER asking for `PREPARING` or `READY`) → `403 FORBIDDEN`; the current
   status does not allow the transition (also a repeat without the matching key) →
   `409 INVALID_STATUS_TRANSITION`; a late cancellation by a WAITER without `ORDER_LATE_CANCEL` (read
   from the token, ADR-006) → `403 LATE_CANCEL_NOT_PERMITTED`; a late cancellation without a reason →
   `422 CANCELLATION_REASON_REQUIRED`.
4. The stock effect of the target (below), in `ReservationsService`.
5. `UPDATE orders SET status, updated_at = <time>, <target columns> WHERE id = $1 AND status = <from>`
   (exactly one row) and one `order_status_history` row (`from → to`, `changed_by`, the reason if sent).
6. A cancellation writes its audit entry with `AuditService.record` in the same transaction.
7. Read the order back with the queries of `GET /orders/{orderId}`; with a key, save it
   (`COMPLETED`, `200`, no headers); commit.

`<time>` is one `clock_timestamp()` value, read after the order lock and before step 4. The times of
`orders`, `order_status_history`, `reservations` and `stock_movements` that a transition writes
(`updated_at`, `preparation_started_at`, `ready_at`, `cancelled_at`, `changed_at`, `resolved_at`, the
movements' `created_at`) are that value, so the history follows the order in which requests take the
lock. The audit `occurred_at` stays the transaction's `now()`.

| Target | From | Roles | Stock effect (step 4) | Target columns (step 5) | Audit (step 6) |
|---|---|---|---|---|---|
| `PREPARING` | `PENDING` | CHEF | `consumeForOrder` | `preparation_started_at` | – |
| `READY` | `PREPARING` | CHEF | none | `ready_at` | – |
| `CANCELLED` | `PENDING` | WAITER, MANAGER | `releaseForOrder` | cancellation columns, `late_cancellation = false`, reason if sent | `ORDER_CANCELLED` |
| `CANCELLED` | `PREPARING`, `READY` | MANAGER, WAITER with `ORDER_LATE_CANCEL` | none: consumed stock is not restored and reservations stay `CONSUMED` | cancellation columns, `late_cancellation = true`, reason required | `ORDER_LATE_CANCELLED` |

The cancellation columns are `cancelled_by` (the caller), `cancelled_at`, `cancel_reason`,
`previous_status` (the status before) and `late_cancellation`, as `ck_orders_cancellation`,
`ck_orders_late_flag` and `ck_orders_late_reason` require. The audit entry records the caller, the
previous status and the reason (if any); `details` stays empty.

**Consume or release the reservations of an order** – `ReservationsService.consumeForOrder`
(`PREPARING`) and `releaseForOrder` (`PENDING` cancellation), called under the order lock of step 2:
1. Lock the stock rows of the order's `ACTIVE` reservations: `SELECT … FROM inventory WHERE
   ingredient_id IN (SELECT ingredient_id FROM reservations WHERE order_id = $1 AND status = 'ACTIVE')
   ORDER BY ingredient_id FOR UPDATE OF inventory`.
2. `UPDATE reservations SET status = 'CONSUMED'` (or `'RELEASED'`), `resolved_at = <time>` (the `<time>` of
   step 5) for every `ACTIVE` reservation of the order. A `PENDING` order without one breaks an invariant: `500`.
3. One movement per reservation: `CONSUME` with `quantity = -q`, `on_hand_after = on_hand - running
   total`, `reserved_after = reserved - running total`; or `RELEASE` with `quantity = -q`,
   `on_hand_after = on_hand`, `reserved_after = reserved - running total`. The running total is the
   sum of this order's reservations of the ingredient in `order_items.line_no` order, in `numeric`. Each movement's
   `created_at` is the same `<time>`.
4. `UPDATE inventory`: `CONSUME` lowers `on_hand` and `reserved` by the total of each ingredient, so
   `available` does not change again; `RELEASE` lowers only `reserved`, so `available` grows.

A repeated `PREPARING` finds the order no longer `PENDING` (step 3, `409`) or replays the saved
response (step 1); either way no reservation is `ACTIVE` and nothing is consumed twice.
`uq_stock_movements_one_consume` would reject a second `CONSUME` of a reservation anyway.

**Lock order of status changes (S3-17 decision K13)** – `orders` row `FOR UPDATE` → `inventory` rows
`FOR UPDATE` in ascending `ingredient_id`. The reservations of the order are read and changed only
under the order lock. Order creation (`menu_items` `FOR SHARE` → `inventory` `FOR UPDATE`) and the
stock adjustment (`inventory` `FOR UPDATE`) never lock an `orders` row after an `inventory` row, and
every path locks `inventory` rows in the same ascending order, so no cycle of waits is possible
between them. Tested on PostgreSQL with a status change, a stock adjustment and a new order on the
same stock rows at once (`orders-status.integration.spec.ts`, test 5).

**Stock adjustment (`POST /inventory/adjustments`, MANAGER)** – lock the stock row; reject with
`409 NEGATIVE_AVAILABLE_STOCK` if the new `on_hand` would be below `reserved`; update `on_hand`;
`ADJUSTMENT` movement; `STOCK_ADJUSTED` audit entry.

**Deactivate ingredient (`DELETE /ingredients/{id}`, MANAGER)** – `UPDATE ingredients SET active = false`;
`INGREDIENT_DEACTIVATED` audit entry. No other row changes; existing `ACTIVE` reservations continue.

## 8. Indexes

| Index | Serves |
|---|---|
| `ix_orders_status_created_at` | Kitchen board `GET /orders?status=PENDING&status=PREPARING&sort=createdAt` (CR3-06), order lists |
| `ix_reservations_active_ingredient` | Finding active reservations of an ingredient |
| `ix_recipe_lines_ingredient_id` | `GET /recipes?ingredientId=…`; recipes affected by a deactivation |
| `ix_stock_movements_ingredient_time` | `GET /inventory/movements?ingredientId=…` newest first |
| `ix_order_status_history_order_time` | `Order.statusHistory` |
| `ix_audit_logs_occurred_at`, `ix_audit_logs_entity_id` | `GET /audit-logs` by time and entity |
| `ix_idempotency_records_created_at` | 24-hour cleanup job |
| `uq_ingredients_name_lower` | Name check that ignores letter case (`lower(name) = lower($1)`) |
| Other `ix_*` | Foreign-key columns; PostgreSQL does not index referencing columns automatically |

## 9. API to column mapping

Columns map one-to-one to the camelCase API fields (for example `on_hand` ↔ `onHand`), except:

| API field | Column |
|---|---|
| `Recipe.current` | `recipes.is_current` |
| `OrderItem.menuItemName` | `order_items.menu_item_name_snapshot` |
| `Reservation.ingredientName`, `Reservation.unit` | `reservations.ingredient_name_snapshot`, `reservations.unit_snapshot` |
| `Order.cancellation.previousStatus`, `.late`, `.reason`, `.cancelledBy`, `.cancelledAt` | `orders.previous_status`, `late_cancellation`, `cancel_reason`, `cancelled_by`, `cancelled_at` |
| `Order.statusHistory[]` | rows of `order_status_history` |
| `User.permissions[]` | rows of `user_permissions` |
| `InventoryItem.ingredientName`, `.unit`, `.lowStockThreshold`, `.ingredientActive` | joined from `ingredients` |
| `StockMovement.ingredientName` | joined from `ingredients` (current name) |
| `StockMovement.unit` | `stock_movements.unit_snapshot` |
| `InventoryItem.lowStock` | computed: `ingredients.active AND available <= low_stock_threshold` |
| `MenuItem.availablePortions` | computed from the current recipe and `inventory.available`; `0` if a line uses an inactive ingredient |
| `*.createdBy`, `*.performedBy`, `*.changedBy`, `actor` (`UserSummary`) | joined from `users` |

## 10. Validation and open points

**Checked in this document**
- Every table, column, key and constraint of the ER diagram (pages 1–3, PR #62 version) appears in the
  DDL, and every DDL foreign key points to an existing primary or unique key.
- `CHECK` lists match the enumerations in `api/openapi.yaml` v0.2.0.

**Run on PostgreSQL (review on PR #66, Emre Boz)**
- The DDL of section 5 was run on PostgreSQL 16.4 (PGlite) without errors: 14 tables, 83 constraints,
  36 indexes.
- The section 7 flows were run as plain SQL (11 steps), followed by 25 negative checks that try to
  break the rules above. 24 were rejected by the expected constraint; the one gap, an `ADJUSTMENT` row
  with `reason = NULL` passing `ck_stock_movements_reason`, is fixed by the `reason IS NOT NULL` term.

**Run in Sprint 3 (CI check `Backend build and test`, PostgreSQL 18 service container)**
- The DDL of section 5 is the first migration (S3-15, PR #157). `initial-schema.integration.spec.ts`
  applies it and finds the 83 constraints and 36 indexes above; unit tests check that each migration
  runs its sql block of section 5 unchanged.
- Row locks and parallel transactions are tested for stock adjustments (PR #162: two `INITIAL_STOCK`
  requests at the same time, two adjustments of the same stock), recipe changes (PR #161), the menu item
  locks for orders (PR #175) and the deadlock retry of `runInTransaction` (PR #185).
- Row locks and parallel transactions of the order flows of section 7 (ADR-004) are tested in #209
  (S3-16, `fd84aac`) and #210 (S3-17, S3-18, `1e96b9c`).

**Open points**

| Point | Owner |
|---|---|
| PostgreSQL version (ADR-011); the DDL needs 13 or later | Resolved – ADR-012 |
| Case-insensitive ingredient names (`UNIQUE (lower(name))`) instead of exact match | Resolved – CR3-17 decided in #158; `uq_ingredients_name_lower` (S3-15 follow-up) |
| At most one `INITIAL_STOCK` adjustment per ingredient | Resolved – CR3-25b decided in #158; `uq_stock_movements_one_initial_stock` (S3-15 follow-up) |
| ORM and migration tool; migrations run when the `api` container starts (S2-27, PR #37) | Resolved – ADR-012 |

## Change log

| Version | Date | Author | Change |
|---|---|---|---|
| 0.1 | 2026-11-18 | Ayşe Dural | First schema document for S2-15, aligned with the ER diagram and API v0.2.0 (PR #62) |
| 0.2 | 2026-11-18 | Ayşe Dural | Ingredient creation starts at `on_hand = 0`; opening stock through a separate `INITIAL_STOCK` adjustment (consistency review CR-01, PR #68) |
| 0.3 | 2026-11-18 | Ayşe Dural | ORM and migration tool owner aligned with S2-27 (PR #37) |
| 0.4 | 2026-11-20 | Ayşe Dural | `ck_stock_movements_reason` rejects an `ADJUSTMENT` without a reason; section 10 records Emre's PostgreSQL run |
| 0.5 | 2026-12-01 | Ayşe Dural | S3-15 (#143): section 5 DDL applied unchanged as migration `202612011200_initial_schema.ts`; status Implemented; PostgreSQL 18 and the migration tool resolved by ADR-012; header refers to ADR-012 and API contract v0.2.1 (CR3-23); case-insensitive ingredient names wait for Burcu (CR3-17) |
| 0.6 | 2026-12-03 | Ayşe Dural | S3-15 follow-up (#143) for CR3-17 and CR3-25b, decided in #158: migration `202612031730_ingredient_name_and_initial_stock_indexes` replaces `uq_ingredients_name` with `uq_ingredients_name_lower` on `lower(name)` and adds `uq_stock_movements_one_initial_stock`; section 5 lists later migrations after the initial DDL; sections 4, 6, 8 and 10 updated; section 4 states how long idempotency records are kept (CR3-33) |
| 0.7 | 2026-12-04 | Ayşe Dural | S3-16 (#145): migration `202612040640_order_items_line_no` adds `order_items.line_no` (position of the item in the `POST /orders` request, from 1; existing rows numbered in `id` order) with `uq_order_items_order_id_line_no` and `ck_order_items_line_no`, for contract 0.4.0 (`Order.items` in request order); sections 4 and 5 updated; section 7 describes the order creation flow and its lock order (`menu_items` FOR SHARE → `inventory` FOR UPDATE, `ingredients` not locked) |
| 0.8 | 2026-12-07 | Ayşe Dural | S3-17 (#146) and S3-18 (#147): section 7 describes `PATCH /orders/{orderId}/status` (idempotency claim, order lock, the contract's error precedence, stock effect, cancellation columns, history row, audit entry), `ReservationsService.consumeForOrder` and `releaseForOrder`, and the lock order of status changes (decision K13: `orders` FOR UPDATE → `inventory` FOR UPDATE in ascending `ingredient_id`); no schema change |
| 0.9 | 2026-12-07 | Ayşe Dural | S3-19 (#148): header (both migrations, API contract v0.3.0, ER diagram drawn for v0.2.1), introduction and note describe the migrations instead of a proposed schema; section 8 names the kitchen query with `PENDING` and `PREPARING` (CR3-06); section 10 records the Sprint 3 test status |
| 0.10 | 2026-12-10 | Ayşe Dural | S3-19 phase 2: header refers to API contract v0.4.0 and the third migration; ER diagram pages 1–3 updated (`uq_ingredients_name_lower`, `uq_stock_movements_one_initial_stock`, `order_items.line_no`, lock order K4 and K13); section 10 records #209 and #210 as merged |
| 0.11 | 2026-12-16 | Ayşe Dural | S4-16 (#283): migration `202612161300_audit_logs_user_status_changed` adds `USER_STATUS_CHANGED` to `ck_audit_logs_action` (contract 0.5.0, `AuditAction`); section 6 reads roles and permissions from the database on every request and records the last-active-manager rule of `PUT /users/{userId}`; header lists the migration |
| 0.12 | 2026-12-16 | Emre Boz | S4-31 (#272): migration `202612161400_stock_movements_unit_snapshot` adds `stock_movements.unit_snapshot` with `ck_stock_movements_unit` (contract 0.5.0, `StockMovement.unit`); sections 4, 5 and 9 updated |
| 0.13 | 2026-12-20 | Ayşe Dural | S4-19 (#291): section 5 is titled "DDL (migrations)"; section 6 gives the lock order of `PUT /users/{userId}` as in the code (active managers in `id` order, then the target); header and introduction refer to API contract v0.5.0; ER diagram pages 2 and 3 updated to the five migrations (`stock_movements.unit_snapshot` with `ck_stock_movements_unit`, `USER_STATUS_CHANGED`, the remaining `CHECK` constraints and the index list); no schema change |
