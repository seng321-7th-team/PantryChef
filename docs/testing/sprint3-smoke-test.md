# Sprint 3 MVP smoke test

[S3-25 #199](https://github.com/seng321-7th-team/PantryChef/issues/199) · Owner Beyzanur Alpay · Reviewer Tuğçe Çevik

**Result: PASS for the core MVP smoke on the tested revision.** The demo seed ([#151](https://github.com/seng321-7th-team/PantryChef/pull/151), [#215](https://github.com/seng321-7th-team/PantryChef/pull/215)), [opening stock #188](https://github.com/seng321-7th-team/PantryChef/pull/188), [catalog #219](https://github.com/seng321-7th-team/PantryChef/pull/219), [order creation #209](https://github.com/seng321-7th-team/PantryChef/pull/209), [status transitions #210](https://github.com/seng321-7th-team/PantryChef/pull/210) and [waiter UI wiring #227](https://github.com/seng321-7th-team/PantryChef/pull/227) were available for this run.

## Setup and run metadata

- Execution date and tester: 11 December 2026, Beyzanur Alpay.
- Tested develop revision: [5057a54e1b8c8761fd7260ea8619083e3184a7d4](https://github.com/seng321-7th-team/PantryChef/commit/5057a54e1b8c8761fd7260ea8619083e3184a7d4), identified from the original GitHub ZIP archive with `unzip -z`. The checkout used the archive. [Develop CI for the tested revision](https://github.com/seng321-7th-team/PantryChef/actions/runs/48776717483).
- Environment: macOS, Safari, Docker Desktop, Docker Compose v5.8.1, PostgreSQL 18.7, HTTP order mode. Compose project: `pantrychef-smoke`.
- Reproduction: follow steps 1–5 under [Run everything with Docker](../../README.md#run-everything-with-docker), set `VITE_ORDERS_MODE=http` before building the web image and run `docker compose exec api npm run seed`. Use separate sessions for `demo_manager`, `demo_waiter` and `demo_chef`.
- API, DB and web services were healthy. `GET /v1/health` reported service and database `UP`. Seed and sign-in for all three roles succeeded.
- Order: `d2d42ff0-3589-409c-909e-8296f36f96e6`. One Tomato Soup, Table 1, recipe v1 (300 g Tomato per portion).

## Observed results

Stock is shown as physical / reserved / available, in grams.

| Step | Observed HTTP or UI result | PostgreSQL and stock readback | Result |
|---|---|---|---|
| Manager records `INITIAL_STOCK` | Tomato +1000 g recorded | `1000 / 0 / 1000`. One opening `ADJUSTMENT`. | PASS |
| Waiter submits the order from the UI | `POST /v1/orders` returned `201 Created` | One `PENDING` order and one `ACTIVE` reservation. `1000 / 300 / 700`. `ADJUSTMENT` and `RESERVE` movements. | PASS |
| Waiter repeats the POST with the same body and `Idempotency-Key` | `201 Created`, `Idempotent-Replayed: true`, same order ID | `1000 / 300 / 700`. Still one `PENDING` order and one `ACTIVE` reservation, with no extra movement. | PASS |
| Chef selects Start preparing | `PATCH` returned `200 OK` | One `PREPARING` order, one `CONSUMED` reservation and one `CONSUME` movement. `700 / 0 / 700`. | PASS |
| Repeat the Preparing PATCH with the same body and key | `200 OK`, `Idempotent-Replayed: true`, same order ID | `700 / 0 / 700`. No extra history row or consumption movement. | PASS |
| Chef selects Mark as ready | UI reached `READY` | One `READY` order and one `CONSUMED` reservation. `700 / 0 / 700`. No further deduction. | PASS |

## Final PostgreSQL readback

| Stock movement | Quantity (g) | On hand after (g) | Reserved after (g) |
|---|---:|---:|---:|
| ADJUSTMENT | +1000 | 1000 | 0 |
| RESERVE | 300 | 1000 | 300 |
| CONSUME | -300 | 700 | 0 |

| History status | Timestamp (UTC) |
|---|---|
| PENDING | 2026-12-11 12:24:08.214696 |
| PREPARING | 2026-12-11 12:41:35.076415 |
| READY | 2026-12-11 12:48:22.998949 |

The final history contained one entry for each status. The tester verified the run using UI screenshots, manual HTTP response checks and PostgreSQL query output. This document records the observed values. Screenshot files are not attached. The optional second `INITIAL_STOCK` rejection has no recorded result in this run. The smoke verdict applies to the tested develop revision above. PR documentation checks are tracked separately in [#203 Checks](https://github.com/seng321-7th-team/PantryChef/pull/203/checks).
