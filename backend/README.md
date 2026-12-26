# PantryChef backend

NestJS + TypeScript REST API for PantryChef. It implements [`api/openapi.yaml`](../api/openapi.yaml)
under `/v1` as one process organised as a modular monolith (ADR-002). Data access uses
[Kysely](https://kysely.dev) over `pg`; versions and the reasons behind them are in
[ADR-012](../docs/architecture/architecture-decisions.md#adr-012-backend-versions-and-data-access).

## Requirements

| Tool | Version |
|---|---|
| Node.js | 26 (Active LTS), see `engines` in `package.json` |
| npm | 11 or later |
| PostgreSQL | 18 |

## Getting started

```bash
cd backend
npm ci
```

Configuration comes from environment variables. For local runs, put them in `backend/.env`
(ignored by git) or export them in your shell. The API reads `backend/.env` first and then the
repository root `.env` (the one `docker-compose.yml` uses); a variable already set in the shell or
in `backend/.env` wins.

| Variable | Required | Default | Example |
|---|---|---|---|
| `DATABASE_URL` | yes | – | `postgresql://pantrychef:change-me@localhost:5432/pantrychef` |
| `PORT` | no | `8080` | `8080` |
| `JWT_SECRET` | yes | – (no default) | a random value of at least 32 bytes, see below |
| `JWT_EXPIRES_IN_SECONDS` | no | `3600` | `900` (an integer from 1 to 3600, NFR-17) |
| `DEMO_SEED_PASSWORD` | only for the seed | – | 8-128 characters |
| `SEED_DEMO_DATA` | no | off; `true` in `docker-compose.yml` | `true` loads the demo data at startup when there are no users yet |

`DATABASE_URL`, `JWT_SECRET` and `DEMO_SEED_PASSWORD` can also come from a file: set
`DATABASE_URL_FILE`, `JWT_SECRET_FILE` or `DEMO_SEED_PASSWORD_FILE` to its path and leave the variable
empty. `docker-compose.yml` uses this for the values that its `setup` service writes.

A missing or invalid variable stops the API at startup with a message that names it.

`JWT_SECRET` signs and verifies the access tokens (HS256). It must be at least 32 bytes long
(measured in UTF-8 bytes after trimming), and there is no default or development key: without it,
or with a shorter value, the API does not start. The error names the variable and the rule, never
the value. Generate one per environment and keep it out of git:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Changing `JWT_SECRET` signs everyone out: tokens signed with the old value are rejected.

```bash
npm run start:dev   # watch mode
npm run build       # compile to dist/
npm start           # run dist/main.js
```

On startup the API applies pending database migrations and then listens on `PORT`.
`GET http://localhost:8080/v1/health` returns `200` with `"status": "UP"` when PostgreSQL is
reachable and `503` with `"status": "DOWN"` when it is not.

## Scripts

| Script | What it does |
|---|---|
| `npm run build` | Compiles `src/` to `dist/` with the Nest CLI |
| `npm start` | Runs the compiled API |
| `npm run start:dev` | Compiles and restarts on change |
| `npm run lint` | ESLint with type-aware `typescript-eslint` rules |
| `npm run typecheck` | Type-checks `src/` and `test/` without writing files (the build leaves out `test/` and Jest doesn't check types) |
| `npm test` | Jest unit tests (no database needed) |
| `npm run test:cov` | Jest with a coverage report in `coverage/`; fails if line coverage is under 50% (`coverageThreshold`, the CI gate of S3-27) |
| `npm run test:unit:cov` | Only the unit tests in `src/`, without the database and HTTP tests in `test/`; report in `coverage-unit/`, same 50% limit (S4-32) |
| `npm run test:integration` | Only the PostgreSQL tests in `test/integration/`, needs `TEST_DATABASE_URL` (without it every test is skipped); JUnit report in `test-report/integration-junit.xml` (S4-32) |

Jest runs with `--experimental-vm-modules` because NestJS 12 and Kysely are published as ES
modules, while this project compiles to CommonJS and loads them through Node's `require(esm)`.

## Structure

```
src/
  main.ts               bootstrap: config check, migrations, listen
  app.module.ts         imports every module below
  app.setup.ts          /v1 prefix, validation pipe, Problem Details filter
  config/               environment variable validation
  common/problem/       ErrorCode, ProblemException, global exception filter
  common/validation/    global ContractValidationPipe (body 422, query/path 400)
  common/pagination/    PageQueryDto (page, size), PageMeta and offset helpers for the *Page responses
  database/             DatabaseModule, DatabaseService, Kysely table types,
                        migrator.ts (loads and runs migrations)
  database/migrations/  migration files only (202612011200_initial_schema.ts: S3-15 schema)
  health/               GET /v1/health
  auth/                 POST /v1/auth/login, GET /v1/auth/me, global JWT and role guards,
                        password-hash.ts (scrypt)
  users/                UsersService: read-only staff accounts and permissions
  audit/                GET /v1/audit-logs; AuditService.record(): audit entry in the caller's transaction (S3-38)
  catalog/ingredients/  /v1/ingredients, IngredientsService: create, read, update, deactivate (S3-37A)
  catalog/menu-items/   POST and GET /v1/menu-items, MenuItemsService: create with recipe v1, read (S3-37A)
  catalog/recipes/      /v1/recipes, RecipesService: versioned recipes and availablePortions (S3-37B)
  inventory/            /v1/inventory, InventoryService: stock adjustments, stock rows, stock levels (S3-37B)
  orders/               GET /v1/orders, GET /v1/orders/{orderId}; OrderLookupModule for other modules
test/                   HTTP pipeline and start-up tests, test helpers
```

Modules talk to each other only through exported services and never write another module's
tables (ADR-002).

## Authentication

Every route needs `Authorization: Bearer <access token>` unless it is marked `@Public()`.
`POST /v1/auth/login` exchanges a username and password for a token (`TokenResponse`);
`GET /v1/auth/me` returns the token owner's current `User` profile. Two global guards run on every
matched route, in this order:

1. `JwtAuthGuard` verifies the token with HS256 only. A missing, malformed, expired or wrongly
   signed token, or one with unexpected claims, returns `401 UNAUTHENTICATED`. The token carries
   `sub` (user ID), `role` and `permissions`.
2. `RolesGuard` returns `403 FORBIDDEN` when the route has `@Roles(...)` and the caller's role is
   not listed. Without `@Roles`, any authenticated user passes.

Guards run before pipes, so a request without a valid token gets `401` even when its body is
invalid. An unknown route never reaches the guards and returns `404` with or without a token.
Every `401` carries `WWW-Authenticate: Bearer`, with `error="invalid_token"` when the request
sent a Bearer token that was rejected (RFC 6750); the Problem Details body is the same either way.

```ts
import { CurrentUser, Public, Roles } from '../auth/decorators';
import { canLateCancel, type AuthenticatedUser } from '../auth/authenticated-user';

@Controller('orders')
export class OrdersController {
  @Roles('WAITER')
  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() body: CreateOrderDto) { ... }
}
```

- `@Public()` opens a route or a whole controller (`security: []` in the contract), as on
  `GET /health` and `POST /auth/login`.
- `@Roles('MANAGER', ...)` on a method or controller; a method's list replaces its controller's.
- `@CurrentUser()` gives the `AuthenticatedUser` (`id`, `role`, `permissions`) from the token.
- `hasPermission(user, 'ORDER_LATE_CANCEL')` and `canLateCancel(user)` (MANAGER, or WAITER with
  `ORDER_LATE_CANCEL`) are in `auth/authenticated-user.ts`. Throwing `LATE_CANCEL_NOT_PERMITTED`
  is up to the order service.
- Role and permissions come from the token, so a change takes effect at the latest when the token
  expires (`JWT_EXPIRES_IN_SECONDS`). `GET /auth/me` reads the database and returns `401` for an
  account that no longer exists or is inactive.

Passwords are hashed with scrypt from `node:crypto` in `src/auth/password-hash.ts`, which has no
NestJS dependency (the seed script imports it):

- `hashPassword(password)` returns `$scrypt$ln=15,r=8,p=3$<salt>$<hash>` (N = 2^15, r = 8, p = 3,
  16-byte random salt, 64-byte key, standard base64 without padding). Store it in
  `users.password_hash`.
- `verifyPassword(password, stored)` reads the parameters from the stored string, compares in
  constant time and returns `false` (never throws) for a malformed or out-of-range value.
- A wrong password, an unknown username and an inactive account all return the same
  `401 INVALID_CREDENTIALS`; an unknown username is checked against a dummy hash so the response
  time does not reveal which usernames exist. Usernames are matched exactly.

## Errors and validation

- Every error is RFC 9457 Problem Details (`application/problem+json`) with a `code` from the
  contract's `ErrorCode` list (contract 0.3.0). Throw `ProblemException` with the exact code, for
  example
  `throw new ProblemException(409, ErrorCode.INVALID_STATUS_TRANSITION, 'Invalid status transition', { detail })`.
  Codes thrown this way are never replaced.
- Errors without their own code (framework and body-parser errors) get a default:

  | Status | Code |
  |---|---|
  | 400 (including malformed JSON) | `BAD_REQUEST` |
  | 401 | `UNAUTHENTICATED` |
  | 403 | `FORBIDDEN` |
  | 404 (for example an unknown route) and any other 4xx | `CLIENT_ERROR` |
  | 413 | `PAYLOAD_TOO_LARGE` |
  | 415 | `UNSUPPORTED_MEDIA_TYPE` |
  | 422 | `VALIDATION_FAILED` |
  | 429 | `RATE_LIMITED` |
  | 5xx | `INTERNAL_ERROR` (message hidden, logged with the `traceId` from the response) |

- An unreachable database returns `503 SERVICE_UNAVAILABLE` with `Retry-After: 5`, logged as a
  warning with the `traceId` (no stack trace). The filter recognises it only by the error `code`
  (`ECONNREFUSED`, `ENOTFOUND`, `ETIMEDOUT`, `ECONNRESET`, `EHOSTUNREACH`, `EAI_AGAIN`, SQLSTATE
  `57P01` to `57P03` and class `08`), also inside an `AggregateError`. When a transaction still
  fails after its ADR-004 retries, `throw serviceUnavailable()` from
  `common/problem/problem-details.ts`. `GET /health` keeps its own `503` with the `Health` body.
- Request bodies, query strings and path parameters are validated with `class-validator` DTOs.
  Failures return `errors[]` (`field`, `message`):
  - body DTOs accept only declared fields: an undeclared field is an error like any other, and
    every body failure is `422 VALIDATION_FAILED` (`field` is the JSON path, for example
    `items[0].quantity`);
  - query and path DTOs drop undeclared parameters silently; an invalid declared parameter is
    `400 VALIDATION_FAILED`.

## Data access with Kysely

Inject `DatabaseService` (import `DatabaseModule` in your module) and use `database.db`. Kysely
builds SQL from typed calls and sends every value as a bind parameter (`$1`, `$2`, …), so user
input is never concatenated into SQL. Stock changes follow ADR-004: one transaction, rows locked
with `SELECT … FOR UPDATE` in ascending `ingredient_id` order.

```ts
import { sql } from 'kysely';

await this.database.db.transaction().execute(async (trx) => {
  const stock = await trx
    .selectFrom('inventory')
    .select(['ingredient_id', 'available'])
    .where('ingredient_id', 'in', ingredientIds) // sent as $1, $2, ...
    .orderBy('ingredient_id') // stable lock order (ADR-004)
    .forUpdate()
    .execute();
  // check `available` per row; throw a ProblemException (409 INSUFFICIENT_STOCK) to roll back
  await trx
    .updateTable('inventory')
    .set((eb) => ({ reserved: eb('reserved', '+', quantity), updated_at: sql`now()` }))
    .where('ingredient_id', '=', ingredientId)
    .execute();
}); // commits here; any thrown error rolls the whole transaction back
```

- Everything inside the callback must use `trx`, not `database.db`; otherwise it runs outside
  the transaction.
- A service that is called inside another module's transaction takes the `trx` as a parameter
  (type `Transaction<Database>`), so both modules commit or roll back together.
- For SQL that the builder cannot express, use the `sql` template tag:
  `` sql`select ... where id = ${id}` `` still sends `id` as a parameter. Never pass request data to
  `sql.raw()` or `sql.lit()`.
- Table types live in `src/database/database.types.ts`, one interface per table of
  [`database-schema.md`](../docs/architecture/database-schema.md) §5. Update them in the same
  pull request as the migration that changes the table.

### Column names and value types

- Column names stay in `snake_case` in Kysely, exactly as in the database. Repositories return
  `snake_case` rows; each module's mapper turns a row into the API's `camelCase` shape
  (`database-schema.md` §9 lists the names that are not a plain rename, such as
  `is_current` → `current`).
- Kysely's `CamelCasePlugin` is **not** used. It would also rename the keys inside `jsonb` values
  (`audit_logs.details`, the stored responses in `idempotency_records`), so a replayed response
  could differ from the original, and raw `sql` queries would mix both spellings.
- `pg` returns these types as follows; the mapper converts them for the API:

  | PostgreSQL | Returned as | Example columns |
  |---|---|---|
  | `numeric`, `numeric(12,2)` | `string` (exact; no float rounding) | `inventory.on_hand`, `reserved`, `available`, `orders.total_price` |
  | `bigint` | `string` | `orders.order_number` |
  | `integer`, `smallint` | `number` | `recipes.version`, `order_items.quantity` |
  | `timestamptz` | `Date` | `created_at`, `updated_at` |
  | `jsonb` | parsed value | `audit_logs.details` |
  | `bytea` | `Buffer` | `idempotency_records.request_hash` |

  Inserts and updates accept a `number` or a `string` for `numeric` columns.
- `inventory.available` (stored generated column) and `orders.order_number` (identity) are
  read-only: their types reject them in `insertInto` and `updateTable`.

## Migrations

- Kysely's `Migrator` runs pending migrations when the API starts, before it opens its port
  (`MigrationRunner` in `src/database/migrator.ts`, called from `main.ts`). A failed migration is
  rolled back and stops the start-up. Applied migrations are recorded in the `kysely_migration`
  table.
- Files go in `src/database/migrations/` (nothing else belongs there) and are named
  `YYYYMMDDHHmm_snake_case_description.ts`, with the timestamp in **UTC**, for example
  `202612011200_initial_schema.ts`. Kysely runs them in name order. Each file exports
  `up(db: Kysely<unknown>)` and, where possible, `down`.
- An applied migration is never edited, renamed or deleted; a correction is always a new
  migration.
- Kysely refuses a new migration whose name sorts before the last applied one. Before merging,
  make sure your migration's timestamp is later than the newest file on `develop`; if it is not,
  rename your (still unmerged) file.
- `202612011200_initial_schema.ts` holds the first DDL block of `database-schema.md` §5
  unchanged; `src/database/initial-schema.migration.spec.ts` fails if the two drift apart. Each
  later migration has its own block under "Later migrations" in §5, starting with the migration's
  name, and its own spec that compares the two (for example
  `src/database/ingredient-name-and-initial-stock-indexes.migration.spec.ts`).
- With no migration files the API starts normally and logs that the schema is up to date.
- Migrations are loaded from the compiled `dist/database/migrations/` folder, so run
  `npm run build` (or `npm run start:dev`) after adding one. Every build empties `dist/` first
  (`deleteOutDir` in `nest-cli.json`), so a migration file removed from `src/` cannot run from an
  old build.

### Checking migrations on PostgreSQL (up and down)

`test/integration/initial-schema.integration.spec.ts` applies the initial migration to a real
PostgreSQL 18 server, checks the 14 tables, the 83 constraints and 36 indexes, the
`ON DELETE RESTRICT` foreign keys and the critical rules (`inventory` checks and the read-only
`available` column, one current recipe version, the `ADJUSTMENT` reason rule), then migrates
everything down and checks that no table is left.

`test/integration/ingredient-name-and-initial-stock.integration.spec.ts` applies the migrations
up to `202612031730_ingredient_name_and_initial_stock_indexes` and checks its rules: ingredient
names unique regardless of letter case (inactive ones included) and one `INITIAL_STOCK` movement
per ingredient. It then migrates it down, checks that up fails without changes on names that
differ only in letter case, migrates it up again on the existing rows, and finally migrates
everything down.

They run only when `TEST_DATABASE_URL` is set; otherwise `npm test` reports them as skipped. Each
test creates its own schema (`pantrychef_it_<pid>_<time>`, `pantrychef_it_followup_<pid>_<time>`),
works only inside it and drops it at the end, so it never touches other objects in that database.
The user needs the `CREATE` privilege on the database.

Test files run in parallel, and the Kysely Migrator reads the table list of the whole database,
which fails while another file drops its schema. So every Migrator call and every `DROP SCHEMA`
in these tests runs under `withSchemaLock` (`test/support/schema-lock.ts`), and
`test/support/integration-schema.ts` does the same for the other database tests (for example
`test/integration/orders-read.integration.spec.ts`).

```bash
# bash
TEST_DATABASE_URL=postgresql://pantrychef:change-me-local-only@localhost:5432/pantrychef npm run test:integration
```

```powershell
# PowerShell
$env:TEST_DATABASE_URL = 'postgresql://pantrychef:change-me-local-only@localhost:5432/pantrychef'; npm run test:integration
```

CI (S3-26, #159) and the integration tests of S3-22 can run the same file against a PostgreSQL
service container by setting `TEST_DATABASE_URL`.

For a new database suite, use `test/support/test-database.ts`: `describeWithDatabase` skips the
suite without `TEST_DATABASE_URL`, and `createTestDatabase(label)` gives it its own migrated schema
`pantrychef_run_<run>_<label>` (use a label no other suite uses). Jest drops the schemas of the run
after the last suite (`test/support/global-teardown.ts`), so suites can run in parallel. The
`pantrychef_run_` prefix keeps that cleanup away from the `pantrychef_it_` schemas above. `test/support/fixtures.ts` has
small insert helpers for test data. `test/integration/audit.integration.spec.ts` is an example.
