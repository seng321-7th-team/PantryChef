# PantryChef – User Flows

**Course:** BM321 – Software Engineering
**Sprint:** Sprint 2
**Task:** S2-30 – User-flow Diagrams
**Owner:** Tuğçe Çevik · **Reviewer:** Ayşe Dural
**Status:** Draft
**Sprint 3 update:** S3-36 ([#183](https://github.com/seng321-7th-team/PantryChef/issues/183)) adds two sections before U1: [the status on `develop` at `deeede2`](#sprint-3-status-at-deeede2) (12 Dec, API contract 0.4.0) and [the approved rules with the 4 Dec snapshot](#sprint-3-s3-36). The flows themselves are the Sprint 2 record.

Frame names (`scr-…`) are the Figma frame names listed in `docs/ui-ux/figma-links.md` (S2-33, merged into `develop` by [PR #71](https://github.com/seng321-7th-team/PantryChef/pull/71) on 20 Nov). Rules and error codes come from [`api/openapi.yaml`](../../api/openapi.yaml) (`develop`, version 0.2.0 since PR #62 was merged on 19 Nov; 0.2.1 since PR #91 on 20 Nov, wording only), the SRS and the refined backlog (merged in PR #54 and PR #55). Order flow: `PENDING` → `PREPARING` → `READY`. `CANCELLED` is terminal. There is no delivery feature.

Flows only cover what the 39 frames of the 20 Nov 2026 export show. Features that the User Stories require but the frames do not show are listed in `docs/ui-ux/ui-user-story-review.md` ([PR #50](https://github.com/seng321-7th-team/PantryChef/pull/50)) and are **not** drawn here.

## Flow list and Figma starting points

The numbers in this document (U1 to U12) are section numbers of this file. They are not the Figma flow numbers. The Figma flow starting points (13 in the 20 Nov export) are the ones in `docs/ui-ux/figma-links.md` ([PR #71](https://github.com/seng321-7th-team/PantryChef/pull/71)). The first nine Mermaid diagrams render on GitHub with their boxes, labels and arrows: U1, U1a, U2 and U5 to U8 checked on 18 November 2026 (unchanged since), U3 and U4 checked on 19 November 2026; result screenshots recorded. The U10 to U12 diagrams were added on 20 November 2026 and render on GitHub with their boxes, labels and arrows (checked at `81400e0` on 20 November 2026; result screenshots recorded). These checks cover diagram rendering only.

| Section | Flow | Figma flow starting point |
|---|---|---|
| U1 | Waiter creates an order | Flow 1 (login, role button Waiter) |
| U1a | Sign-in errors | Flow 1 starts at `scr-01-login`; `scr-01b` and `scr-01c` are drawn states (see U1a) |
| U2 | Waiter cancels, and late cancel | Flow 1 (login, role button Waiter), then Orders |
| U3 | Chef prepares an order | Flow 2 (`scr-03a-kitchen-board`), demo order #1042 |
| U4 | Chef: order already started, then Mark as ready | Flow 6: kitchen conflict (`scr-03d-kitchen-conflict`) |
| U5 | Manager manages inventory and creates an ingredient | Flow 3 (`scr-04a-inventory`) |
| U6 | Manager: ingredient lifecycle (edit, deactivate, reactivate) | Flow 9: ingredient lifecycle (`scr-04g-inventory-edit-ingredient`) |
| U7 | Manager cancels orders and reads the audit log | Flow 4 (`scr-05a-orders-and-audit`) |
| U8 | Manager edits a recipe | Flow 5 (`scr-06a-recipes`) |
| U9 | Common states | Flow 8: common states (`scr-07a-states`) |
| U10 | Manager inspects stock movements and reservations | Flow 11 - Inventory history (`scr-04j-stock-movements`) |
| U11 | Manager creates a menu item with its initial recipe | Flow 10 - New menu item and initial recipe (`scr-06c-new-menu-item`) |
| U12 | Manager grants or removes the late-cancel permission | Flow 12 - Staff late-cancel permissions (`scr-08a-staff-permissions`) |

Flow 7: duplicate ingredient (`scr-04f-new-ingredient-duplicate`) is part of U5. Flow 13 - New menu item: zero quantity error (`scr-06f-new-menu-item-validation`) is part of U11.

Some results are Figma variable states on the same frames, not separate frames (listed in `figma-links.md` section 2). The PDF and PNG exports show the start values only.

For the general demo, start at `scr-01-login` (Flow 1) and choose a role.

## Sprint 3 status at `deeede2`

The waiter's Orders screen and the answer to `IDEMPOTENCY_KEY_REUSED` changed after this check; see [Changes since this check](#changes-since-this-check-256).

Checked on 12 Dec 2026 against `develop` at [`deeede2`](https://github.com/seng321-7th-team/PantryChef/tree/deeede2c2982daa9e32e1f13f6b2f89091054e7e), API contract 0.4.0, including the menu item screens ([PR #238](https://github.com/seng321-7th-team/PantryChef/pull/238), merge commit [`e2d4453`](https://github.com/seng321-7th-team/PantryChef/commit/e2d4453f704dee43f7542d068483390784b9d029)), the waiter's cancel and late cancel ([PR #237](https://github.com/seng321-7th-team/PantryChef/pull/237), [`f21a210`](https://github.com/seng321-7th-team/PantryChef/commit/f21a210dced947ac03127645f01061450046cb01)), the stock adjustment checks ([PR #242](https://github.com/seng321-7th-team/PantryChef/pull/242), [`3343d3a`](https://github.com/seng321-7th-team/PantryChef/commit/3343d3a0993b136567ab95cf7213a46b2a342076)), the manager's "Active & today's orders" with Cancel and Late cancel ([PR #244](https://github.com/seng321-7th-team/PantryChef/pull/244), [`dbab6ae`](https://github.com/seng321-7th-team/PantryChef/commit/dbab6ae4fac8803fab2e7d9c3be5768a8df39653)) and the menu refresh and Retry unlock on New order ([PR #248](https://github.com/seng321-7th-team/PantryChef/pull/248), [`deeede2`](https://github.com/seng321-7th-team/PantryChef/commit/deeede2c2982daa9e32e1f13f6b2f89091054e7e)). The approved rules are in the [next section](#sprint-3-s3-36); frames for each screen are in [`figma-links.md`](figma-links.md#10-sprint-3-status-at-deeede2-s3-36). The user stories of each flow are named in the headings of the diagrams below.

The Figma frames remain the Sprint 2 design reference and are not redrawn; where the Sprint 3 flows differ, this section records it, and the approved requirements and business rules take precedence ([product owner decision, 11 Dec](https://github.com/seng321-7th-team/PantryChef/issues/183#issuecomment-7617361858)).

- **Built:** on `develop`, and calls the API in http mode.
- **Mock-only:** shows sample data in mock mode; not connected, or not offered, in http mode.
- **Planned:** in the MVP rules or the prototype, but not on `develop`.
- **Pending:** in an open pull request; not part of `develop`.
- **Out of scope:** not part of the Sprint 3 MVP.

| Flow | Built | Mock-only | Planned or pending |
|---|---|---|---|
| U1 Waiter creates an order | Menu (read again after an order answer), current order with optional table, Send to kitchen, Retry of an unclear send, My open orders | – | `422 IDEMPOTENCY_KEY_REUSED` on a Retry shown as "an order exists" (planned) |
| U1a Sign-in errors | Sign-in, wrong credentials, session restore and expiry, role routing | – | – |
| U2 Waiter cancels, and late cancel | Cancel and late cancel from My open orders ([`f21a210`](https://github.com/seng321-7th-team/PantryChef/commit/f21a210dced947ac03127645f01061450046cb01)) | Orders screen with disabled actions | – |
| U3, U4 Chef prepares an order | Kitchen board, Start preparing, Mark as ready, conflict message, Load more | – | – |
| U5 Inventory and new ingredient | Stock levels, filters, New ingredient, Adjust stock | – | – |
| U6 Ingredient lifecycle | Edit, deactivate, reactivate | – | – |
| U7 Manager cancels orders, audit log | Audit log; "Active & today's orders" with Cancel and Late cancel ([PR #244](https://github.com/seng321-7th-team/PantryChef/pull/244), [`dbab6ae`](https://github.com/seng321-7th-team/PantryChef/commit/dbab6ae4fac8803fab2e7d9c3be5768a8df39653)) | – | – |
| U8 Manager edits a recipe | Recipes, versions, publish a new version | – | – |
| U9 Common states | Loading, empty and error states on the connected screens | – | – |
| U10 Inventory history | Stock movements | – | Reservations and history filters (planned) |
| U11 New menu item | New menu item with its initial recipe; edit details, archive and restore ([`e2d4453`](https://github.com/seng321-7th-team/PantryChef/commit/e2d4453f704dee43f7542d068483390784b9d029)) | – | – |
| U12 Late-cancel permission | – | Sample screen | Out of scope ([#124](https://github.com/seng321-7th-team/PantryChef/issues/124#issuecomment-7323672147)) |

### Implemented behavior

These steps replace the prototype steps of the diagrams where they differ.

- **Sign-in (U1a).** In http mode the application asks for sign-in and opens the page the user asked for, if the role may see it, otherwise the role's start page. A `401` on a protected request, or token expiry, ends the session and returns to sign-in with "Your session has expired."; a `403` doesn't. Mock mode has no sign-in, only the demo role choice.
- **New order (U1).** The waiter adds dishes up to the portions available, optionally types a table (at most 20 characters) and sends. On success the screen shows the order number. A rejected first send (for example not enough stock, with the shortages) leaves the draft editable. When the result is unclear, the draft is locked and Retry sends the same body and `Idempotency-Key` for 10 minutes; starting a new order needs a duplicate warning. Signing out meanwhile asks first.
- **Portions after an answer (U1, F11, PO-F03, [PR #248](https://github.com/seng321-7th-team/PantryChef/pull/248), [`deeede2`](https://github.com/seng321-7th-team/PantryChef/commit/deeede2c2982daa9e32e1f13f6b2f89091054e7e)).** After a created order (also the replay of one an earlier unclear send created), and after `409 INSUFFICIENT_STOCK` or `422 MENU_ITEM_UNAVAILABLE`, the menu is read again so the portions are current. The cart and the result notice stay as they are. If that read fails, the last menu stays and "Couldn't refresh the menu." says the portions may be out of date, with a Refresh action. Nothing is read again after an unclear result, and nothing polls.
- **Retry rule (U1, [PR #248](https://github.com/seng321-7th-team/PantryChef/pull/248)).** A Retry answered with `409 INSUFFICIENT_STOCK` or `422 MENU_ITEM_UNAVAILABLE` means no order exists for the key: the screen shows the rejection and unlocks the draft, also when the answer arrives after the 10-minute window, and its stored attempt is forgotten. An unclear result, and every other rejected Retry, keeps the order locked. This closes the difference recorded before. **Remaining difference:** `422 IDEMPOTENCY_KEY_REUSED` on a Retry (an order exists for the key) keeps the order locked and isn't yet shown as "an order exists".
- **My open orders (U1, U2).** The signed-in waiter's Pending and Preparing orders from every date and today's Ready orders (Europe/Istanbul), refreshed every 20 s, with Load more. Cancel and late cancel are in the next bullet.
- **Waiter cancel and late cancel (U2, [`f21a210`](https://github.com/seng321-7th-team/PantryChef/commit/f21a210dced947ac03127645f01061450046cb01)).** On My open orders a Pending order has Cancel: the dialog "Cancel order #N?" says the reserved ingredients are released (physical stock is unchanged) and takes an optional reason. A Preparing or Ready order has Late cancel for a waiter with `ORDER_LATE_CANCEL`: the dialog says consumed ingredients are not returned to stock and needs a reason of 3–500 characters, checked before anything is sent. A waiter without the permission sees "Ask a manager to cancel" and no request is sent. One `Idempotency-Key` per attempt: a Retry with the same body reuses it, a changed body (for example a reason added) gets a new key.
  - **Answers:** `409 INVALID_STATUS_TRANSITION`, `403 LATE_CANCEL_NOT_PERMITTED` and `404` close the dialog and show a message above the list that ends with "A refresh of the list was requested." — a requested refresh, not a result. `422 CANCELLATION_REASON_REQUIRED`, or a list refresh that shows the order started, turns an open Pending dialog into a late cancel: the status line and the stock text change and a reason is required; a waiter without the permission is then told to ask a manager and can only close the dialog. `422 IDEMPOTENCY_KEY_REUSED` says "Try again." and the next attempt uses a new key.
  - **Unclear result** (no answer, a `5xx` or an unreadable answer): the dialog says the cancellation may have been recorded, a list refresh was requested, and Retry sends the same request; its close button says "Close", not "Keep order", because closing can't undo it. After closing, the row shows "Cancellation not confirmed" and offers no new cancel until a refresh of the list succeeds. If a refresh fails, "The list couldn't be refreshed." says the orders may be out of date and offers Refresh.
  - **Difference from the frames:** the late cancel opens from My open orders, while `scr-05f` and the U2 diagram show it on the Orders screen. Mock mode offers no cancel.
- **Kitchen board (U3, U4).** Any Pending order can be started and any Preparing order marked as ready. An unclear result offers a Retry with the same key. A conflicting change shows a message and reloads the board.
- **Inventory (U5, U6, U10).** The manager filters the stock table, creates an ingredient, edits, deactivates or reactivates it, adjusts stock with a reason, and opens the movement history below the table. Adjust stock checks the ingredient identifier, a non-zero quantity, the reason and the note (at most 500 characters, no null characters) before sending. After no clear answer the dialog says the adjustment may have been recorded and that a stock refresh has been requested, and warns that repeating it may apply the change twice, because the request has no `Idempotency-Key`; the manager checks On hand and the history first. A requested refresh is not a successful one: if it fails, the list keeps the last stock levels with a warning and Retry.
- **Orders & audit (U7, [PR #244](https://github.com/seng321-7th-team/PantryChef/pull/244), [`dbab6ae`](https://github.com/seng321-7th-team/PantryChef/commit/dbab6ae4fac8803fab2e7d9c3be5768a8df39653)).** The page heading stays "Orders & audit log"; the list's panel is titled "Active & today's orders" and the audit log is next to it. The list shows Pending and Preparing orders from any date and Ready and Cancelled orders created during the current Europe/Istanbul day, newest first, each row with number, created date and time, creator, table, items, total and status. A Pending order has Cancel (reason optional), a Preparing or Ready order has Late cancel (reason of 3–500 characters), a Cancelled order has no action; Late cancel is offered by `canLateCancel`: a manager, or a waiter with `ORDER_LATE_CANCEL`. The cancel dialog, answers and notices are those of My open orders, including the locked order after an unclear result and the failed-refresh warning. In mock mode the list shows the in-memory mock orders and the audit log stays sample data.
- **Recipes (U8).** The manager selects a menu item, edits its recipe lines and publishes a new version. Archived items stay in the list with an "Archived" badge.
- **Menu items (U11, [`e2d4453`](https://github.com/seng321-7th-team/PantryChef/commit/e2d4453f704dee43f7542d068483390784b9d029)).** New menu item opens its own page: name, price, optional description and at least one active ingredient, each once; the new item is active. Edit details changes name, price or description and keeps the status. Archive asks for confirmation and is refused while the item is in a Pending or Preparing order; Restore makes it orderable again. Edit, archive and restore have no frames. These actions are disabled in mock mode.

### Manager order list (built, PR #244)

[Product owner decision, 11 Dec](https://github.com/seng321-7th-team/PantryChef/issues/135#issuecomment-7617352883), for the order list of Orders & audit (U7):

- Pending and Preparing orders from every date; Ready and Cancelled orders created during the current Europe/Istanbul day (by `createdAt`).
- Pending: cancel with an optional reason. Preparing and Ready: late cancel with a required reason of 3–500 characters. Cancelled: read-only.
- The panel is titled "Active & today's orders" (the page heading stays "Orders & audit log"); `scr-05a` shows "Today's orders".
- An order from an earlier day that is cancelled today leaves the list and stays in the audit log. No order history or date-range filter is needed in Sprint 3.
- Built in [PR #244](https://github.com/seng321-7th-team/PantryChef/pull/244) ([`dbab6ae`](https://github.com/seng321-7th-team/PantryChef/commit/dbab6ae4fac8803fab2e7d9c3be5768a8df39653)), with the cancel flow of [PR #237](https://github.com/seng321-7th-team/PantryChef/pull/237). Two request groups, because `from` applies to every status of a request: Pending and Preparing without `from`, and Ready and Cancelled from the start of the Europe/Istanbul day. They are merged newest first, orders created at the same instant by order number, then ID, and paged across both groups: only orders newer than the last loaded order of a group that has more pages are shown, so the combined list stays sorted and complete. The list refreshes every 20 s. Known limit: the list pages by offset, so if an order changes status between two page loads, a row may be missing until the next refresh (the list refreshes every 20 s).

### Evidence

- Behavior above: read from the code on `develop` at `deeede2`. The application wasn't run for this update.
- Live runs reported with the pull requests, run by others and not repeated here (the original PR-level evidence):
  - The [S3-11 demo scenario](../sprint3-demo-scenario.md) (section 8.6) records a run of 10 Dec at `538c72e` against a real API and PostgreSQL: sign-in, an opening-stock adjustment, order creation, Start preparing, Mark as ready and stock history. `backend/src` and `api/` are unchanged at `deeede2`; `frontend/` has since gained the menu item screens, the waiter's cancel, the stock adjustment checks, the manager's list and the New order changes. That run doesn't cover cancellation, ingredient editing, recipe editing, menu item management or the audit log screen.
  - The description of [PR #244](https://github.com/seng321-7th-team/PantryChef/pull/244) reports a real API and browser run on `1a59156` (temporary PostgreSQL, built API and seed, headless Chrome) as a manager without extra permission: Pending cancel released the reservation without changing on-hand stock; Late cancel of a Preparing and a Ready order required a reason and did not restore stock; yesterday's Ready and Cancelled orders were hidden and older Pending orders were shown. The merged commit [`dbab6ae`](https://github.com/seng321-7th-team/PantryChef/commit/dbab6ae4fac8803fab2e7d9c3be5768a8df39653) differs from `1a59156` only in a test file.
  - The description of [PR #237](https://github.com/seng321-7th-team/PantryChef/pull/237) reports a run of waiter cancel and late cancel against a real API at `d07438c`, before its review changes.
- Not run live in those pull request descriptions: the manager's list with unclear results and `403`, `404` and `409` cancel errors, paging with more than 50 orders, mock mode and the waiter screen in a browser (per [PR #244](https://github.com/seng321-7th-team/PantryChef/pull/244)); [PR #248](https://github.com/seng321-7th-team/PantryChef/pull/248) (menu refresh and Retry unlock) was checked by tests only. The next two bullets record live verification made afterwards.
- **Subsequent live verification, 12 Dec 2026, on `develop` `deeede2`** (the report on [#182](https://github.com/seng321-7th-team/PantryChef/issues/182#issuecomment-7653933545); run after the pull requests above and not by PR #243; `deeede2` is the merge commit of [PR #248](https://github.com/seng321-7th-team/PantryChef/pull/248), and `develop` has advanced since). Setup in the report: temporary PostgreSQL 18.7, built API with the demo seed, Vite dev proxy in http mode and headless Chrome, with a second client over the API causing each race. Verified there with real HTTP, PostgreSQL readback and the browser:
  - Menu refresh (F11): after a created order the New order menu showed 12 instead of 13 portions without a page reload. After a real `409 INSUFFICIENT_STOCK` and a real `422 MENU_ITEM_UNAVAILABLE` the notice and the cart stayed, the menu was read again, and no order or reservation was created.
  - Rejected Retry: a Retry with the same key answered with a real `409 INSUFFICIENT_STOCK` or `422 MENU_ITEM_UNAVAILABLE` unlocked the draft (Send back, table editable) and left no order in PostgreSQL. The lost request in these checks was produced with a browser network rule, not a fault in the proxy.
  - Paging beyond 50 orders: with 64 Pending and Preparing orders and 4 Ready and Cancelled orders of the day, the first manager view showed 49 rows ("Showing 49 of 68"; the 50th loaded order is held back by the merge rule) and, after Load more, all 68 rows with no duplicates or gaps, in the order of the PostgreSQL query.
  - The report states that no defect was found. Its own list of checks that were not run applies, including unclear results and `403`, `404` and `409` cancel answers on the manager's list, mock mode, narrow screens and Linux CI.
- **Subsequent live verification, Section 18 of [PR #207](https://github.com/seng321-7th-team/PantryChef/pull/207)** (a **Draft**; reviewed 11 Dec 2026 on `develop` `f3b8783`, an earlier revision than `deeede2`; [Section 18](https://github.com/seng321-7th-team/PantryChef/blob/dd40de5f22e2277bfcf84d7b7081793b9fcd3292/docs/ui-ux/sprint3-ui-user-story-review.md#18-live-integrated-ui-consistency-verification) of its head `dd40de5`): live checks on Windows with WSL 2 and Docker Compose, PostgreSQL 18.7, http mode and Microsoft Edge, for selected UI scenarios of US-01 to US-14 (US-13 PARTIAL; US-12 only the authorized waiter path), the Tomato stock lifecycle and 18 of 18 selected manager UI checks for S3-05 (issue #154). Limits as stated there: selected scenarios only, not full acceptance of the story criteria or of backend authorization paths; findings F09 (manager Orders list placeholder) and F10 (waiter Orders page placeholder) were BLOCKED and F11 (stale portions) OPEN on that revision, to be reconciled with the final implementation; it doesn't claim final consistency approval and issue #153 stays In Progress. Its results are not evidence for later revisions. In this document F09 is built since ([PR #244](https://github.com/seng321-7th-team/PantryChef/pull/244)), F11 is fixed ([PR #248](https://github.com/seng321-7th-team/PantryChef/pull/248)) and was checked live on `deeede2` (above), and F10 is still open: the waiter's Orders screen is the sample screen and isn't connected in http mode.
- Consistency review: S3-04 ([#153](https://github.com/seng321-7th-team/PantryChef/issues/153)) has a [preliminary report](https://github.com/seng321-7th-team/PantryChef/blob/eb6ec1c3f970abeb1a9fec946c97980d0d39ad35/docs/ui-ux/sprint3-ui-user-story-review.md) in [PR #207](https://github.com/seng321-7th-team/PantryChef/pull/207), and the acceptance review is [PR #225](https://github.com/seng321-7th-team/PantryChef/pull/225); both are still **drafts**, not final. The preliminary report is based on `5bd070a` in mock mode and predates the fix of its finding F11 (and PO-F03) in [PR #248](https://github.com/seng321-7th-team/PantryChef/pull/248); the live evidence added to [PR #207](https://github.com/seng321-7th-team/PantryChef/pull/207) later is described above.

### Changes since this check (#256)

These replace the statements above about the waiter's Orders screen (U2) and `IDEMPOTENCY_KEY_REUSED` (U1). They are covered by the frontend tests. A live Docker Compose run at `f7470c5` (13/13 steps) included creating and cancelling orders, the Orders list and the reused key; late cancellation, the `403`, `404` and `409` cancel answers and orders from an earlier day were not run live.

- **Waiter's Orders screen (U2).** In http mode it lists the signed-in waiter's own orders (`createdBy`): Pending and Preparing from every date, and Ready and Cancelled created during the current Europe/Istanbul day, refreshed every 20 s, with Load more. Cancel and late cancel work as on My open orders. An order from an earlier day leaves the list when it is cancelled, with "Order #N cancelled."
- **`422 IDEMPOTENCY_KEY_REUSED` on New order (U1).** The screen says an order already exists for this send, links to Orders, forgets the stored attempt and empties the draft, so the same dishes aren't sent again by one more click.
- **Retry window over (U1).** The message links to Orders.
- **My open orders after a send (U1).** The list is read again as soon as a send or Retry shows that there is an order, without waiting for the next refresh.
- **Menu after a cancellation (U1, U2).** A cancel answer on New order that reads the order list again also reads the menu again.

## Sprint 3 (S3-36)

> **Approved rules and a dated snapshot.** The approved rules in this section (sign-in and session, order lists, order creation) still apply. The "Observed at `c13d898`" statements, the status table and "Live verification" describe 4 Dec; for the current status see [Sprint 3 status at `deeede2`](#sprint-3-status-at-deeede2).

The flows U1 to U12 below are the Sprint 2 prototype record and stay as drawn. This section records the approved Sprint 3 rules for them and what the application does on `develop` at [`c13d898`](https://github.com/seng321-7th-team/PantryChef/tree/c13d898d2e369ce781b6354bbc163d8d3fc14058) (4 Dec 2026, API contract 0.3.0). Approved rules and implemented behavior are listed separately; work that isn't on `develop` is not described as implemented. The mapping of screens to frames and the prototype differences are in [`figma-links.md`](figma-links.md) section 9.

### Status of the flows, observed at `c13d898`

At the checked revision the backend serves `POST /auth/login`, `GET /auth/me` and `GET /health` only. No flow below has been run against a running API; the frontend tests use the in-memory mock and scripted `fetch` responses.

| Flow | Observed at `c13d898` |
|---|---|
| U1 Waiter creates an order | Sample screen; Send to kitchen is disabled. No `POST /orders` or menu endpoint on the backend. |
| U1a Sign-in errors | Sign-in screen and session logic exist with tests, but the application doesn't use them yet. The auth endpoints exist on the backend. |
| U2 Waiter cancels, and late cancel | Sample screen; the actions are disabled. |
| U3, U4 Chef prepares an order | Works with the in-memory mock. In http mode the board calls the order endpoints, which the backend doesn't serve yet. |
| U5, U6 Inventory and ingredients | Sample screen; the actions are disabled. No ingredient or inventory endpoints. |
| U7 Manager cancels orders, audit log | Sample screen; the actions are disabled. |
| U8 Manager edits a recipe | Sample screen; the actions are disabled. |
| U9 Common states | Loading, empty and error states on the kitchen board only. |
| U10, U11 Inventory history, new menu item | Not built. |
| U12 Late-cancel permission | Not in the MVP: staff management is out of scope and the permission comes from seed data ([#124](https://github.com/seng321-7th-team/PantryChef/issues/124#issuecomment-7323672147)). |

### Sign-in and session

Approved in [#133](https://github.com/seng321-7th-team/PantryChef/issues/133#issuecomment-7338899425), with the responses of API 0.3.0:

- Wrong credentials or an inactive account on `POST /auth/login` (`401 INVALID_CREDENTIALS`) stay an error on the sign-in form. They don't end a running session.
- A `401` on any protected request (every request except `POST /auth/login`), or a passed token expiry, ends the session: the token is cleared and the sign-in screen says the session has expired, keeping the page to return to.
- A `403` doesn't end the session.
- The token is kept in `sessionStorage` only, and the user is loaded with `GET /auth/me` on start. Writes are never retried automatically.

Observed at `c13d898`: the session logic follows these rules and is tested with scripted responses, but the running application doesn't use it yet (see the table above).

### Order lists

Approved rules, using the `GET /orders` filters of API 0.3.0 (repeated `status`, `createdBy`, `from`):

- **Kitchen board** ([#181](https://github.com/seng321-7th-team/PantryChef/issues/181#issuecomment-7395698755)): Pending and Preparing orders from every date, oldest first, and reachable beyond the first page (for example with Load more). Ready shows only orders created during the current Europe/Istanbul day, read-only. Cancelled orders aren't shown. A failed refresh keeps the shown orders.
- **My open orders** ([#156](https://github.com/seng321-7th-team/PantryChef/issues/156#issuecomment-7395713964)): only the signed-in waiter's orders, through `createdBy`. Pending and Preparing orders from every date; Ready only from the current Europe/Istanbul day. Active orders beyond the first page stay reachable through server-side paging.

Observed at `c13d898`: the kitchen board loads the first page (100 orders) of each column, with no paging, and its Ready column has no date limit. My open orders shows sample data.

### Order creation: table and unclear results

Approved in [#156](https://github.com/seng321-7th-team/PantryChef/issues/156#issuecomment-7346503371) and [its final clarifications](https://github.com/seng321-7th-team/PantryChef/issues/156#issuecomment-7395713964), with the retry rules of API 0.3.0:

- The table is an optional free-text `tableLabel` of at most 20 characters. There is no table management. This replaces "Choose table" in U1.
- When the result of `POST /orders` is unclear, the draft stays locked with the original body and `Idempotency-Key`. Retry sends exactly the same body and key; nothing is sent again automatically. Manual retry is allowed within 10 minutes of the first attempt.
- A Retry by the same user with the same key and body is settled by the answers API 0.3.0 lists for it (`201`, `409 INSUFFICIENT_STOCK`, `422 MENU_ITEM_UNAVAILABLE`, `422 IDEMPOTENCY_KEY_REUSED`); every other answer is inconclusive. An expired retry window is not proof that the order wasn't created.
- Starting a new order while the earlier one is unclear needs an explicit choice after a duplicate-order warning.

Observed at `c13d898`: none of this is in the application yet; Send to kitchen is disabled.

### Live verification

A check against the backend needs a running API with its database, test accounts for each role (seed data, S3-11 [#150](https://github.com/seng321-7th-team/PantryChef/issues/150)), and `/v1` on the application's own origin: the Docker web container forwards it to the API. The Vite dev server at the checked revision doesn't forward `/v1`, and the API doesn't enable CORS. The screen-by-screen consistency review is S3-04 ([#153](https://github.com/seng321-7th-team/PantryChef/issues/153)); the demo scenario is S3-11 (#150).

## U1 – Waiter creates an order (US-06, US-07)

Only the waiter creates orders in the prototype. There is no manager screen for this. SRS FR-06, backlog US-06 AC1 and API 0.2.0 (`createOrder`, "Roles: WAITER") restrict order creation to WAITER; all three are merged into `develop` (PR #54, #55, #62). ADR-006, including WAITER-only creation, is Accepted since [PR #87](https://github.com/seng321-7th-team/PantryChef/pull/87) was merged on 20 Nov. See `docs/ui-ux/ui-prototype.md` (merged by [PR #71](https://github.com/seng321-7th-team/PantryChef/pull/71)).

```mermaid
flowchart TD
    A([Login, role Waiter<br/>scr-01-login]) --> B[New order screen<br/>scr-02a-waiter-default]
    B --> C[Choose table and add dishes<br/>portions available are shown]
    C --> D{Send to kitchen}
    D -->|Every dish can be made| E[Order created as PENDING<br/>ingredients reserved<br/>scr-02c-waiter-order-sent]
    D -->|Stock changed while ordering| F[Order not sent: INSUFFICIENT_STOCK<br/>no reservation, no order<br/>scr-02b-waiter-insufficient-stock]
    F --> C
```

A dish that was closed to orders returns `422 MENU_ITEM_UNAVAILABLE` (state card in `scr-07a-states`).

**Retry after a network error:** "Send to kitchen" sends `POST /orders` with a required `Idempotency-Key`. A network error does not prove whether the server committed the request. Retrying the same logical order reuses the same key and body. If the first request completed and its result is stored, the server replays that result (`Idempotent-Replayed: true`); if no successful request was committed, the request can be processed once. Reusing a stored key with a different body returns `422 IDEMPOTENCY_KEY_REUSED`. A genuinely new order uses a new key. This rule is within the API's 24-hour key retention (`api/openapi.yaml`; ADR-005 in PR #64, Proposed). The connection-error card in `scr-07a-states` (U9) is drawn; the retry itself is not. Status requests may also use the optional key: a matching completed replay does not repeat effects; otherwise an invalid repeat transition returns `409 INVALID_STATUS_TRANSITION`.

## U1a – Sign-in errors (US-01)

```mermaid
flowchart TD
    A([Sign-in screen<br/>scr-01-login]) -->|Sign in, POST /auth/login| B{Credentials valid<br/>and account active?}
    B -->|Yes| C([Start screen of the role<br/>for example scr-02a-waiter-default])
    B -.->|No, 401 INVALID_CREDENTIALS| D[Sign-in failed<br/>scr-01b-login-error]
    D -.->|Retry| A
    E[Any signed-in screen] -.->|Token missing or expired, 401 UNAUTHENTICATED| F[Your session has expired<br/>scr-01c-session-expired]
    F -.->|Sign in again| A
```

`scr-01b-login-error` ("Sign-in failed", `INVALID_CREDENTIALS`) and `scr-01c-session-expired` ("Your session has expired", `UNAUTHENTICATED`) are drawn states. The dashed arrows show API behaviour (`POST /auth/login` returns `401` for wrong credentials or an inactive account; any protected request returns `401` when the token is missing, invalid or expired). This document does not rely on a clickable prototype link to or from these two frames. In the prototype, the role buttons on `scr-01-login` open the role screens without checking credentials.

## U2 – Waiter cancels, and late cancel (US-11, US-12, US-01)

```mermaid
flowchart TD
    A[My open orders<br/>scr-02a-waiter-default] --> B{Order status}
    B -->|PENDING| C[Cancel order #1042<br/>scr-02d-waiter-cancel-dialog]
    C -->|Cancel order| D([Order CANCELLED<br/>reservations released, physical stock unchanged<br/>back to scr-02a-waiter-default])
    C -->|Keep order| A
    B -->|PREPARING or READY| E[Late cancel needs ORDER_LATE_CANCEL<br/>without it: Ask a manager to cancel<br/>scr-02a-waiter-default]
    A -.->|Late-cancel attempt on a PREPARING or READY order, waiter without ORDER_LATE_CANCEL| F[403 LATE_CANCEL_NOT_PERMITTED, order unchanged<br/>server-side check, also when the button is disabled<br/>scr-05c-not-permitted-403]
    F --> G([Manager cancels - U7])
    E --> G
    F -->|Prototype only: Preview as Authorized waiter| H[Orders, waiter with ORDER_LATE_CANCEL<br/>scr-05g-authorized-waiter-orders]
    H --> I[Late cancel #1041, reason required 3-500 characters<br/>scr-05f-authorized-waiter-late-cancel]
    I -->|Cancel order| J([#1041 Cancelled, stock not restored<br/>scr-05h-authorized-waiter-late-cancelled])
    I -->|Keep order| H
```

Opening the Orders tab is allowed for waiters (`GET /orders`, roles MANAGER, CHEF, WAITER). `403 LATE_CANCEL_NOT_PERMITTED` comes only from a late-cancel request (`PATCH /orders/{orderId}/status` to `CANCELLED`) on a `PREPARING` or `READY` order by a waiter without `ORDER_LATE_CANCEL`. The same rule applies to both statuses: in `scr-05c-not-permitted-403` the Late cancel buttons of #1041 (Preparing) and #1039 (Ready) are disabled, and the banner shows the server's answer to such a request. The server checks the permission even if the request is sent anyway. In the prototype the Orders tab opens `scr-05c` directly; the diagram does not show a click on the disabled button (dashed arrow). A `PENDING` cancellation releases the reservations and leaves physical stock unchanged. Since the 20 Nov export, **Cancel order** in `scr-02d` returns to `scr-02a` with #1042 removed from "My open orders", and the manager list shows #1042 as `Cancelled` (Figma variable state; one prototype example, not a persisted backend result).

"Preview as" exists only in the prototype; in the real application the permission comes from the account.

## U3 – Chef prepares an order (US-08, US-09, US-10)

Prototype path for the demo order #1042. Counters are Pending / Preparing / Ready.

```mermaid
flowchart TD
    A([Login, role Chef<br/>scr-01-login]) --> B[Kitchen board, #1042 PENDING<br/>counters 3 / 1 / 1<br/>scr-03a-kitchen-board]
    B -->|Start preparing on #1042| C[Deducting stock...<br/>only #1042 is locked<br/>counters 3 / 1 / 1<br/>scr-03b-kitchen-deducting]
    C --> D[#1042 PREPARING<br/>stock deducted once<br/>counters 2 / 2 / 1<br/>scr-03c-kitchen-preparing]
    D -->|Mark as ready on #1042| E([#1042 READY<br/>no additional stock deducted<br/>counters 2 / 1 / 2<br/>scr-03e-kitchen-ready])
```

| | Clickable prototype | API behaviour (API 0.2.0 on `develop`) |
|---|---|---|
| Which orders | Demo interactions cover order #1042 only. Start preparing on #1040 and #1043 and Mark as ready on #1041 are drawn at 40% opacity and have no prototype connection. | Any `PENDING` order can be moved to `PREPARING` and any `PREPARING` order to `READY` by a chef (`PATCH /orders/{orderId}/status`). The #1042-only limit is not a product rule. |
| Start preparing | `scr-03a` → `scr-03b` → `scr-03c`. "Deducting stock…" is a simulated state; no backend call. | One transaction: `ACTIVE` reservations become `CONSUMED` and `onHand` is deducted once. A repeated request never deducts twice; an invalid transition returns `409 INVALID_STATUS_TRANSITION`. |
| Mark as ready | `scr-03c` → `scr-03e` | No stock movement. |
| Board refresh | The frames are static. | The board polls `GET /orders` every 15–30 seconds (team decision, ADR-010; O-01 in `ui-user-story-review.md`). |

Prototype navigation and displayed counters verified on 18 November 2026 for `scr-03a` → `scr-03b` → `scr-03c` → `scr-03e`; result screenshots recorded. This covers the prototype only, not stock changes, concurrency or idempotency.

## U4 – Chef: order already started (Figma Flow 6)

```mermaid
flowchart TD
    A[Kitchen board<br/>scr-03a-kitchen-board] -.->|Another chef already started #1042| B[Message: Order #1042 was already started<br/>Code INVALID_STATUS_TRANSITION<br/>board refreshed<br/>counters 2 / 2 / 1<br/>scr-03d-kitchen-conflict]
    B -->|Mark as ready on #1042| C([#1042 READY<br/>no additional stock deducted<br/>counters 2 / 1 / 2<br/>scr-03e-kitchen-ready])
```

`scr-03d-kitchen-conflict` is a separate starting point (Flow 6). It is not linked from `scr-03a` on purpose; the dashed arrow is API behaviour: a second `PREPARING` request for an order that is no longer `PENDING` returns `409 INVALID_STATUS_TRANSITION` and the board is refreshed. In the prototype, Mark as ready on #1042 in `scr-03d` leads to `scr-03e-kitchen-ready`. Prototype navigation and displayed counters verified on 18 November 2026 for `scr-03d` → `scr-03e` (Ready result 2 / 1 / 2); result screenshots recorded.

## U5 – Manager manages inventory and creates an ingredient (US-02, US-03, US-04, US-14)

```mermaid
flowchart TD
    A([Login, role Manager<br/>scr-01-login]) --> B[Inventory<br/>on hand, reserved, available, threshold<br/>scr-04a-inventory]
    B --> C[Low stock only filter / low-stock banner]
    B --> D[Adjust]
    D --> E[Enter change and required reason<br/>scr-04b-inventory-adjust-dialog]
    E --> F{Save adjustment}
    F -->|on hand stays at or above reserved| G([STOCK_ADJUSTED recorded])
    F -->|on hand would drop below reserved| H[NEGATIVE_AVAILABLE_STOCK<br/>scr-04c-inventory-adjust-error]
    H --> E
    B --> I[New ingredient<br/>name, unit, threshold, starts with 0 stock<br/>scr-04d-inventory-new-ingredient]
    I -->|name empty| J[Name is required<br/>scr-04e-new-ingredient-validation]
    I -->|name already exists, also inactive| K[409 DUPLICATE_RESOURCE<br/>scr-04f-new-ingredient-duplicate]
    I -->|Create| L([Ingredient created<br/>stock starts at 0<br/>opening stock via Adjust, reason INITIAL_STOCK])
```

Since the 18 Nov re-export, `scr-04d` to `scr-04f` have no Initial stock field (helper text "Starts with 0 stock. Add stock using Adjust."). An ingredient is created with `onHand` 0 and the opening stock is entered as a separate adjustment with reason `INITIAL_STOCK`, as in SRS FR-02, backlog US-02 AC2–AC3 and API 0.2.0 (all merged; `initialQuantity` was removed in PR #62 at `866122e`). See D-9b in `ui-user-story-review.md`.

Prototype states since the 20 Nov export: **Save adjustment** for the Tomatoes example returns to `scr-04a` with on hand 14500, reserved 350 and available 14150; **Create** on `scr-04d` adds Bulgur with on hand, reserved and available 0, and **Adjust** on Bulgur opens the Adjust dialog with an `INITIAL_STOCK` opening-stock example. **History** on `scr-04a` opens U10.

## U6 – Manager: ingredient lifecycle (Figma Flow 9)

Follows API 0.2.0 (merged in PR #62).

```mermaid
flowchart TD
    A[Inventory<br/>scr-04a-inventory] -->|Edit on Rice| B[Edit ingredient<br/>unit locked, status Active<br/>scr-04g-inventory-edit-ingredient]
    B -->|Save changes| A
    B -->|Deactivate ingredient| C[Deactivate Rice?<br/>scr-04h-deactivate-confirm]
    C -->|Cancel| B
    C -->|Deactivate| D[Ingredient Inactive<br/>Inactive badge, Reactivate ingredient<br/>scr-04i-inventory-inactive-ingredient]
    D -->|Reactivate ingredient| B
    D -->|Save changes| A
```

Notes:

- **Deactivate and Reactivate are separate actions from Save changes.** In the prototype they change the state immediately. In the API they are their own requests (`DELETE /ingredients/{id}` soft delete returning `200`, or `PUT` with `active: true`).
- Edit never changes stock. Unit cannot be changed while the ingredient has stock or active reservations (`409 RESOURCE_IN_USE`).
- An inactive ingredient keeps history and existing pending orders, cannot be used in new recipes (`422 INGREDIENT_INACTIVE`), closes menu items that use it to new orders (`422 MENU_ITEM_UNAVAILABLE`, `availablePortions` 0), and raises no low-stock alert (SRS FR-14 since PR #89; API 0.2.0 `listLowStockAlerts`). Its stock stays visible and adjustable.
- Stock **Out** (available 0) and ingredient **Inactive** are different states.
- Audit (API 0.2.0): deactivation is recorded as `INGREDIENT_DEACTIVATED` and reactivation as `INGREDIENT_REACTIVATED`. No frame shows these audit entries (not drawn; API behaviour).

## U7 – Manager cancels orders and reads the audit log (US-11, US-12, US-13)

```mermaid
flowchart TD
    A[Orders and audit<br/>scr-05a-orders-and-audit] --> B{Order status}
    B -->|PENDING| C[Cancel...<br/>reservations released, physical stock unchanged<br/>reason optional<br/>scr-05d-pending-cancel-dialog]
    C --> D([ORDER_CANCELLED in audit log])
    B -->|PREPARING or READY| E[Late cancel...<br/>consumed ingredients not returned to stock<br/>reason required, 3-500 characters<br/>scr-05b-late-cancel-dialog]
    E --> F([ORDER_LATE_CANCELLED in audit log<br/>scr-05e-late-cancel-audit])
    F --> G[Optional: separate stock adjustment<br/>reason Late cancellation correction]
```

Since the 20 Nov export, **Cancel order** in `scr-05d` returns to `scr-05a` with #1042 shown as `Cancelled` (Figma variable state).

## U8 – Manager edits a recipe (US-05)

```mermaid
flowchart TD
    A[Recipes<br/>scr-06a-recipes] --> B[Select menu item<br/>current recipe and version history]
    B --> C[Edit recipe<br/>scr-06b-recipes-edit-dialog]
    C --> D[Change quantities per portion<br/>Publish new version]
    D --> E([RECIPE_UPDATED in audit log<br/>new orders use the new version<br/>existing orders keep theirs])
```

Not drawn (API behaviour, API 0.2.0): publishing a recipe version that uses an inactive ingredient is rejected with `422 INGREDIENT_INACTIVE`. No frame shows this error.

Since the 20 Nov export, **Publish v4** shows Menemen v4 with Olive oil 20 ml and keeps the v1–v3 history; existing orders keep their earlier versions (Figma variable state). **Cancel** keeps v3. **New menu item** on `scr-06a` opens U11.

## U9 – Common states (Figma Flow 8)

`scr-07a-states` is one static frame with six cards: loading, empty waiter orders, empty kitchen board, `500 INTERNAL_ERROR`, connection error and `422 MENU_ITEM_UNAVAILABLE`. It has no clickable path. For the retry rule behind the connection-error card, see U1.

## U10 – Manager inspects stock movements and reservations (US-13, Figma Flow 11)

Product-owner decision D-3 of 20 Nov ([PR #50 comment](https://github.com/seng321-7th-team/PantryChef/pull/50#issuecomment-7038140749)). Frames added in the 20 Nov export; team review pending.

```mermaid
flowchart TD
    A[Inventory<br/>scr-04a-inventory] -->|History| B[Stock movements<br/>RESERVE, RELEASE, CONSUME, ADJUSTMENT<br/>on hand after, reserved after<br/>Type filter: All types or RESERVE<br/>scr-04j-stock-movements]
    B -->|Reservations tab| C[Reservations<br/>ACTIVE, RELEASED, CONSUMED<br/>scr-04k-reservations]
    C -->|Stock movements tab| B
    B -->|Back to inventory| A
    C -->|Back to inventory| A
```

API behaviour: `GET /inventory/movements` (MANAGER) and `GET /reservations` (MANAGER, CHEF). `RESERVE` and `RELEASE` change reserved stock only; `CONSUME` lowers on-hand and reserved stock; an `ADJUSTMENT` with reason `INITIAL_STOCK` records opening stock. A late cancellation creates no stock movement. Only the All types / RESERVE type filter is interactive in the prototype; the other filters show fixed sample values.

## U11 – Manager creates a menu item with its initial recipe (US-05, Figma Flow 10 and Flow 13)

Product-owner decision D-4 of 20 Nov. Frames added in the 20 Nov export; team review pending.

```mermaid
flowchart TD
    A[Recipes<br/>scr-06a-recipes] -->|New menu item| B[New menu item<br/>name, price, description, active<br/>initial recipe lines, quantity per portion<br/>scr-06c-new-menu-item]
    B -->|Add ingredient| B
    B -.->|Quantity per portion 0, Flow 13| C[Quantity per portion must be greater than 0<br/>scr-06f-new-menu-item-validation]
    C -->|Quantity field| B
    B -->|Create menu item| D[Menu item created<br/>initial recipe v1<br/>scr-06e-menu-item-created]
    B -->|Cancel| A
    D -->|Back to recipes| E[Recipes list with the new item<br/>scr-06h-recipes-after-create]
    E -->|Open the new item| D
```

API behaviour: `POST /menu-items` (MANAGER) creates the menu item and its recipe together; the recipe starts at version 1, needs at least one line, uses each active ingredient once and needs a quantity greater than 0. In the prototype, **Add ingredient** adds an Olive oil line; fields use fixed sample values. `scr-06f` is a separate starting point (Flow 13), so the dashed arrow is not a click from `scr-06c`. Open API questions (name uniqueness, `409`, repeated ingredient line) are listed in `ui-user-story-review.md` section 7b.

## U12 – Manager grants or removes the late-cancel permission (US-01, US-12, Figma Flow 12)

Product-owner decision D-6 of 20 Nov. Frame added in the 20 Nov export; team review pending.

```mermaid
flowchart TD
    A[Staff permissions<br/>active waiters, saved late-cancel access<br/>scr-08a-staff-permissions] -->|Toggle for Deniz Yilmaz| B{Differs from the saved value?}
    B -->|Yes| C[Unsaved change message<br/>Cancel or Save]
    B -->|No, back to the saved value| A
    C -->|Cancel| A
    C -->|Save| D(["Saved: PUT /users/{userId}<br/>full UserUpdate, only ORDER_LATE_CANCEL changed<br/>USER_PERMISSIONS_CHANGED in the audit log"])
    D --> A
```

API behaviour: `PUT /users/{userId}` (MANAGER) replaces `fullName`, `role`, `permissions` and `active`, so the UI sends the current values and only adds or removes `ORDER_LATE_CANCEL`. Managers already have late-cancel access. In the prototype only Deniz Yilmaz can be selected (Elif Kaya cannot), and saving does not change the separate "Preview as" switch on the orders frames (U2). The diagram's audit and request labels are API behaviour, not a backend call made by the prototype.

## Role and screen overview

| Role | Screens |
|---|---|
| Waiter | New order, My open orders, Orders |
| Chef | Kitchen board |
| Manager | Inventory, Inventory history, Recipes, New menu item, Orders & audit, Staff permissions |

The manager screens share one menu: Inventory / Recipes / Orders & audit / Staff permissions.

## Current cross-document alignment

Update of 21 Nov, checked against `develop` at [`4227056`](https://github.com/seng321-7th-team/PantryChef/tree/4227056de2016b7523125b37a2368b6f78b390e2): SRS, refined backlog and API 0.2.1 are unchanged since `7270d63`. [PR #87](https://github.com/seng321-7th-team/PantryChef/pull/87) is merged: ADR-006 (including WAITER-only order creation) and ADR-008 are Accepted; ADR-005 remains Proposed. The schema ([PR #66](https://github.com/seng321-7th-team/PantryChef/pull/66)) is merged. The S2-33 documents and the 39-frame export ([PR #71](https://github.com/seng321-7th-team/PantryChef/pull/71)) and the S2-31 review ([PR #50](https://github.com/seng321-7th-team/PantryChef/pull/50)) are merged. The check of 20 Nov below is kept as recorded.

Check of 20 Nov against `develop` at [`7270d63`](https://github.com/seng321-7th-team/PantryChef/tree/7270d63c6d9e23b87ad46d2d0ea3f5153088af34): [SRS](https://github.com/seng321-7th-team/PantryChef/blob/7270d63c6d9e23b87ad46d2d0ea3f5153088af34/docs/srs.md) FR-01–FR-14 (PR #54), [refined backlog](https://github.com/seng321-7th-team/PantryChef/blob/7270d63c6d9e23b87ad46d2d0ea3f5153088af34/docs/product-backlog.md) US-01–US-14 (PR #55; US-15 and US-16 are P1, post-MVP) and [API 0.2.1](https://github.com/seng321-7th-team/PantryChef/blob/7270d63c6d9e23b87ad46d2d0ea3f5153088af34/api/openapi.yaml) with the C4/UML/ER diagrams (PR #62; wording update PR #91) are merged. SRS and backlog are unchanged since the previous check at `e197628`. SRS FR-14 states that deactivated ingredients raise no low-stock alerts (PR #89, merged). The ADR document (PR #64) and the consistency review (PR #68) are merged; ADR-005, ADR-006 (WAITER-only creation) and ADR-008 remain Proposed while [PR #87](https://github.com/seng321-7th-team/PantryChef/pull/87) is open. The schema ([PR #66](https://github.com/seng321-7th-team/PantryChef/pull/66)) is not merged. The earlier backlog wording "Waiter or Manager" (#55 at `beba8c6`) is recorded as F-07 in PR #50. U1 follows the waiter-only design.

The current FR/NFR mapping and the product-owner decisions are maintained in `docs/ui-ux/ui-user-story-review.md` (merged by [PR #50](https://github.com/seng321-7th-team/PantryChef/pull/50)). No backend/NFR pass is inferred from these diagrams.

## Not drawn (no frame)

This list is about the Sprint 2 prototype. Implemented screens and states without a frame are listed in [`figma-links.md`](figma-links.md#101-screens-on-develop-and-their-frames).

"Show inactive" filter, editing or archiving an existing menu item, staff account management beyond the late-cancel permission. A manager order-creation screen is not drawn on purpose (waiter-only order creation). Stock movements and reservations (U10), new menu item with its first recipe (U11) and the late-cancel permission (U12) are drawn since the 20 Nov export.
