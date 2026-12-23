# PantryChef – User Guide and UI Smoke Record (S4-41)

| Field | Value |
|---|---|
| Task | S4-41 Final UI Smoke & User Documentation ([#261](https://github.com/seng321-7th-team/PantryChef/issues/261)) |
| Owner | Tuğçe Çevik |
| Reviewer | Bilgesu Nacak |
| Status | Full smoke tour done on `d59744c`; the main flows were repeated on develop `c66e71b` on 22 December (section 5). At the freeze (23 December, 20:08) develop `d836958` was compared with `c66e71b`: no change in `frontend/`, `backend/` or `api/` (section 7) |

## 1. Sources

- [Figma design file, page "03 Screens v2"](https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-2)
- [Clickable prototype, from the login frame](https://www.figma.com/proto/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-1614&p=f&scaling=min-zoom&content-scaling=fixed&page-id=45%3A2&starting-point-node-id=45%3A1614&show-proto-sidebar=1)
- [Figma links and frame list](figma-links.md)
- [User flows U1–U12](user-flows.md)
- [Final demo fixtures](../sprint4-demo-fixtures.md)

## 2. Screens by role

Every user signs in first (`scr-01-login`). Each role sees only its own menu; the API checks every request.

| Role | Screen | Address | What the user does | Figma | User flow |
|---|---|---|---|---|---|
| All | Sign in | `#/` | Sign in; sign in again after the session expires | `scr-01`, `01b`, `01c` | U1a |
| Waiter | New order | `#/waiter/new-order` | Pick dishes with portions available, set a table, send to the kitchen, follow and cancel own open orders | `scr-02a`–`02d` | U1, U2 |
| Waiter | Orders | `#/waiter/orders` | Own active and today's orders; cancel; late cancel only with the permission | `scr-05c`, `05f`–`05h` | U2 |
| Chef | Kitchen | `#/chef/kitchen` | Move orders from Pending to Preparing to Ready; the board updates every 20 s | `scr-03a`–`03e` | U3, U4 |
| Manager | Inventory | `#/manager/inventory` | Stock levels, low-stock banner and filter, create, edit, deactivate, adjust, history | `scr-04a`–`04i`; History: see section 4 | U5, U6, U10 |
| Manager | Recipes | `#/manager/recipes` | Menu items, recipe versions, edit a recipe, archive and restore | `scr-06a`, `06b` | U8 |
| Manager | New menu item | `#/manager/recipes/new` | Create a menu item with its first recipe | `scr-06c`, `06e`, `06f`, `06h` | U11 |
| Manager | Orders & audit | `#/manager/orders` | Active and today's orders, cancel and late cancel, audit log | `scr-05a`, `05b`, `05d`, `05e` | U7 |
| Manager | Staff permissions | `#/manager/staff` | List and filter accounts, activate or deactivate, grant or remove late cancel | `scr-08a` (more than Figma shows: see section 4) | U12 |

## 3. Demo steps

The full presentation order, preparation and fallback are in the jury runbook (S4-12, [#327](https://github.com/seng321-7th-team/PantryChef/pull/327), still a draft: check the section numbers again after it is merged). These are only the screen steps. Start the stack and load the jury fixture as the runbook and the README describe. Accounts: `demo_manager`, `demo_chef`, `demo_waiter`, `demo_waiter_late_cancel`.

1. Manager, Inventory: note the Tomato stock.
2. Waiter, New order: send one Tomato Soup order. Manager: the amount is reserved, not deducted.
3. Chef, Kitchen: Preparing, then Ready. Manager: the stock is deducted once; History shows name and unit.
4. Waiter: send a second order and cancel it while Pending. The reservation is released.
5. Third order: sign in as `demo_waiter_late_cancel` and send it (the waiter screens list only the signed-in waiter's own orders, so this waiter does not see orders of `demo_waiter`). Chef starts it. The waiter now sees "Late cancel" and can cancel with a reason. A waiter without the permission (`demo_waiter`) sees "Ask a manager to cancel" on a Preparing order. Consumed stock does not come back.
6. Manager, Orders & audit: the audit entry of the late cancel.
7. Manager, Recipes and Staff permissions: show a recipe version and the late-cancel setting. Do the Staff change last: if `demo_waiter` gets the permission, it also sees "Late cancel" from then on.

Expected stock numbers for steps 1–5 are in section 7 of the runbook.

## 4. Known limitations (initial)

Recheck each one on the release candidate.

**Scope**
- No account creation, role change, password management or account deletion in the app.
- The only permission is `ORDER_LATE_CANCEL`.

**Not covered by the manual smoke pass**
- Staff permissions: the last-manager protection, sign-out and the paging of the account list were not checked. The jury data has 6 accounts, and the list pages at 20.

**Differences from Figma**
- Inventory History: Figma (`scr-04j`, `scr-04k`) shows a page of its own with the tabs Stock movements and Reservations and filters for ingredient, order, type and date. The app shows the history as a panel below the stock list, newest first, with Newer and Older paging and no filters. The Reservations tab is not built: the reservation read operations are outside the Final scope ([freeze record, section 8.2](../sprint4-requirements-freeze.md)).
- Staff permissions: Figma (`scr-08a`) shows only the active waiters and one late-cancel toggle. The app lists all accounts with role and account filters, and each row opens a Manage dialog (late cancel with Save and Undo, activate or deactivate; a manager cannot deactivate their own account). Figma has no frames for these parts.
- Inventory status filter: the app has a list next to "Low stock only" with All ingredients, Active only and Inactive only. Figma (`scr-04a`, `scr-04i`) has no such list.
- Inventory status badge: Figma (`scr-04a`) shows a red "Out" badge for an ingredient with nothing available. The app shows only Low, OK or Inactive, so an ingredient with nothing available shows Low.
- The Inventory History button has the same plain look as "Low stock only" (blue text in Figma) and is highlighted while the list is open, which Figma does not show.
- Orders & audit: Figma (`scr-05a`) titles the list "Today's orders" and shows the name of the affected ingredient or menu item and a description in each audit entry (for example "+5000 g · reason: Purchase received"). The app titles it "Active & today's orders" (decided in [#135](https://github.com/seng321-7th-team/PantryChef/issues/135): an open order from an earlier day must not disappear) and shows, for each audit entry, the type and the first 8 characters of the id, the action, the previous status and the reason. The API contract has no entity name and does not specify the keys of `details`. Both lists have paging (Load more; Newer and Older); Figma has none.
- "Preview as" in Figma (`scr-05a`) is a convenience of the prototype and is not part of the app screens. Mock mode has a demo role preview; in http mode the role comes from the sign-in and the API checks every request.
- Recipes: the texts are as in Figma (`scr-06a`). The app also shows the price and description, an Archived badge and an Edit details button (archive and restore); `scr-06a` does not show them.

**Deployment and browsers**
- Plain HTTP on one machine; no HTTPS in this release (IR-10, ADR-003).
- The fix for opening the app as `http://<IP>` ([#332](https://github.com/seng321-7th-team/PantryChef/pull/332)) was checked in Chromium in Docker for this record. On 23 December Emre also checked it on a real second device ([#338 comment](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7996181759)): an iPhone 12 with Safari on the same Wi-Fi, opened over plain `http` with the PC's local IP, `develop` `c1ab597`. Sign-in, placing an order and cancelling it worked as `demo_waiter`. Not checked on a phone: the manager and chef screens, other browsers and the release candidate.
- CI runs the E2E tests in Chromium and Firefox over `http://127.0.0.1`.
- No screen reader test was run.

**Behavior**
- Kitchen board and Manager's active orders update by polling every 20 s, not instantly.
- After an unclear order send, Retry is possible for 10 minutes from the first send.
- The session is kept per browser tab (`sessionStorage`).
- Kitchen board: the banner after a move (for example "Order #5 moved to Preparing.") stays until the next action; a refresh of the board does not clear it (seen on `c66e71b`).
- The Ready list shows only orders created today (Europe/Istanbul). An order created before midnight and marked ready after it leaves the Kitchen board at once (seen on `d59744c`: created 23:57, ready 00:06).
- Orders & audit: the audit log does not reload after a cancellation on the same page; the new entry appears only after the page is loaded again (seen on `d59744c`).
- Recipes, Version history: as in Figma (`scr-06a`), every non-current version reads "Kept by existing orders created with vN". The text is fixed and does not check whether an order used that version (v2 in this run, none did).
- New menu item and Edit recipe: the ingredient list is one plain select with all active ingredients (55 in the tour database: the 54 of the jury data plus the new ingredient of row 6 in section 5.1). At 375 px the list is long; Tomato is at the end. Typing the first letters selects it.
- New menu item at 768 px: the quantity box is narrow.

**UI observations from 19 December** (seen on `864c62c`, not rechecked)
- Fixed after the tour in [#340](https://github.com/seng321-7th-team/PantryChef/pull/340) (`dcd8ae9`): the Inventory History button now shows when the list is open, the page scrolls to the list once, and the "Stock history" heading no longer touches the card edge at 375 px. Seen on `d59744c` before the fix; checked again on `a202843` (row 6 of section 5).
- "Low stock only" with "Inactive only" does not say that low stock covers active ingredients only.
- At 375 px the pagination wraps: "Next" drops below "Previous" (seen again on `d59744c`).
- On desktop, the arrow of the "All ingredients" select is very close to its text.

## 5. Smoke record

### 5.1 Tour on `d59744c` (21 to 22 December)

| Field | Value |
|---|---|
| Tested commit SHA | `d59744cbbab3d820735b7df37c27a7aea08c9354` |
| Date and tester | 21 to 22 December 2026, Tuğçe Çevik |
| Environment (OS, Docker, browser, database name) | Windows 11, Docker 29.10.1, Compose 5.8.1, Chrome (device emulation at 375 and 768 px), `pantrychef_s4_jury_demo` |
| Fixture and loader result | PASS (jury, Tomato 1000 g); loader run with Node 24.19.0, not 26 |

| # | Role | Check | Result |
|---|---|---|---|
| 1 | All | Sign in, wrong password message, sign out, session expiry | OK: wrong password message, sign-in and session expiry (after the 3600 s token lifetime the waiter tab showed "Your session has expired. Sign in again to continue."). Sign out returns to an empty sign-in form ([`signed-out-375.png`](s4-41-screenshots/signed-out-375.png); the screenshot does not show which account was signed out; the Menu → Sign out click itself was not captured) |
| 2 | Waiter | New order: send, out-of-stock dish, shortage message | OK: order #1 (table 10, 1 Tomato Soup) sent; reserved 300 g, on hand 1000 g, available 700 g, 2 portions left. After order #4 Tomato Soup shows "Out of stock" and cannot be added. The screen stops at the available portions: Add and + become disabled when the basket reaches them ([`new-order-limit-reached-768.png`](s4-41-screenshots/new-order-limit-reached-768.png)), so the message only appears when stock changes meanwhile. Shortage message, with two tabs competing for the same stock: the second order is refused with "Order not sent: not enough stock" (Tomato: needs 300 g, only 100 g available, code INSUFFICIENT_STOCK), nothing reserved, basket kept ([`shortage-message-375.png`](s4-41-screenshots/shortage-message-375.png), [`shortage-message-768.png`](s4-41-screenshots/shortage-message-768.png)) |
| 3 | Waiter | Orders: list, pending cancel, late cancel with and without permission | OK: own orders listed; pending cancel releases the reservation; without the permission a Preparing order shows "Ask a manager to cancel"; `demo_waiter_late_cancel` cancelled order #4 with a reason |
| 4 | Chef | Kitchen: Pending → Preparing → Ready, automatic update, conflict message | OK: order #1 Pending → Preparing → Ready. Conflict message: starting order #5 in a second kitchen tab shows "Order #5 was already started. The board has been refreshed." (code INVALID_STATUS_TRANSITION, HTTP 409 in the browser console) and the board shows #5 under Preparing ([`kitchen-conflict-375.png`](s4-41-screenshots/kitchen-conflict-375.png), [`kitchen-moved-to-preparing-768.png`](s4-41-screenshots/kitchen-moved-to-preparing-768.png)). Automatic update: new orders appeared on the board without a reload (observed by the tester, no screenshot of the moment) |
| 5 | Manager | Inventory: low-stock banner and filter, paging | OK: paging (page 2 of 2, 54 ingredients, before row 6 added one); banner shows 51 low ingredients; with "Low stock only" every row is Low (51 ingredients, 2 pages, [`inventory-low-only-page1-end-768.png`](s4-41-screenshots/inventory-low-only-page1-end-768.png)); with it off, OK and Inactive rows appear on the last pages ([`inventory-all-ok-and-inactive-768.png`](s4-41-screenshots/inventory-all-ok-and-inactive-768.png)); the Inactive filter lists the deactivated ingredients first |
| 6 | Manager | Inventory: new, edit, deactivate, Adjust dialog, history | OK. The tour ran on `d59744c`. The History fix from #340 (`dcd8ae9`) was checked again on merged develop `a202843` (22 December, Tuğçe Çevik, isolated stack `pantrychef_s4_jury_demo`, Chrome, 375 and 768 px). The History button is highlighted while the list is open ([`history-open-375.png`](s4-41-screenshots/history-open-375.png), [`history-open-768.png`](s4-41-screenshots/history-open-768.png)) and plain when it is closed. The page shows the Stock history section with its heading inside the card ([`history-panel-375.png`](s4-41-screenshots/history-panel-375.png), [`history-panel-768.png`](s4-41-screenshots/history-panel-768.png)). With the history open, an Adjust of Tomato (+20 g, purchase received; 1010 g to 1030 g, one `ADJUSTMENT` movement in the database) reloaded the data. The new movement is at the top of the history. The page stayed at the end of the ingredient list and the "Stock history" heading is in the middle of the screen, so there was no second scroll to the history ([`history-open-after-adjust-375.png`](s4-41-screenshots/history-open-after-adjust-375.png)). The tester saw no second scroll; the screenshot only shows where the page ended up. History shows ingredient name, unit and reserved, released and consumed movements. New ingredient, edit (threshold 50 to 80) and Adjust (+500 g, purchase received) OK. A second +500 g adjustment of Tomato was a slip; Tomato is now at 600 g. Deactivate OK: the ingredient shows Inactive and is listed under "Inactive only" |
| 7 | Manager | Recipes: edit recipe, new menu item, archive and restore | OK: edit recipe (v2, then v3 back to Tomato), archive and restore of Tomato Soup; new menu item `Smoke Test Soup` (50 TRY, Tomato 200 g) created with recipe v1. In this run the ingredient of v2 was changed to S4 Demo Low Stock 001 by hand |
| 8 | Manager | Orders & audit: cancel, late cancel, audit log | Partly: manager late cancel of order #3 with a reason OK; stock stays 400 g; audit entry `ORDER_LATE_CANCELLED` with the reason appears after reloading the page, not before (see limitations) |
| 9 | Manager | Staff permissions: paging, filters, Manage dialog, last-manager and self protection | Partly: list, Manage dialog, Deactivate and Activate account for `demo_chef` OK; late cancel grant and revoke for `demo_waiter` OK (Unsaved change, Undo/Save; list and DB follow); Deactivate is disabled for the signed-in manager ("You cannot deactivate your own account."); role and account filters OK (Managers + Active only, Waiters, All roles + Active only). Paging was not seen (only 6 accounts); last-manager protection and sign-out were not checked in this pass (see section 4) |

These rows also cover screens that S4-39 (#259) did not check by hand (rows 2, 3, 6 and 9).

### 5.2 Repeat on develop `c66e71b` (22 December)

| Field | Value |
|---|---|
| Tested commit SHA | `c66e71bc4815fa94e104835b216d6a8746674597` (develop after #343) |
| Date and tester | 22 December 2026, Tuğçe Çevik |
| Environment | Windows 11, Docker, Chrome (device emulation at 375 and 768 px), fresh isolated stack built from that commit, database `pantrychef_s4_jury_demo`, `VITE_ORDERS_MODE=http` |
| Fixture and loader result | PASS (jury, Tomato opening stock 1000 g); loader run with Node 24.19.0, not 26 |

This was a shorter tour of the main flows, not a full rerun of section 5.1. Not repeated: session expiry, the shortage message, the Kitchen conflict message, Inventory paging and filters, Inventory new, edit and deactivate, recipe edit, archive and new menu item, Staff paging.

| # | Role | Check | Result |
|---|---|---|---|
| 1 | Manager | Inventory: Adjust with History open | OK: +10 g (purchase received) with History open; History stays highlighted and the page did not scroll to the history again (the tester's observation, as in section 5.1 row 6) |
| 2 | Waiter, Chef | Order #1 (`demo_waiter`, table 10): send, Preparing, Ready | OK: 300 g reserved, then consumed once; History shows Reserved and Consumed with ingredient name and unit |
| 3 | Waiter | Orders #2 and #3: cancel while Pending | OK: the reservation was released (Released rows in History); audit entry `ORDER_CANCELLED` (reason shown when one was typed) |
| 4 | Waiter | Order #4 in Preparing, `demo_waiter` without the permission | OK: "Ask a manager to cancel" |
| 5 | Waiter | Order #5 (`demo_waiter_late_cancel`, table 15): cancel while Pending shows Cancel, in Preparing shows "Late cancel" | OK: cancelled with a reason; audit entry `ORDER_LATE_CANCELLED`, previous status PREPARING, reason shown; the consumed 300 g did not come back (on hand 110 g, reserved 0, Tomato Low, Tomato Soup "Out of stock" and not orderable); the Kitchen board refreshed by itself |
| 6 | Manager | Orders & audit | OK: all orders with "Created by" and the Late cancel action on active ones; audit entries as above |
| 7 | Manager | Recipes (viewed) | OK: Tomato Soup v1, 80.00 TRY, Tomato 300 g, Edit details, Edit recipe, New menu item |
| 8 | Manager | Staff permissions | OK: 6 accounts with role, account status and late cancel; Late cancel for `demo_waiter` set to On: "Changes to Demo Waiter saved." (`user_permissions` row and audit entry `USER_PERMISSIONS_CHANGED` in the database); `demo_waiter` then saw "Late cancel" on its Preparing order; set back to Off, the waiter sees "Ask a manager to cancel" again. Manage `demo_manager`: "You cannot deactivate your own account." with Deactivate disabled, and the account stayed active in the database. Paging not seen (6 accounts) |

The waiter screens list only the signed-in waiter's own orders, so `demo_waiter_late_cancel` did not see orders #1 to #4 (created by `demo_waiter`). This is by design (SRS: waiters see their own orders).

If the freeze commit differs from `c66e71b` in `frontend/`, `backend/` or `api/`, the affected rows must be repeated. If only documents differ, this record stays valid for that commit.

## 6. Responsive screenshots

The 16 screenshots in this table were taken on develop `c66e71b` (22 December). The other screenshots in `s4-41-screenshots/` (history, conflict, shortage, limit and similar) come from `d59744c` and `a202843`, as named in section 5.1.

| Screen | 375 px | 768 px |
|---|---|---|
| Sign in | [`signin-375.png`](s4-41-screenshots/signin-375.png) | [`signin-768.png`](s4-41-screenshots/signin-768.png) |
| New order | [`new-order-375.png`](s4-41-screenshots/new-order-375.png) | [`new-order-768.png`](s4-41-screenshots/new-order-768.png) |
| Waiter Orders | [`waiter-orders-375.png`](s4-41-screenshots/waiter-orders-375.png) | [`waiter-orders-768.png`](s4-41-screenshots/waiter-orders-768.png) |
| Kitchen | [`kitchen-375.png`](s4-41-screenshots/kitchen-375.png) | [`kitchen-768.png`](s4-41-screenshots/kitchen-768.png) |
| Inventory | [`inventory-375.png`](s4-41-screenshots/inventory-375.png) | [`inventory-768.png`](s4-41-screenshots/inventory-768.png) |
| Recipes | [`recipes-375-restored.png`](s4-41-screenshots/recipes-375-restored.png) | [`recipes-768-restored.png`](s4-41-screenshots/recipes-768-restored.png) |
| Orders & audit | [`orders-audit-375.png`](s4-41-screenshots/orders-audit-375.png) | [`orders-audit-768.png`](s4-41-screenshots/orders-audit-768.png) |
| Staff permissions | [`staff-375.png`](s4-41-screenshots/staff-375.png) | [`staff-768.png`](s4-41-screenshots/staff-768.png) |

## 7. UI, API and documentation match

Open points for the release candidate:

- [x] Retake the two Inventory main-screen screenshots (375 and 768 px) on develop after #340 (`dcd8ae9` or later). Done on `c66e71b`; all 16 screenshots in section 6 are from that commit.
- [x] Compare the freeze commit with `c66e71b` for `frontend/`, `backend/` and `api/`. If they differ, repeat the affected rows of section 5.2 and retake the affected screenshots.
  - Pre-freeze check on 23 December at 14:18 (Türkiye time), develop `a867e7f`: no file under `frontend/`, `backend/` or `api/` differs from `c66e71b`, and no open pull request changes code in these folders. This does not replace the check at the freeze (23 December, 20:00); repeat it with `gh api repos/seng321-7th-team/PantryChef/compare/c66e71bc4815fa94e104835b216d6a8746674597...develop` and look at the changed paths.
  - Check at the freeze on 23 December at 20:08 (Türkiye time), develop `d836958`: no file under `frontend/`, `backend/` or `api/` differs from `c66e71b`. Five commits are newer than `c66e71b`; none of them changes these folders. The record stays valid for that commit, so no row was repeated.
- [x] `frontend/README.md` said that several waiter and manager screens are not connected in http mode and that Staff permissions is not offered there. Fixed in this change; the "What works in this build" table now says where http mode differs from mock mode.
