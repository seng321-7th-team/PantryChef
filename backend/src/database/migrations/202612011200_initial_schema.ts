import { sql, type Kysely } from 'kysely';

/**
 * Initial PantryChef schema (S3-15, #143).
 *
 * The statements are the DDL of docs/architecture/database-schema.md §5, unchanged and in the
 * same order: 14 tables in foreign-key order, then the partial unique indexes and the query and
 * foreign-key indexes (§8). src/database/initial-schema.migration.spec.ts fails if this file and
 * the document drift apart.
 *
 * The Kysely Migrator runs up() and down() inside one transaction (PostgreSQL has transactional
 * DDL), so a failing statement leaves no partial schema behind.
 */

const CREATE_TABLES: readonly string[] = [
  `CREATE TABLE users (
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
)`,
  `CREATE TABLE user_permissions (
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    permission text NOT NULL,
    CONSTRAINT pk_user_permissions PRIMARY KEY (user_id, permission),
    CONSTRAINT ck_user_permissions_permission CHECK (permission IN ('ORDER_LATE_CANCEL'))
)`,
  `CREATE TABLE menu_items (
    id          uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    name        varchar(100)  NOT NULL,
    description varchar(500),
    price       numeric(12,2) NOT NULL,
    active      boolean       NOT NULL DEFAULT true,
    created_at  timestamptz   NOT NULL DEFAULT now(),
    updated_at  timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT ck_menu_items_name CHECK (char_length(name) >= 1),
    CONSTRAINT ck_menu_items_price CHECK (price >= 0)
)`,
  `CREATE TABLE ingredients (
    id                  uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    name                varchar(100) NOT NULL,
    unit                text         NOT NULL,
    low_stock_threshold numeric      NOT NULL,
    active              boolean      NOT NULL DEFAULT true,
    created_at          timestamptz  NOT NULL DEFAULT now(),
    updated_at          timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT uq_ingredients_name UNIQUE (name),
    CONSTRAINT ck_ingredients_name CHECK (char_length(name) >= 1),
    CONSTRAINT ck_ingredients_unit CHECK (unit IN ('g', 'ml', 'piece')),
    CONSTRAINT ck_ingredients_threshold CHECK (low_stock_threshold >= 0)
)`,
  `CREATE TABLE inventory (
    ingredient_id uuid        PRIMARY KEY REFERENCES ingredients (id) ON DELETE RESTRICT,
    on_hand       numeric     NOT NULL DEFAULT 0,
    reserved      numeric     NOT NULL DEFAULT 0,
    available     numeric     GENERATED ALWAYS AS (on_hand - reserved) STORED,
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_inventory_reserved CHECK (reserved >= 0),
    CONSTRAINT ck_inventory_on_hand CHECK (on_hand >= reserved)
)`,
  `CREATE TABLE recipes (
    menu_item_id uuid        NOT NULL REFERENCES menu_items (id) ON DELETE RESTRICT,
    version      integer     NOT NULL,
    is_current   boolean     NOT NULL,
    updated_by   uuid        NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    updated_at   timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT pk_recipes PRIMARY KEY (menu_item_id, version),
    CONSTRAINT ck_recipes_version CHECK (version >= 1)
)`,
  `CREATE TABLE recipe_lines (
    menu_item_id   uuid    NOT NULL,
    recipe_version integer NOT NULL,
    ingredient_id  uuid    NOT NULL REFERENCES ingredients (id) ON DELETE RESTRICT,
    quantity       numeric NOT NULL,
    CONSTRAINT pk_recipe_lines PRIMARY KEY (menu_item_id, recipe_version, ingredient_id),
    CONSTRAINT fk_recipe_lines_recipe FOREIGN KEY (menu_item_id, recipe_version)
        REFERENCES recipes (menu_item_id, version) ON DELETE RESTRICT,
    CONSTRAINT ck_recipe_lines_quantity CHECK (quantity > 0)
)`,
  `CREATE TABLE orders (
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
)`,
  `CREATE TABLE order_items (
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
)`,
  `CREATE TABLE reservations (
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
)`,
  `CREATE TABLE order_status_history (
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
)`,
  `CREATE TABLE stock_movements (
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
)`,
  `CREATE TABLE audit_logs (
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
)`,
  `CREATE TABLE idempotency_records (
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
)`,
];

const CREATE_INDEXES: readonly string[] = [
  // Partial unique indexes (business rules)
  `CREATE UNIQUE INDEX uq_recipes_one_current
    ON recipes (menu_item_id) WHERE is_current`,
  `CREATE UNIQUE INDEX uq_stock_movements_one_consume
    ON stock_movements (reservation_id) WHERE type = 'CONSUME'`,

  // Query and foreign-key indexes
  `CREATE INDEX ix_orders_status_created_at        ON orders (status, created_at)`,
  `CREATE INDEX ix_orders_created_by               ON orders (created_by)`,
  `CREATE INDEX ix_order_items_order_id            ON order_items (order_id)`,
  `CREATE INDEX ix_order_items_recipe              ON order_items (menu_item_id, recipe_version)`,
  `CREATE INDEX ix_reservations_order_id           ON reservations (order_id)`,
  `CREATE INDEX ix_reservations_active_ingredient  ON reservations (ingredient_id) WHERE status = 'ACTIVE'`,
  `CREATE INDEX ix_recipe_lines_ingredient_id      ON recipe_lines (ingredient_id)`,
  `CREATE INDEX ix_stock_movements_ingredient_time ON stock_movements (ingredient_id, created_at)`,
  `CREATE INDEX ix_stock_movements_order_id        ON stock_movements (order_id)`,
  `CREATE INDEX ix_stock_movements_reservation     ON stock_movements (reservation_id, order_id, ingredient_id)`,
  `CREATE INDEX ix_order_status_history_order_time ON order_status_history (order_id, changed_at)`,
  `CREATE INDEX ix_audit_logs_occurred_at          ON audit_logs (occurred_at)`,
  `CREATE INDEX ix_audit_logs_entity_id            ON audit_logs (entity_id)`,
  `CREATE INDEX ix_idempotency_records_created_at  ON idempotency_records (created_at)`,
];

/** Reverse foreign-key order: every table is dropped before the tables it references. */
const TABLES_IN_DROP_ORDER: readonly string[] = [
  'idempotency_records',
  'audit_logs',
  'stock_movements',
  'order_status_history',
  'reservations',
  'order_items',
  'orders',
  'recipe_lines',
  'recipes',
  'inventory',
  'ingredients',
  'menu_items',
  'user_permissions',
  'users',
];

// sql.raw() is safe here: every statement is a constant in this file, never request data.
async function run(db: Kysely<unknown>, statements: readonly string[]): Promise<void> {
  for (const statement of statements) {
    await sql.raw(statement).execute(db);
  }
}

export async function up(db: Kysely<unknown>): Promise<void> {
  await run(db, [...CREATE_TABLES, ...CREATE_INDEXES]);
}

/** Drops every table (and with it its indexes). Plain DROP TABLE, no CASCADE. */
export async function down(db: Kysely<unknown>): Promise<void> {
  await run(
    db,
    TABLES_IN_DROP_ORDER.map((table) => `DROP TABLE ${table}`),
  );
}
