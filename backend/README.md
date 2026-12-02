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

A missing or invalid variable stops the API at startup with a message that names it.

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
| `npm test` | Jest unit tests (no database needed) |
| `npm run test:cov` | Jest with a coverage report in `coverage/`; fails if line coverage is under 50% (`coverageThreshold`, the CI gate of S3-27) |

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
  database/             DatabaseModule, DatabaseService, Kysely table types,
                        migrator.ts (loads and runs migrations)
  database/migrations/  migration files only (none yet; the schema arrives with S3-15)
  health/               GET /v1/health
  auth/ users/ catalog/ orders/ inventory/ audit/   ADR-002 modules (empty for now)
test/                   HTTP pipeline tests and test helpers
```

Modules talk to each other only through exported services and never write another module's
tables (ADR-002).

## Errors and validation

- Every error is RFC 9457 Problem Details (`application/problem+json`) with a `code` from the
  contract's `ErrorCode` list. Throw `ProblemException` with the exact code, for example
  `throw new ProblemException(409, ErrorCode.INVALID_STATUS_TRANSITION, 'Invalid status transition', { detail })`.
- Framework errors get a default code: 400 → `VALIDATION_FAILED`, 401 → `UNAUTHENTICATED`,
  403 → `FORBIDDEN`, 404 → `RESOURCE_NOT_FOUND`, 5xx → `INTERNAL_ERROR` (message hidden, logged
  with the `traceId` from the response).
- Request bodies, query strings and path parameters are validated with `class-validator` DTOs.
  Undeclared properties are removed (`whitelist`). Failures return `errors[]` (`field`, `message`):
  - body DTO errors: `422 VALIDATION_FAILED`;
  - query and path DTO errors: `400 VALIDATION_FAILED`.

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
- Table types live in `src/database/database.types.ts`. They are empty until S3-15 adds the
  schema, so the example above compiles only after that.

## Migrations

- Kysely's `Migrator` runs pending migrations when the API starts, before it opens its port
  (`MigrationRunner` in `src/database/migrator.ts`, called from `main.ts`). A failed migration is
  rolled back and stops the start-up. Applied migrations are recorded in the `kysely_migration`
  table.
- Files go in `src/database/migrations/` (nothing else belongs there) and are named
  `YYYYMMDDHHmm_short_description.ts`; Kysely runs them in name order. Each file exports
  `up(db: Kysely<any>)` and, where possible, `down`.
- With no migration files the API starts normally and logs that the schema is up to date.
- Migrations are loaded from the compiled `dist/database/migrations/` folder, so run
  `npm run build` (or `npm run start:dev`) after adding one. Every build empties `dist/` first
  (`deleteOutDir` in `nest-cli.json`), so a migration file removed from `src/` cannot run from an
  old build.
