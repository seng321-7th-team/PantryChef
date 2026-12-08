# Sprint 3 MVP smoke test

[S3-25 #199](https://github.com/seng321-7th-team/PantryChef/issues/199) · Owner Beyzanur Alpay · Reviewer Tuğçe Çevik

**Status: Pending.** The demo seed ([#151](https://github.com/seng321-7th-team/PantryChef/pull/151), [#215](https://github.com/seng321-7th-team/PantryChef/pull/215)), the `INITIAL_STOCK` endpoint ([#188](https://github.com/seng321-7th-team/PantryChef/pull/188)) and the catalog API ([#219](https://github.com/seng321-7th-team/PantryChef/pull/219)) are merged into `develop`. The full smoke run still needs [order creation #209](https://github.com/seng321-7th-team/PantryChef/pull/209), [status transitions #210](https://github.com/seng321-7th-team/PantryChef/pull/210) and [real UI integration #182](https://github.com/seng321-7th-team/PantryChef/issues/182).

## Setup

Use the candidate release SHA, PostgreSQL 18 and a fresh disposable Compose database. Follow steps 1–5 under [Run everything with Docker](../../README.md#run-everything-with-docker). Before the build in step 2, set `VITE_ORDERS_MODE=http` in `.env` so the web image is built against the real API. In step 4 run `docker compose exec api npm run seed`. Use separate role sessions, confirm `/v1/health` and `/v1/auth/me`, and verify that the UI sends requests to the real API. Use the Tomato Soup fixture consuming 300 g for the selected order. Keep the same order ID throughout.

## Execution record

| Action | Expected status and physical / reserved / available | Expected persisted evidence | Observed and evidence |
|---|---|---|---|
| MANAGER records 1,000 g via POST /v1/inventory/adjustments using INITIAL_STOCK. | No order, 1000 / 0 / 1000 g | One opening adjustment; inventory and movement agree. | Pending |
| WAITER submits soup in the UI with a fresh `Idempotency-Key`. Capture the `POST /v1/orders` body and key. | HTTP 201, PENDING, 1000 / 300 / 700 g | One order and one ACTIVE reservation. No consumption movement. | BLOCKED until the waiter can send the order through the real API. |
| As the same WAITER, retry `POST /v1/orders` with the exact same body and `Idempotency-Key`. | HTTP 201 with `Idempotent-Replayed: true` and the same order ID. PENDING, 1000 / 300 / 700 g. | Still exactly one order and one ACTIVE reservation. No additional stock movement. | Pending successful initial POST. |
| CHEF starts preparation. Capture the actual PATCH request and its idempotency key. | PREPARING, 700 / 0 / 700 g | Reservation CONSUMED. Exactly one consumption movement for the ingredient and one transition. | Pending |
| Replay the same successful PATCH, same actor, order, payload and key. If the UI omitted the optional key, record that and repeat as a separate API case using a fresh order with a keyed first PATCH. | Keyed replay returns original successful response and Idempotent-Replayed: true. Repeating from PREPARING without a matching saved request yields 409 INVALID_STATUS_TRANSITION. Stock stays 700 / 0 / 700 g. | No additional consumption, reservation mutation or status history row for the original order. | Pending |
| CHEF marks the original order ready; MANAGER refreshes inventory. | READY, 700 / 0 / 700 g | One READY transition; no additional consumption. | Pending |

Read back status through the real app and record balance and movement counts from authorized API responses or the isolated test DB. Retain sanitized timestamps and evidence for each row. Remove credentials and session tokens from screenshots and HTTP logs. Report Failed for any asserted mismatch and link its defect. An unreachable prerequisite is Blocked.

## Run metadata

- Candidate commit SHA and release tag: pending
- Date, tester, deployment URL or local configuration: pending
- Node, PostgreSQL, browser and OpenAPI versions: pending
- Test database / seed revision and order / ingredient IDs: pending
- CI run, sanitized screenshots and HTTP or SQL readback: pending
- Overall result and defect links: pending
