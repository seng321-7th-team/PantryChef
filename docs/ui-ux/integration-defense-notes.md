# PantryChef – Defense Notes for My Pull Requests (S4-42)

| Field | Value |
|---|---|
| Task | S4-42 Integration Defense & Demo Readiness ([#262](https://github.com/seng321-7th-team/PantryChef/issues/262)) |
| Owner | Tuğçe Çevik |
| Reviewer | Bilgesu Nacak |
| Status | Draft. All 12 **Why\*** items are confirmed by the owner (11 on 22 December, #342 on 24 December). Section 7 is verified on release candidate `433090b` (24 December, API level and targeted UI checks); the verification on the final release is still pending |
| Source | Descriptions of my 50 merged pull requests: 48 read on 21 and 22 December (develop a202843), #343 and #342 read on 23 December (develop a867e7f and 4d762fc) |

**How to read this**
- **Did** and **Why** come from the pull request description. **Why\*** means the description gives no reason and I derived one. All 12 were confirmed by me (11 on 22 December, #342 on 24 December) and are marked "confirmed 22 Dec" or "confirmed 24 Dec".
- **Alternative** is a defensible other option, written for the defense. Unless it says "decided in", it was **not** recorded as discussed at the time. Say "another option would be", not "we rejected".
- PR numbers link as `https://github.com/seng321-7th-team/PantryChef/pull/<number>`.

## 1. Design and documentation

**#50 UI and user story consistency review**
- Did: checked the 39-frame prototype against the SRS, backlog, API and ADRs; coverage matrix, findings F-01–F-07, product owner decisions.
- Why: to find gaps between requirements, API and screens before building them.
- Alternative: build first and fix mismatches in code review, later and more expensive.

**#70 User-flow diagrams**
- Did: flows U1–U12 with Mermaid diagrams and error branches; features without a frame listed as "not drawn".
- Why\* (confirmed 22 Dec): a text diagram shows error paths that single frames do not, and can be reviewed in a diff.
- Alternative: flows only inside Figma, which cannot be reviewed in a pull request.

**#71 Figma links, UI documentation, screen exports**
- Did: links, screen notes, demo click path, 39 PNG files and a PDF; added frames for the product owner decisions of 20 November.
- Why\* (confirmed 22 Dec): a fixed export keeps the design readable without Figma access and fixes the reviewed version.
- Alternative: link to the live Figma file only; it can change after review.

**#103 Sync UI documentation with Sprint 2 merges**
- Did: updated status texts; kept merges and reviews apart.
- Why: the release review asked for it; a merged PR is not proof of a live test.
- Alternative: leave the older status text as history.

**#189 and #243 UI documentation for the Sprint 3 build**
- Did: screen-to-frame tables, differences from the prototype, status of U1–U12; later updated to the current build, keeping dated snapshots.
- Why: approved rules are kept apart from what the application does; decided by the product owner in #183: Figma frames stay as the reference.
- Alternative: redraw the Figma frames to match the code (decided against in #183).

## 2. Frontend foundation, sign-in and session

**#101 Frontend UI skeleton**
- Did: screens for the three roles on mock data, shared components, demo role preview.
- Why: React and TypeScript from ADR-001; Vite, plain CSS and no router or UI library.
- Alternative: a UI library and router package: faster start, more dependencies and less control over the Figma look.

**#134 Shared HTTP client**
- Did: moved the request logic into `createHttpClient`; no behavior change.
- Why: auth and later services need the same base URL, token, Problem errors and abort handling.
- Alternative: each service calls `fetch` itself (the lint rule forbids it) or a library such as axios.

**#163 Auth service adapters**
- Did: `login` and `getCurrentUser`; a 401 on login is `InvalidCredentialsError`.
- Why: wrong credentials must stay a form error and must not look like an expired session.
- Alternative: one generic 401 handler that checks the URL in the UI.

**#164 Sign-in screen**
- Did: standalone component with loading, wrong-credential, network and validation states.
- Why\* (confirmed 22 Dec): built and tested without the app wiring, so it did not wait for the session work.
- Alternative: one large PR with screen, session and routing.

**#165 Session storage and expiry**
- Did: token and expiry in `sessionStorage` behind a `TokenStore`; the user is loaded with `GET /auth/me`, never stored.
- Why: decided in #133; a stored user could be outdated or edited.
- Alternative: `localStorage` (survives the tab) or an HttpOnly cookie (needs backend and CSRF work).

**#166 Local API dev proxy**
- Did: Vite forwards `/v1` to the backend.
- Why: same origin as nginx in production, so the backend needs no CORS.
- Alternative: enable CORS in the backend.

**#187 Sign-in, restore and role routing**
- Did: http mode starts with the session; each role sees its own pages; a failed check other than 401 keeps the token and offers Retry.
- Why: decided in #133; a short server error should not sign the user out.
- Alternative: sign out on any failed check. Note for the jury: hiding a screen is not access control, the API checks every request (ADR-006).

## 3. Waiter and kitchen

**#177 Send to kitchen and retry**
- Did: `POST /orders` with an `Idempotency-Key`; the draft is locked while sending; an unclear result can be retried with the same key and body.
- Why: no answer does not mean no order; the same key prevents a second order.
- Alternative: send again with a new key (risk of duplicates) or automatic retry (acts without the waiter).

**#178 Menu service for the waiter**
- Did: reads every page of active items; out-of-stock items stay visible.
- Why\* (confirmed 22 Dec): the waiter needs the whole menu and should see that a dish exists but cannot be ordered.
- Alternative: paging in the UI, or a new "all items" endpoint.

**#190 Shared order query filters**
- Did: status list, `createdBy`, `from`, `to`; the mock validates like the API.
- Why: several screens need the same filters (contract 0.3.0).
- Alternative: each screen builds its own query string.

**#191 Kitchen date filters and pagination**
- Did: Pending and Preparing from all dates, Ready only for today (Europe/Istanbul); Load more.
- Why: decided in #181; an old open order must not disappear.
- Alternative: show only today's orders in every column.

**#223 Retry window and per-user recovery**
- Did: Retry for 10 minutes; the unsettled order is stored per user in `sessionStorage`.
- Why: decided in #156; a reload must not lose the key.
- Alternative: keep it only in memory, or store it on the server.

**#227 New order against the API**
- Did: menu and Send to kitchen in http mode, with loading, error and empty states.
- Why\* (confirmed 22 Dec): completes the mock-to-API step using the services of #177 and #178.
- Alternative: keep one mock-only screen and a separate API screen.

**#232 Portions limit and removed dishes**
- Did: Add stays within the available portions; dishes that left the menu are noted.
- Why: two notes from the review of #227.
- Alternative: let the server reject with 409 or 422 only.

**#233 My open orders**
- Did: the signed-in waiter's open orders on New order.
- Why: the Figma frame `scr-02a` has one list.
- Alternative: a separate page only.

**#237 Cancel and late cancel**
- Did: cancel Pending; late cancel only with `ORDER_LATE_CANCEL` and a reason of 3–500 characters.
- Why: the order workflow: reserved stock is released, consumed stock is not restored.
- Alternative: hide the action without explanation instead of "Ask a manager to cancel".

**#248 Menu refresh and rejected retries**
- Did: the menu is read again after an order answer; a conclusive stock answer on Retry unlocks the draft.
- Why: portions must be current without reloading; the contract says no order exists then.
- Alternative: poll the menu all the time.

**#317 Waiter Orders screen and reused key**
- Did: own orders from `GET /orders`; `IDEMPOTENCY_KEY_REUSED` says the order exists and links to Orders; layout improvements.
- Why\* (confirmed 22 Dec): when a request is retried with a reused key, the waiter must be able to find the order that was already created, instead of creating a duplicate.
- Alternative: keep the draft locked and ask the waiter to check by hand.

## 4. Manager screens

**#136 New ingredient form**
- Did: name, unit, threshold; starts at 0; field errors; mock only at first.
- Why: opening stock is a separate adjustment, so every stock change has a record.
- Alternative: a starting stock field in the form.

**#211 Inventory and history from the API**
- Did: 50 rows per page, filters, movement history.
- Why\* (confirmed 22 Dec): server paging and filtering instead of loading everything.
- Alternative: load all rows and filter in the browser.

**#221 Audit log from the API**
- Did: 20 entries per page, newest first; loading, empty and error states.
- Why\* (confirmed 22 Dec): same service pattern as Inventory.
- Alternative: show the audit entries inside each order.

**#222 Recipes and versions**
- Did: recipe list, lines and version history, with page checks.
- Why\* (confirmed 22 Dec): same pattern as Inventory; an unexpected answer is rejected instead of shown.
- Alternative: trust the response types without checking.

**#224 New ingredient against the API**
- Did: `POST /ingredients`; a 201 counts only when its body is an ingredient; the page is read again.
- Why\* (confirmed 22 Dec): the table shows the server's real stock.
- Alternative: add the row in the browser from the form values.

**#226 Edit recipe**
- Did: publishes a new version with `PUT /recipes/{menuItemId}`.
- Why: new orders use the new version; older orders keep theirs.
- Alternative: change the recipe in place (history is lost).

**#229 Adjust stock**
- Did: signed change, reason from six values, optional note; only contract rules are checked in the client.
- Why: the server stays the authority.
- Alternative: enter the new total instead of the change.

**#236 Edit and deactivate ingredient**
- Did: full `PUT`, confirmation before `DELETE` (soft delete), unit locked while stock exists.
- Why: history and recipes keep their references; an unexpected answer is treated as unclear.
- Alternative: hard delete.

**#238 Menu items: create, edit, archive, restore**
- Did: New menu item page with its first recipe; archive instead of delete.
- Why: the Figma frames use a page; old orders keep their references.
- Alternative: a dialog, or create the item and recipe in two steps.

**#244 Active and today's orders**
- Did: two queries (open orders from every date; finished ones from today) merged; cancel flow shared with the waiter.
- Why: `from` applies to every status in one request.
- Alternative: load all orders and filter in the browser, or add a backend filter.

**#319 Low stock across all ingredients**
- Did: the banner reads `GET /inventory/low-stock-alerts`.
- Why: it looked only at the current table page before.
- Alternative: load every inventory page to count.

**#321 Staff permissions**
- Did: list, filters, activate or deactivate, late-cancel permission; only changed fields are sent.
- Why: contract 0.5.0 and the form rules of S4-03; no account creation or deletion in scope.
- Alternative: send the whole user object each time.

**#324 Name and unit in stock history**
- Did: History shows the name and unit carried by each movement.
- Why: older movements were shown as "Other ingredient" when the ingredient was not on screen.
- Alternative: load all ingredients to look up the names.

**#340 and #343 Stock history open state and scroll**
- Did: the History button uses the "Low stock only" style and is highlighted while the list is open; opening scrolls to the list once, a reload of an open history (for example after an adjustment) does not move the page; the "Stock history" heading gets the same padding as the other panel titles.
- Why: S4-41 smoke finding at 375 px: it was not clear that the history was open or where it appeared.
- Alternative: scroll on every load (the page would jump after each adjustment), or leave the button as it was.
- #343 (22 Dec) adds two tests for this, test-only, no production code: after an Adjust an open history is read again and shows the new movement without a second scroll, and closing and opening History scrolls again. The new tests were not checked against a deliberately broken scroll before the PR was opened; they pass on the current code. During review (22 Dec) Emre tried them locally against a broken scroll and both failed as expected: with a scroll on every load, the "no second scroll" test fails (2 calls instead of 1); with a scroll only on the first open, the "scrolls again" test fails (1 call instead of 2).
- Note for the jury: Figma shows History as a separate page with tabs and filters (`scr-04j`, `scr-04k`); the app uses an inline panel. This is listed in "Differences from Figma" in the user guide, which was merged in pull request #342 on 23 December.
- If asked why there is no Reservations tab: `GET /reservations` and `GET /reservations/{id}` do not exist in the backend. The Technical Lead and QA confirmed on 21 December that they are outside the Final scope (requirements freeze §8.2, comments on #310); the Product Owner froze the baseline. The reservation rules still apply and are tested; reservations show in the history as `RESERVE`, `RELEASE` and `CONSUME` rows.
- If asked why there are no filters (ingredient, order, type, date): the API supports them (`ingredientId`, `orderId`, `type`, `from`, `to` on `GET /inventory/movements`); the screen does not use them. The S4-37 task (#257) and US-13 ask for ingredient name and unit in the history, which is done (#324), and no acceptance criterion asks for filters. I found no recorded decision that removed them, so say "not in the acceptance criteria and listed as a difference", not "we decided against". Even the Figma prototype makes only the type filter interactive.

## 5. Backend (catalog)

**#152 Ingredient DTOs and validation**
- Did: DTOs from contract 0.3.0; names trimmed before validation; extra fields give 422.
- Why: decided in #135; a spaces-only name must be rejected.
- Alternative: ignore unknown fields.

**#170 Create and read services**
- Did: ingredient and stock row in one transaction; a unique violation becomes 409.
- Why: no ingredient without stock; the database decides uniqueness.
- Alternative: check the name before the insert (two requests can pass the check together).

**#174 Update and deactivation services**
- Did: full replace, unit change guarded by existing stock, soft deactivation with audit.
- Why\* (confirmed 22 Dec): quantities would change meaning if the unit changed under them.
- Alternative: convert the quantities to the new unit.

**#175 Menu services and catalog lock**
- Did: menu item and recipe version 1 in one transaction; lock used by order creation.
- Why: nothing is created if a step fails.
- Alternative: two separate calls with a cleanup on failure.

**#214 Bind `INGREDIENT_AUDIT`**
- Did: fixed a red `develop`: two PRs passed alone but together the API did not start.
- Why: two pull requests passed on their own but broke the API together, which is why updating a branch before merging is a useful rule.
- Alternative: revert one of the two PRs.

**#219 Ingredient and menu item endpoints**
- Did: controllers over the services, with roles and status codes from the contract.
- Why: services first, endpoints second, gave smaller reviews.
- Alternative: one PR per endpoint from database to controller.

**#234 Menu item update and archive**
- Did: `PUT` and `DELETE`; archiving locks the row and refuses items with open orders.
- Why: an order being created must not slip past the check.
- Alternative: check without a lock (race condition), or cancel the open orders.

## 6. Regression and hardening (Sprint 4)

**#309 Stable focus tests**
- Did: two checks wait for the focus.
- Why: the focus moves in an effect after the content appears; one test failed in CI.
- Alternative: move focus earlier in the component, or retry the whole test.

**#332 Idempotency keys without a secure context**
- Did: `randomUuid()` falls back to `crypto.getRandomValues()` on `http://<IP>`.
- Why: `crypto.randomUUID` does not exist there, so three actions sent nothing.
- Alternative: HTTPS in the stack (certificate warnings, changed one-command start) or a README restriction.

**#336 Frontend Sonar findings**
- Did: triaged the 35 open frontend findings: 5 fixed (`S4822` async `loadUser`, `S8786` `trimTrailingSlashes`, `S6848` menu links close the panel and Escape listener), 30 `S6843` accepted with a reason. Every decision is in `docs/architecture/frontend-debt-register.md`. No behavior change intended.
- Why: `S4822` was the only bug and the reason for reliability C. The explicit table roles keep the table semantics in the narrow-screen card layout. Not tested with a screen reader.
- Alternative: remove the roles to clear the 30 findings (loses table semantics on phones), or leave all 35 unreviewed.
- Result after the merge (`d59744c`): 30 open issues, all `S6843`; 0 bugs, reliability A, quality gate passed, coverage 94.5%. Emre accepted the exception. Checked on 23 Dec on `develop` (`a867e7f`) in SonarQube Cloud: 0 open issues, the 30 findings are marked Accepted, 0 bugs, reliability A, coverage 94.5%, quality gate passed.

**#342 UI smoke record and user guide**
- Did: a user guide with the screens of the three roles, the demo steps and the known limits, and a smoke record with 375 px and 768 px screenshots (29 in all); `frontend/README.md` and `figma-links.md` now say what http mode connects. Manual tour on `d59744c` (21-22 Dec, isolated stack, real API, PostgreSQL, jury fixture): checks 1 to 7 pass, 8 and 9 partly; main flows repeated on `c66e71b`. At the freeze, no file under `frontend/`, `backend/` or `api/` differed from `c66e71b` (checked against `d836958` and `433090b`). No code change.
- Why\* (confirmed 24 Dec): the demo and the defense need a record of what was clicked, on which revision, with what result, and an honest list of what was not checked.
- Alternative: a checklist without revision and results, or repeating the whole tour on each later commit; the code comparison shows the record still applies.
- Review: Bilgesu asked for two corrections before approving: the guide still said a real second device and Safari were not tested although Emre had checked an iPhone in #338, and the README said Staff permissions is not offered in http mode. Both were fixed in `873a6f3`; approved on 23 Dec, merged as `4d762fc`.
- Not covered by the manual pass: last-manager protection, sign-out and account-list paging. This record does not replace the verification on the release candidate and the final release.

## Known differences from Figma (for jury questions)

*Added on 22 December from a read-only comparison of the Figma prototype and the code; reviewed and confirmed by me on 22 December. The user guide lists them in "Differences from Figma" (pull request #342, merged on 23 December). Figma stays the reference (decided in #183).*

- **Orders & audit, audit log:** Figma shows the entity name (Rice, Menemen) and a description ("+5000 g · reason: Purchase received"). The app shows the entity type and the first 8 characters of its id, the action code, the previous status and the reason. Why: the contract has no entity name and the keys of `details` are not specified (API limit, not a screen choice).
- **Orders & audit, order list:** the panel is titled "Active & today's orders" (Figma: "Today's orders"): decided on 11 December in #135; an old open order must not disappear. Both lists have paging ("Load more", Newer/Older); Figma has none.
- **"Preview as" buttons:** a convenience of the Figma prototype for moving between roles; they are not part of the app screens. The only equivalent is the demo role preview of mock mode, which does not exist in `http` mode: there the role comes from sign-in and the API checks every request (ADR-006). It is not a permission bypass.
- **Staff permissions:** Figma shows only the late-cancel toggle for active waiters; the http mode screen (#321, contract 0.5.0, S4-03 form rules) also manages the account status, filters by role and status, pages by 20 and saves with Save/Undo. No account creation or deletion; a manager cannot deactivate their own account.
- **Inventory, History:** Figma shows History as a separate page with the tabs Stock movements and Reservations and filters (ingredient, order, type, date range); the app shows an inline panel below the stock list, without filters (the API supports them; no acceptance criterion asks for them) and without the Reservations tab. The Reservations read views (`GET /reservations`) are excluded from Final (requirements freeze §8.2). The button has the same style as "Low stock only" (Figma: blue and bold) and is highlighted while the list is open (#340).
- **Inventory, other:** the status filter (All / Active only / Inactive only) is not in Figma; Figma's "Out" badge is not in the app (0 available shows Low, because the low-stock count comes from the API field `lowStock`). These non-blocking UI differences were intentionally not changed before the freeze (decided on 22 December).
- **Recipes:** texts match Figma. The app adds price and description, an "Archived" badge and "Edit details" (not compared with `scr-06c`–`06h`).
- **Mock mode vs http mode:** the demo and the smoke tour use http mode. Mock mode is the closest to Figma but is not interactive everywhere (Staff toggle, Adjust, Cancel, New menu item are disabled, History is missing) and does not model stock, reservations or concurrency; passing mock tests are not evidence for those.

## 7. Live walkthrough

*Checked on release candidate `433090b` on 24 December 2026, at API level and with targeted UI checks. A full click-through of the demo in the UI and the verification on the final release (26 December) are still pending, so this is not yet the evidence the issue asks for.*

**What was run**
- Revision: `develop` `433090b5889fe8b30b52ea3088033ca9344c2582` (the commit after #353), checked out on its own; the images were built from it.
- Environment: Windows 11, Docker 29.10.1, an isolated Compose stack with its own project and volumes, the real API, PostgreSQL 18.7, database `pantrychef_s4_jury_demo`, `VITE_ORDERS_MODE=http`. The jury fixture was loaded with the host-side loader (`PASS`, Tomato 1000 g). The loader ran with Node 24.19.0; `.nvmrc` says 26.14.0.
- Method: HTTP calls to the API with the jury accounts for the scenarios, and targeted UI checks in headless Chrome. The stack was removed afterwards.
- Starting point: 6 accounts, 54 ingredients, Tomato 1000 g on hand, no orders.

**Scenarios A, B and C (API level)**. Tomato in grams: on hand / reserved / available.

| Step | HTTP | Order status | Tomato |
|---|---|---|---|
| A: waiter creates one Tomato Soup order | 201 | PENDING | 1000 / 300 / 700 |
| A: chef starts preparation | 200 | PREPARING | 700 / 0 / 700 |
| A: chef marks it ready | 200 | READY | 700 / 0 / 700 |
| B: second order | 201 | PENDING | 700 / 300 / 400 |
| B: waiter cancels while Pending | 200 | CANCELLED | 700 / 0 / 700 |
| C: third order | 201 | PENDING | 700 / 300 / 400 |
| C: chef starts preparation | 200 | PREPARING | 400 / 0 / 400 |
| C: waiter without the permission cancels | 403 `LATE_CANCEL_NOT_PERMITTED` | PREPARING | 400 / 0 / 400 |
| C: authorized waiter cancels without a reason | 422 `CANCELLATION_REASON_REQUIRED` | PREPARING | 400 / 0 / 400 |
| C: authorized waiter cancels with a reason | 200 | CANCELLED | 400 / 0 / 400 |
| C: the same cancel again | 409 `INVALID_STATUS_TRANSITION` | CANCELLED | 400 / 0 / 400 |

- Consumed stock is not restored by the late cancellation: Tomato stays at 400 g.
- A waiter without the permission gets 403 also when the reason is missing (403 is checked before 422).
- On a fourth order, a manager's late cancellation with a reason also returned 200.

**Targeted UI checks (headless Chrome, http mode)**
- A waiter without the permission sees "Ask a manager to cancel" in the row of a Ready order, with no cancel button.
- When the permission was removed during the session, the late cancel attempt showed "You can't cancel order #5 because the kitchen has already started it. Ask a manager to cancel it." with the code `LATE_CANCEL_NOT_PERMITTED`. The order stayed Preparing.
- An authorized waiter gets a dialog that says consumed ingredients are not returned to stock and asks for a reason of 3 to 500 characters. With a reason the cancellation succeeded (200) and the row showed Cancelled.
- A manager opening their own account sees "Deactivate account" disabled with "You cannot deactivate your own account." The API answers the same request with `409 CANNOT_DEACTIVATE_SELF`.
- A waiter calling `PUT /users/{userId}` gets 403 `FORBIDDEN`. A manager sending a `role` field to `PUT /users/{userId}` (tested on the manager's own account) gets 422 `VALIDATION_FAILED`, because the endpoint does not accept a role.

**What cannot be shown live**
- `LAST_ACTIVE_MANAGER` protects the last active manager in general: deactivating an active manager is refused when no other active manager would stay active. `users-http.integration.spec.ts` covers this rule on PostgreSQL, and `users-concurrency.integration.spec.ts` covers the specific case of two managers deactivating each other at the same time; neither was run in this check. The rule cannot be shown with the jury fixture: it has one manager, and the check for the caller's own account runs first, so the answer is `CANNOT_DEACTIVATE_SELF`. In a test with a temporary second manager the second request was refused with 401 (the account was already deactivated) and one manager stayed active. In the defense, say it is verified by backend tests, not shown live.

**Not covered yet**
- A full click-through of scenarios A, B and C in the UI (placing the orders on screen, the kitchen board, the manager screens) on the release candidate.
- The end-to-end suite on this revision.
- The verification on the final release (26 December), the fallback recording and the 25 December rehearsal record.
- Test data in the disposable database was changed during the run: Tomato was set back to 1000 g after the scenarios, a temporary manager was added for the test above, and permissions and account status were switched and restored. The stack was deleted, so none of it remains.
