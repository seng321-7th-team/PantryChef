# Frontend debt register – S4-40

| Field | Value |
|---|---|
| Task | S4-40 Frontend Sonar & Regression Hardening ([#260](https://github.com/seng321-7th-team/PantryChef/issues/260)) |
| Owner | Tuğçe Çevik |
| Reviewer | Emre Boz |
| Date | 2026-12-21 |
| Status | In review |

## 1. Scope and baseline

The findings of `frontend/src`. The analysis and its settings are described in
[`sonarqube.md`](../devops/sonarqube.md), section 5.

- **Baseline:** commit `40b2a50`, 30 findings in the frontend code. All 30 were still open before this change.
- **Current:** `develop` at `b7dfa33`, 35 open findings. The 5 extra ones are `typescript:S6843` in
  `StaffPage.tsx`, which was added after the baseline.

## 2. Decisions

| Rule | Findings | Decision | Reason and change |
|---|---|---|---|
| `S4822` (bug) | 1 | Fix | `loadUser` is `async` and awaits the loader, so a synchronous throw and a rejected request take one path. |
| `S8786` | 2 | Fix | Trailing slashes are removed by `trimTrailingSlashes`, a loop, instead of a regular expression. |
| `S6848` | 2 | Fix | The links of the menu panel close it themselves. The Escape listener is attached to the header element while the menu is open. The behavior is the same. |
| `S6843` | 30 | Accept | See below. |

**`S6843`, `<td role="cell">`.** At narrow widths the order, staff, stock and history tables are shown as
cards, so the CSS changes the display of the table elements. Some browsers then drop the table semantics.
The tables therefore state their roles explicitly on every level, so that screen readers still get the
column headers (`frontend/README.md`, "Narrow screens: lists and recipes"). The rule reports only the
cell role. It is kept so that the roles stay complete. No screen reader test was run for this decision.

- Owner of the exception: Tuğçe Çevik. Date: 2026-12-21. Needs the review of the reviewer above.
- Revisit if the card layout stops changing the display of the table elements.
- The findings are not marked as accepted in SonarQube Cloud by this change.

## 3. Findings (35)

File and line are those of `b7dfa33`. "Baseline" says whether the finding is one of the 30 of `40b2a50`.

| # | Sonar key | Rule | File:line | Baseline | Decision |
|---|---|---|---|---|---|
| 1 | [`AaJ2Q6rEChpEuRTYu0Bs`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6rEChpEuRTYu0Bs&open=AaJ2Q6rEChpEuRTYu0Bs) | `typescript:S4822` | `session/session.ts:185` | Yes | Fix |
| 2 | [`AaJ2Q6q-ChpEuRTYu0Br`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6q-ChpEuRTYu0Br&open=AaJ2Q6q-ChpEuRTYu0Br) | `typescript:S8786` | `api/httpClient.ts:62` | Yes | Fix |
| 3 | [`AaJ2Q6rGChpEuRTYu0Bt`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6rGChpEuRTYu0Bt&open=AaJ2Q6rGChpEuRTYu0Bt) | `typescript:S8786` | `navigation/routes.ts:89` | Yes | Fix |
| 4 | [`AaJ2Q6q4ChpEuRTYu0Bp`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6q4ChpEuRTYu0Bp&open=AaJ2Q6q4ChpEuRTYu0Bp) | `typescript:S6848` | `components/AppHeader.tsx:56` | Yes | Fix |
| 5 | [`AaJ2Q6q4ChpEuRTYu0Bq`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6q4ChpEuRTYu0Bq&open=AaJ2Q6q4ChpEuRTYu0Bq) | `typescript:S6848` | `components/AppHeader.tsx:73` | Yes | Fix |
| 6 | [`AaKJA33b9O4JGqD7bY9f`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaKJA33b9O4JGqD7bY9f&open=AaKJA33b9O4JGqD7bY9f) | `typescript:S6843` | `features/manager/StaffPage.tsx:106` | New | Accept |
| 7 | [`AaKJA33b9O4JGqD7bY9g`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaKJA33b9O4JGqD7bY9g&open=AaKJA33b9O4JGqD7bY9g) | `typescript:S6843` | `features/manager/StaffPage.tsx:110` | New | Accept |
| 8 | [`AaKJA33b9O4JGqD7bY9h`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaKJA33b9O4JGqD7bY9h&open=AaKJA33b9O4JGqD7bY9h) | `typescript:S6843` | `features/manager/StaffPage.tsx:114` | New | Accept |
| 9 | [`AaKJA33b9O4JGqD7bY9i`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaKJA33b9O4JGqD7bY9i&open=AaKJA33b9O4JGqD7bY9i) | `typescript:S6843` | `features/manager/StaffPage.tsx:118` | New | Accept |
| 10 | [`AaKJA33b9O4JGqD7bY9j`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaKJA33b9O4JGqD7bY9j&open=AaKJA33b9O4JGqD7bY9j) | `typescript:S6843` | `features/manager/StaffPage.tsx:122` | New | Accept |
| 11 | [`AaJ2Q6qvChpEuRTYu0Be`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6qvChpEuRTYu0Be&open=AaJ2Q6qvChpEuRTYu0Be) | `typescript:S6843` | `features/manager/StaffPermissionsPage.tsx:65` | Yes | Accept |
| 12 | [`AaJ2Q6qvChpEuRTYu0Bf`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6qvChpEuRTYu0Bf&open=AaJ2Q6qvChpEuRTYu0Bf) | `typescript:S6843` | `features/manager/StaffPermissionsPage.tsx:69` | Yes | Accept |
| 13 | [`AaJ2Q6qvChpEuRTYu0Bg`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6qvChpEuRTYu0Bg&open=AaJ2Q6qvChpEuRTYu0Bg) | `typescript:S6843` | `features/manager/StaffPermissionsPage.tsx:73` | Yes | Accept |
| 14 | [`AaJ2Q6qvChpEuRTYu0Bh`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6qvChpEuRTYu0Bh&open=AaJ2Q6qvChpEuRTYu0Bh) | `typescript:S6843` | `features/manager/StaffPermissionsPage.tsx:77` | Yes | Accept |
| 15 | [`AaJ2Q6pcChpEuRTYu0BQ`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6pcChpEuRTYu0BQ&open=AaJ2Q6pcChpEuRTYu0BQ) | `typescript:S6843` | `features/manager/StockHistory.tsx:108` | Yes | Accept |
| 16 | [`AaJ2Q6pcChpEuRTYu0BR`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6pcChpEuRTYu0BR&open=AaJ2Q6pcChpEuRTYu0BR) | `typescript:S6843` | `features/manager/StockHistory.tsx:115` | Yes | Accept |
| 17 | [`AaJ2Q6pcChpEuRTYu0BS`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6pcChpEuRTYu0BS&open=AaJ2Q6pcChpEuRTYu0BS) | `typescript:S6843` | `features/manager/StockHistory.tsx:119` | Yes | Accept |
| 18 | [`AaJ2Q6pcChpEuRTYu0BT`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6pcChpEuRTYu0BT&open=AaJ2Q6pcChpEuRTYu0BT) | `typescript:S6843` | `features/manager/StockHistory.tsx:124` | Yes | Accept |
| 19 | [`AaJ2Q6pcChpEuRTYu0BU`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6pcChpEuRTYu0BU&open=AaJ2Q6pcChpEuRTYu0BU) | `typescript:S6843` | `features/manager/StockHistory.tsx:129` | Yes | Accept |
| 20 | [`AaJ2Q6pcChpEuRTYu0BV`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6pcChpEuRTYu0BV&open=AaJ2Q6pcChpEuRTYu0BV) | `typescript:S6843` | `features/manager/StockHistory.tsx:134` | Yes | Accept |
| 21 | [`AaJ2Q6pcChpEuRTYu0BW`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6pcChpEuRTYu0BW&open=AaJ2Q6pcChpEuRTYu0BW) | `typescript:S6843` | `features/manager/StockHistory.tsx:138` | Yes | Accept |
| 22 | [`AaJ2Q6qqChpEuRTYu0BX`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6qqChpEuRTYu0BX&open=AaJ2Q6qqChpEuRTYu0BX) | `typescript:S6843` | `features/manager/StockTable.tsx:66` | Yes | Accept |
| 23 | [`AaJ2Q6qqChpEuRTYu0BY`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6qqChpEuRTYu0BY&open=AaJ2Q6qqChpEuRTYu0BY) | `typescript:S6843` | `features/manager/StockTable.tsx:70` | Yes | Accept |
| 24 | [`AaJ2Q6qqChpEuRTYu0BZ`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6qqChpEuRTYu0BZ&open=AaJ2Q6qqChpEuRTYu0BZ) | `typescript:S6843` | `features/manager/StockTable.tsx:77` | Yes | Accept |
| 25 | [`AaJ2Q6qqChpEuRTYu0Ba`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6qqChpEuRTYu0Ba&open=AaJ2Q6qqChpEuRTYu0Ba) | `typescript:S6843` | `features/manager/StockTable.tsx:84` | Yes | Accept |
| 26 | [`AaJ2Q6qqChpEuRTYu0Bb`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6qqChpEuRTYu0Bb&open=AaJ2Q6qqChpEuRTYu0Bb) | `typescript:S6843` | `features/manager/StockTable.tsx:91` | Yes | Accept |
| 27 | [`AaJ2Q6qqChpEuRTYu0Bc`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6qqChpEuRTYu0Bc&open=AaJ2Q6qqChpEuRTYu0Bc) | `typescript:S6843` | `features/manager/StockTable.tsx:98` | Yes | Accept |
| 28 | [`AaJ2Q6qqChpEuRTYu0Bd`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6qqChpEuRTYu0Bd&open=AaJ2Q6qqChpEuRTYu0Bd) | `typescript:S6843` | `features/manager/StockTable.tsx:102` | Yes | Accept |
| 29 | [`AaJ2Q6q1ChpEuRTYu0Bi`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6q1ChpEuRTYu0Bi&open=AaJ2Q6q1ChpEuRTYu0Bi) | `typescript:S6843` | `features/orders/OrdersTable.tsx:78` | Yes | Accept |
| 30 | [`AaJ2Q6q1ChpEuRTYu0Bj`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6q1ChpEuRTYu0Bj&open=AaJ2Q6q1ChpEuRTYu0Bj) | `typescript:S6843` | `features/orders/OrdersTable.tsx:84` | Yes | Accept |
| 31 | [`AaJ2Q6q1ChpEuRTYu0Bk`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6q1ChpEuRTYu0Bk&open=AaJ2Q6q1ChpEuRTYu0Bk) | `typescript:S6843` | `features/orders/OrdersTable.tsx:89` | Yes | Accept |
| 32 | [`AaJ2Q6q1ChpEuRTYu0Bl`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6q1ChpEuRTYu0Bl&open=AaJ2Q6q1ChpEuRTYu0Bl) | `typescript:S6843` | `features/orders/OrdersTable.tsx:94` | Yes | Accept |
| 33 | [`AaJ2Q6q1ChpEuRTYu0Bm`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6q1ChpEuRTYu0Bm&open=AaJ2Q6q1ChpEuRTYu0Bm) | `typescript:S6843` | `features/orders/OrdersTable.tsx:103` | Yes | Accept |
| 34 | [`AaJ2Q6q1ChpEuRTYu0Bn`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6q1ChpEuRTYu0Bn&open=AaJ2Q6q1ChpEuRTYu0Bn) | `typescript:S6843` | `features/orders/OrdersTable.tsx:108` | Yes | Accept |
| 35 | [`AaJ2Q6q1ChpEuRTYu0Bo`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6q1ChpEuRTYu0Bo&open=AaJ2Q6q1ChpEuRTYu0Bo) | `typescript:S6843` | `features/orders/OrdersTable.tsx:112` | Yes | Accept |

## 4. Related open points

- **Test timeout.** Some tests reach the default 5 s limit when the whole suite runs on a loaded machine
  and pass when run alone; CI passes. A global `testTimeout` is a configuration decision that is still
  open with Emre Boz.
- The number of open findings on `develop` can only be measured after the merge. It is added to
  [#260](https://github.com/seng321-7th-team/PantryChef/issues/260) then. The expected number is 30, all `S6843`.
