# Sprint 4 - Final Product Owner Acceptance Review

**Task:** S4-05 (#285)
**Owner:** Burcu Ucuk
**Independent reviewer:** Beyzanur Alpay
**Version:** 0.6
**Date:** 26 December 2026
**Status:** Designated RC accepted by Product Owner - Final release and submission authorization pending

## 1. Purpose and Scope

This document records independent Product Owner verification
of the designated Final Release Candidate against the approved
requirements, operational workflows and mandatory business rules.

Sprint 3 regression acceptance and newly approved Final
requirements are assessed separately.

Product Owner acceptance complements independent QA verification.
It does not replace the complete Final QA execution matrix,
release quality gate or final package authorization.

## 2. Baseline and References

| Reference | Revision or evidence |
| --- | --- |
| Final RC | 433090b5889fe8b30b52ea3088033ca9344c2582 |
| RC designation | #275 and PR #356 |
| Sprint 3 release | 67f488acf0f612342e2ba98a01d5db366b6b9a6d |
| Final scope | S4-01, #265, PR #304 |
| Requirements freeze | S4-02, #267, PR #310 and PR #339, v1.0 |
| UI acceptance evidence | S4-04, #282, PR #338, v0.7 |
| API contract | OpenAPI 0.5.1 |
| Formal independent QA gate | S4-26, #301, PR #344 |

References:

- [Designated RC and CI evidence](https://github.com/seng321-7th-team/PantryChef/issues/275#issuecomment-8002576626)
- [Requirements freeze](../sprint4-requirements-freeze.md)
- [Requirements traceability](sprint4-requirements-traceability.md)
- [Sprint 3 acceptance review](sprint3-mvp-acceptance-review.md)
- [UI and business-rule acceptance](../ui-ux/sprint4-ui-business-rule-acceptance.md)
- [Final release PR](https://github.com/seng321-7th-team/PantryChef/pull/356)

The Sprint 3 tag remains unchanged. The acceptance document
does not modify the historical Sprint 3 evidence.

## 3. Independent Execution Environment

| Property | Observed value |
| --- | --- |
| Execution date | 24 December 2026 |
| Host | Windows |
| Application mode | Real HTTP frontend and API |
| Docker Engine | 29.10.1 |
| Database | PostgreSQL 18.7 |
| Database name | pantrychef_s4_e2e |
| Compose project | pantrychef-s405-285 |
| Web port | 18084, loopback only |
| API port | 18085, loopback only |
| PostgreSQL port | 15435, loopback only |
| Node.js | 26.14.0 |
| Browser | Installed Chrome, Playwright Chromium project |
| Playwright | 1.66.1 |
| API health | UP |
| Database health | UP |
| Web, API and database containers | Healthy |
| Final staff fixtures | 27 seeded additional accounts |
| Initial Tomato stock | 30000 g |
| Backend build | PASS |
| E2E TypeScript check | PASS |
| Tested worktree | Clean, detached at designated RC |

The RC was built and tested in an isolated Docker Compose
stack, separate from the previous S4-04 environment.
No production database or shared acceptance database was used.

The test fixture and subsequent API checks intentionally
created test records in the isolated database.

## 4. Independent Product Owner Execution

| Verification | Result |
| --- | --- |
| Real browser E2E suite | 11/11 PASS |
| Targeted API verification | 36/36 recorded checks PASS |
| RC revision integrity | PASS |
| Sprint 3 tag integrity | PASS |

The browser suite used the existing repository tests against
the real integrated application. The additional API checks
were independently executed against the same RC using a
separate ingredient and menu item.

The 36 API checks include assertions of intermediate stock
values. They are not 36 distinct QA matrix cases and must not
be added to the 43-case Final QA matrix total.

Raw local JUnit, HTML report and API verification transcript
are retained outside Git in the isolated evidence directory.
A sanitized result register is included in Section 11.

No credentials, tokens, JWT secrets or database connection
strings are included in committed evidence.

## 5. Sprint 3 Regression Acceptance

The following register reconciles the twelve original
Product Owner criteria against new RC execution and
separately identified supporting QA evidence.

| Criterion | RC evidence and observed result | Candidate assessment |
| --- | --- | --- |
| PO-AC-01 Environment and baseline | Exact RC rebuilt; real HTTP stack, database, fixtures and health confirmed | PASS |
| PO-AC-02 Authentication and authorization | Four demo identities and permissions verified; invalid credentials and selected protected operations rejected; E2E authentication and Staff restrictions passed | PASS within verified scope |
| PO-AC-03 Waiter-only order creation | Waiter creation succeeded; Manager, Chef and unauthenticated creation rejected; order count and stock unchanged after rejected requests | PASS |
| PO-AC-04 Atomic reservation and shortage | API stock 1000/300/700 after reservation; E2E exact-stock and insufficient-stock scenarios passed; integration suite supports broader transaction coverage | PASS |
| PO-AC-05 Preparing and exactly-once consumption | Stock became 700/0/700; same-key replay and rejected repeated preparation did not deduct again; one CONSUME movement recorded | PASS |
| PO-AC-06 Ready | Ready transition preserved 700/0/700; browser lifecycle also passed | PASS |
| PO-AC-07 Cancellation | E2E Pending release and late cancellation passed; additional API denial, missing reason, authorized late cancellation and repeated cancellation verified | PASS |
| PO-AC-08 Manager workflows | Ingredient creation, zero stock, invalid name, opening stock, duplicate opening stock, negative stock, menu creation, invalid recipe quantity, versioning and preserved order snapshot verified; broader variants rely on supporting QA/component evidence | PASS for targeted checks; wider case reconciliation pending QA |
| PO-AC-09 Low stock and operation history | E2E 51-alert pagination/restock passed; additional history actor, timestamps and late cancellation audit verified | PASS within verified scope |
| PO-AC-10 MVP scope compliance | Approved requirements baseline, original scope and S4-04 UI evidence reviewed; Final additions assessed separately below | PASS for scope reconciliation |
| PO-AC-11 Findings and gaps | Findings reconciled with additional native browser, responsive and conditional sign-out evidence in Section 13 | PENDING remaining mandatory Q02 scope and independent QA confirmation |
| PO-AC-12 Final results and reviewer approval | Candidate results documented; independent QA gate and review not yet complete | PENDING |

The assessments above do not assert that every negative
role combination, concurrency race, form input or QA case
variant was independently rerun by the Product Owner.

### 5.1 Observed Stock Lifecycle

| Stage | On hand (g) | Reserved (g) | Available (g) |
| --- | ---: | ---: | ---: |
| New ingredient | 0 | 0 | 0 |
| Opening adjustment | 1000 | 0 | 1000 |
| Pending | 1000 | 300 | 700 |
| Recipe replacement while Pending | 1000 | 300 | 700 |
| Preparing | 700 | 0 | 700 |
| Replayed preparation | 700 | 0 | 700 |
| Ready | 700 | 0 | 700 |
| Authorized late cancellation | 700 | 0 | 700 |
| Rejected repeated cancellation | 700 | 0 | 700 |

The recipe changed from 300 g to 400 g per portion while
the original order was Pending. The original order retained
its existing recipe version and original reservation.

## 6. Newly Approved Final Requirements

The following acceptance register is separate from the
Sprint 3 baseline and uses the approved S4-02 traceability.

| Final requirement or refinement | RC verification | Candidate assessment |
| --- | --- | --- |
| FR-15 / US-17 Staff administration | E2E Manager pagination, permission grant/revoke, restricted access, signed-in Waiter deactivation and reactivation | Targeted PASS; wider negative and concurrent variants subject to QA reconciliation |
| FR-16 / US-18 Dedicated Waiter Orders | Real order lifecycle, Pending cancellation and authorized late cancellation; API rejection of unauthorized late cancellation | Targeted PASS |
| FR-17 / US-19 Safe retry and recovery | Browser lost-response recovery using the same Idempotency-Key produced one order; insufficient stock rejected; prior S4-04 targeted recovery states reviewed | Targeted PASS |
| FR-03 and FR-14 inventory and low-stock refinements | Real E2E verifies 51 qualifying alerts, 50+1 page integrity, threshold and restock behavior | Targeted PASS |
| FR-05 identical recipe PUT | Same recipe content did not create another version; changed content produced a new version without changing an existing order snapshot | Targeted PASS |
| FR-13 history and audit refinements | Movement actor/timestamps and late cancellation audit verified on RC; earlier reviewed history evidence retained | Targeted PASS |

The reduced Staff scope excludes account creation, deletion,
password management and role changes.

Planned reservation read endpoints remain outside the
approved delivered scope. Actual atomic reservation,
stock consumption, concurrency and audit obligations remain
mandatory.

## 7. Supporting RC CI and Quality Evidence

All results in this section belong to exact RC CI #1010.
They are attributed to CI, QA and DevOps rather than reported
as additional local Product Owner executions.

| Verification | Result |
| --- | --- |
| CI jobs | 8/8 PASS |
| Backend unit-only suites | 72/72 PASS |
| Backend unit-only tests | 1245/1245 PASS |
| Backend unit-only line coverage | 83.04% |
| Required minimum unit-only coverage | 50% - satisfied |
| PostgreSQL integration suites | 40/40 PASS |
| PostgreSQL integration tests | 379/379 PASS |
| Backend combined suites | 121/121 PASS |
| Backend combined tests | 1965/1965 PASS |
| Backend combined line coverage | 96.90% |
| Frontend test files | 63/63 PASS |
| Frontend tests | 1197/1197 PASS |
| Frontend line coverage | 97.35% |
| Chromium E2E | 11/11 PASS |
| Firefox E2E | 11/11 PASS |
| Sonar Quality Gate | PASS |
| Open Sonar issues | 0 |

Sources:

- [Exact RC CI #1010](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571)
- [RC reports and artifacts](https://github.com/seng321-7th-team/PantryChef/issues/275#issuecomment-8002576626)
- [Sonar RC assessment](https://github.com/seng321-7th-team/PantryChef/issues/274#issuecomment-8002577650)

Combined coverage is not substituted for unit-only coverage.
Zero open Sonar issues does not mean that all accepted
technical debt findings were eliminated.

### 7.1 Performance Verification

Formal S4-25 performance execution was performed at
313ae8efc64cdcd4ead9ce718e83ec10608a3741.

| Measurement | Observed p95 | Target | S4-25 result |
| --- | ---: | ---: | --- |
| GET /orders | 98.798 ms | 2000 ms | PASS |
| GET /inventory | 92.811 ms | 2000 ms | PASS |
| POST /orders | 124.233 ms | 3000 ms | PASS |

5740/5740 measured requests succeeded. No unexpected
responses, timeouts or inventory invariant violations were
reported. The formal protocol used 20 virtual users, a
60-second warm-up and a 300-second measurement window.

Independent Git comparison on 24 December found no
differences in backend/src, backend package files, both
Dockerfiles, nginx.conf or docker-compose.yml between
the measured revision and the designated RC.

DevOps confirmed the workload-path equivalence in #275.
No redundant performance run was performed by the PO.

Formal measurement results retain their original tested SHA.
QA accepted RC applicability under #301, PR #344, revision e184276 (R7). No new performance execution is required for this RC unless material changes invalidate equivalence.

Source: [Approved performance evidence](https://github.com/seng321-7th-team/PantryChef/issues/300#issuecomment-7960890725).

### 7.2 Docker Readiness, Backup and Recovery

DevOps reported exact-RC clean-engine startup, persistence,
restart, upgrade and backup/restore verification.

- Empty-engine startup: 147 seconds.
- Backup: 2.2 seconds.
- Restore: 4.4 seconds.
- Restored database dump checksum matched the backup.
- Damaged backup was refused without changing data.
- Sprint 3 upgrade preserved historical data.
- No real secrets identified by the recorded scan.

The trial used empty Docker engines on the same Windows
computer, not a second physical computer. Restore timing
applies to the tested small database.

Source: [Exact-RC infrastructure verification](https://github.com/seng321-7th-team/PantryChef/issues/276#issuecomment-8002578608).

Recovery and independent environment reconciliation:

- #276 closed as Completed, 6/6.
- RTO <= 30 minutes and RPO <= 24 hours were met in the documented trials.
- Backup started at 17:33:36 UTC on 23 December.
- Restore after deletion completed at 17:33:42 UTC.
- Fresh-volume recovery completed at 17:34:04 UTC.
- Both restored database checksums matched.
- Independent environment evidence accepted by Tugce using the local trials and separate Linux CI runner.
- Automatic daily backup scheduling was not demonstrated.
- Pre-demonstration backup remains a separate operational requirement.

Evidence:
- [#276 closure](https://github.com/seng321-7th-team/PantryChef/issues/276#issuecomment-8045658068)
- [Recovery timing](https://github.com/seng321-7th-team/PantryChef/issues/276#issuecomment-8044522721)
- [Independent environment decision](https://github.com/seng321-7th-team/PantryChef/issues/276#issuecomment-8044952234)
- [QA assessment](https://github.com/seng321-7th-team/PantryChef/pull/344)

### 7.3 UI, Responsive and Accessibility Evidence

S4-41 recorded 16 responsive screenshots at 375 and 768 px.
Independent comparison found no differences under frontend/,
backend/ or api/ between c66e71b and the exact RC.

This supports reuse of the documented smoke evidence.
It does not represent new execution of every responsive,
accessibility or mobile-device scenario.

Existing keyboard observations and targeted recovery-state
verification from S4-04 are retained at their original
tested revisions.

Source: [S4-41 smoke and RC equivalence](https://github.com/seng321-7th-team/PantryChef/issues/261#issuecomment-8003801722).

### 7.4 Dependency Advisory Verification

The RC backend installation reported 19 advisories
(1 low, 18 moderate).

The independent production dependency audit on the RC
using npm audit --package-lock-only --omit=dev reported
zero vulnerabilities. Frontend npm installation also
reported zero vulnerabilities.

The earlier Technical Lead non-blocking disposition
is consistent with the observed production audit.
No dependency upgrade or application change was made
during the freeze.

## 8. Findings and Disposition Register

| Finding | Impact / severity | Owner | Evidence and disposition |
| --- | --- | --- | --- |
| F-01 UI responsive/keyboard scope | Medium verification limitation | PO / Frontend / QA | Additional exact-RC native Chrome and Firefox observations, Staff responsive checks and partial keyboard evidence recorded in Section 13. Mandatory Q02 coverage remains subject to reconciliation; no unconditional non-blocking disposition granted |
| F-02 Additional recovery states | Previously high verification gap | PO / QA | Four prior targeted visual scenarios independently confirmed; RC lost-response E2E passed. Scope limitations preserved |
| F-03 History/audit | Medium | PO / Technical Lead | Prior evidence confirmed; RC targeted stock history and audit PASS. Additional manual audit observation recorded in Section 12 |
| F-04 Requirements freeze | Resolved dependency | PO | Approved requirements freeze v1.0, PR #339 |
| F-05 Dependency advisories | Previously undetermined | Technical Lead / DevOps | PO accepts non-blocking disposition: exact RC production audit reports zero vulnerabilities; 19 development advisories remain documented |
| F-06 Screenshot publication | Resolved | PO | Published S4-04 evidence retained |
| F-07 LAN verification | Medium verification limitation | PO / DevOps | Existing iPhone/Safari Waiter workflow evidence accepted within its original scope. Other mobile role/browser combinations not independently verified |
| F-08 Independent RC quality gate | Release decision dependency | QA / PO | #301 QA HOLD acknowledged. Updated QA assessment at 086d886 and review of PR #358 addressed through Section 13. B03 and formal independent QA approval remain pending |
| F-09 Final release and package | Delivery dependency | DevOps / PO | Exact final release SHA, tag, reports and S4-07 authorization remain pending |

No release-blocking application defect was identified in
the 47 recorded local browser/API results. This statement
is limited to executed checks and does not certify that
all Final release conditions have been satisfied.

Unresolved release-blocking findings, if identified by QA
or other required reviewers, prevent acceptance.

### 8.1 PO Disposition Update - 25 December 2026

The PO accepts the documented RC performance equivalence,
recovery evidence and non-blocking dependency disposition.

Additional Staff pagination, self-deactivation, sign-out
and audit observations are recorded in Section 12.

F-01 remains conditional on confirmation that no mandatory
accessibility or responsive checks are outstanding.
At the 25 December checkpoint, conditional sign-out confirmation coverage was not established. See Section 13.4 for the 26 December automated verification and remaining scope limitations.

No mandatory security, authorization, data-integrity or
acceptance requirement is waived.

The QA HOLD remains in effect. Formal independent QA
approval and unconditional product acceptance remain pending.

### 8.2 Historical Sprint 3 Findings Reconciliation

Reviewed on 25 December 2026 against the designated RC
433090b5889fe8b30b52ea3088033ca9344c2582.

| Historical finding or limitation | Final RC evidence | Disposition |
| --- | --- | --- |
| Dedicated Waiter Orders page | FR-16 / US-18 implemented; real browser order lifecycle and cancellation verified | Delivered and verified within tested scope |
| Idempotency error presentation | FR-17 / US-19; prior targeted duplicate-warning evidence and exact-RC lost-response E2E PASS | Supporting evidence accepted within scope; not every presentation variant manually rerun |
| Staff administration excluded from MVP | FR-15 / US-17 approved reduced scope; RC Staff E2E and additional manual observations | Delivered within approved Final scope |
| Negative authorization coverage | Targeted PO API checks and exact-RC automated authorization evidence | No recurrence observed within executed scope |
| Formal performance verification | S4-25 measured PASS; QA accepted RC equivalence | Accepted for designated RC |

Historical Sprint 3 findings and release evidence remain
unchanged. The Final RC assessment does not imply exhaustive
manual regression of every historical scenario.

Source: [Sprint 3 acceptance review](sprint3-mvp-acceptance-review.md),
Sections 22 and 23.

### 8.3 Dated Product Owner Decision

Date: 25 December 2026.
Decision owner: Burcu Ucuk.

The PO recommends continued independent QA review based on
the recorded RC verification and scoped dispositions.

Unconditional acceptance remains withheld pending mandatory
scope reconciliation and formal independent QA approval.

PO-AC-12 remains PENDING. No Final release or submission
authorization is granted.

## 9. S4-05 Acceptance Criteria Checklist

| Issue #285 acceptance criterion | Candidate disposition |
| --- | --- |
| AC1 Exact integrated RC and environment documented | Verified |
| AC2 Twelve Sprint 3 PO criteria and separate Final criteria | Recorded; remaining formal reconciliation pending |
| AC3 Final requirements, rules and workflows | Targeted verification passed; wider QA matrix retained separately |
| AC4 NFR, CI, unit-only coverage, Docker and quality evidence | Evidence reviewed; independent QA gate pending |
| AC5 Findings, ownership, disposition and retest evidence | Register prepared; applicable reviewer confirmation pending |
| AC6 Formal PO decision and independent QA approval | PENDING |

## 10. Product Owner Recommendation

The designated RC demonstrates successful targeted Product
Owner verification, including 11 browser E2E scenarios,
36 additional API checks, exact-revision CI and the
recorded supporting quality evidence.

**Current recommendation: acceptance candidate ready for
independent QA review.**

Final unconditional Product Owner acceptance is withheld
until the independent RC quality gate, remaining evidence
dispositions and assigned reviewer approval are reconciled.

The existing QA HOLD recorded in PR #344 is not overridden
by this document.

No Final release merge, release tag or package authorization
is granted by this candidate. S4-07 (#289) remains a separate
delivery decision.

## 11. Sanitized Local Execution Register

The following scenario names and PASS records were extracted
from the locally retained execution results on 24 December.
Raw authentication data and browser session material are
not included.

### 11.1 Browser E2E results

- PASS - AC1/AC5 — real health, role authentication and restricted staff access
- PASS - AC4 A05/A06 — 51 qualifying records, 50+1 page integrity, threshold and restock
- PASS - AC2 O01 — Waiter reservation, Chef preparing and ready, Manager inventory
- PASS - AC3 — lost real response, same Idempotency-Key, one order
- PASS - AC3 O06 — exact stock, second waiter rejected, pending cancel releases reservation
- PASS - AC3 — authorized late cancellation does not restore consumed stock
- PASS - AC3 O02 — insufficient stock without an existing reservation leaves no order
- PASS - AC2 — kitchen deterministic polling
- PASS - AC2 — kitchen real 20-second polling
- PASS - AC5 — Manager staff pagination and permission grant/revoke
- PASS - AC5 S02/S03 — deactivate a signed-in Waiter and reactivate through Manager UI

### 11.2 Targeted API results

- PASS | Authentication and role: demo_manager
- PASS | Authentication and role: demo_waiter
- PASS | Authentication and role: demo_chef
- PASS | Authentication and role: demo_waiter_late_cancel
- PASS | Invalid credentials rejected
- PASS | Manager ingredient creation
- PASS | Stock 0/0/0
- PASS | Invalid ingredient rejected
- PASS | Waiter ingredient creation forbidden
- PASS | Stock 1000/0/1000
- PASS | Duplicate opening stock rejected
- PASS | Negative stock rejected
- PASS | Stock 1000/0/1000
- PASS | Manager menu and recipe creation
- PASS | Invalid recipe quantity rejected
- PASS | MANAGER order creation rejected
- PASS | CHEF order creation rejected
- PASS | Unauthenticated order creation rejected
- PASS | Stock 1000/0/1000
- PASS | Stock 1000/300/700
- PASS | New recipe version published
- PASS | Identical recipe PUT creates no duplicate version
- PASS | Previous recipe version retained
- PASS | Existing order recipe snapshot preserved
- PASS | Stock 1000/300/700
- PASS | Stock 700/0/700
- PASS | Stock 700/0/700
- PASS | Exactly-once consumption
- PASS | Stock 700/0/700
- PASS | Unauthorized late cancellation rejected
- PASS | Missing late cancellation reason rejected
- PASS | Stock 700/0/700
- PASS | Stock 700/0/700
- PASS | Repeated cancellation has no stock effect
- PASS | Stock history and actor timestamps
- PASS | Late cancellation audit

**Total: 11 browser scenarios and 36 API checks passed.**

## 12. Additional Manual RC Verification - 25 December 2026

Owner: Burcu Ucuk (Product Owner).

Baseline: 433090b5889fe8b30b52ea3088033ca9344c2582.
Environment: Existing isolated Windows S4-05 Docker stack,
Chrome, frontend port 18084.

| Check | Observed result | Assessment |
| --- | --- | --- |
| Sign-out | Login screen displayed; protected Manager route inaccessible after logout | PASS within tested scope |
| Sign-out confirmation | No confirmation dialog observed in the tested Manager flow | Conditional dialog coverage not established |
| Self-deactivation | Only active Manager could not deactivate own account; disabled action and explanatory message displayed | PASS |
| Staff pagination | 31 accounts across two pages; navigation to second page verified | PASS within observed scope |
| Order creation | Order #8, table QA25, one Tomato Soup | PASS |
| Preparing transition | Chef moved order #8 from Pending to Preparing | PASS |
| Authorized late cancellation | Authorized Waiter cancelled order #8 | PASS |
| Audit visibility | Manager displayed the cancellation record after page navigation; live polling is not supported | PASS within observed scope; known non-blocking limitation |

The audit entry recorded the authorized Waiter, timestamp,
PREPARING as the previous status and the reason
"S4-05 RC manual audit refresh verification".

The cancellation occurred at 16:21 TRT and the Manager
screenshot was captured at 16:34 TRT. Exact refresh latency
was not measured.

The audit panel loads when the Orders & audit page opens or its page number changes. It does not refresh live. The entry was observed at 16:34 TRT; the exact intervening navigation sequence was not independently recorded. This observation does not establish live refresh or resolution of the known non-blocking limitation.

Last-manager concurrency protection remains supported by
existing RC integration evidence rather than a new manual
concurrency test.

These observations supplement the existing 11 browser E2E
scenarios and 36 API checks. They do not change the formal
QA matrix totals.

QA HOLD and independent review requirements remain applicable.
No unconditional product acceptance or release authorization
is granted by this update.

## 13. Additional RC Evidence and QA Review Response - 26 December 2026

Owner: Burcu Ucuk (Product Owner).

Exact RC: 433090b5889fe8b30b52ea3088033ca9344c2582.

The detached RC worktree was verified clean before and after
the targeted automated execution. The existing isolated
S4-05 Docker stack was healthy. No application source changes
were made.

### 13.1 Native Browser Environment

| Property | Observed value |
| --- | --- |
| Host | Windows 11 26H2 |
| Google Chrome Stable | 159.0.8154.113, 64-bit |
| Installed Mozilla Firefox | 162.0.2 |
| Frontend | http://localhost:18084 |
| Compose project | pantrychef-s405-285 |
| Verification date | 26 December 2026 |

Native browser observations are distinct from the
Playwright-managed Chromium and Firefox executions in CI.
Chrome Stable channel was confirmed from chrome://version.
Firefox version was recorded from about:support.

### 13.2 Native Firefox Critical Role Observations

| Scenario | Observed result | Assessment |
| --- | --- | --- |
| Manager inventory | Stock balances readable | Scoped PASS |
| Manager Orders and Audit | Screens and records accessible | Scoped PASS |
| Manager Staff | Filters, pagination and Manage controls reported functional | Scoped PASS |
| Manager self-deactivation | Own-account deactivation unavailable | Scoped PASS |
| Waiter order creation | One Tomato Soup, table QA26-FF, submitted successfully | PASS |
| Chef lifecycle | Preparing and Ready transitions reported successful | PASS |
| Manager stock readback | Tomato on-hand 29400 g, reserved 0 g, available 29400 g | Scoped PASS |
| Negative role access | Waiter denied direct access to #/manager/staff | PASS |
| Keyboard interaction | Partial Tab-based interaction during role workflows | Partial coverage |

The role-denial screen explicitly identified the signed-in
Waiter role and stated that the screen was unavailable.

The final Tomato balances are consistent with the stock
invariant. No immediate pre-order stock baseline was recorded
for this manual run; therefore the readback alone does not
establish the exact consumption delta.

### 13.3 Staff Responsive and Keyboard Observations

| Check | Observed result | Assessment |
| --- | --- | --- |
| Chrome 375 x 812 | Staff cards, filters and Manage controls readable; no visible horizontal overflow | Scoped PASS |
| Chrome 375 x 812 Manage | Dialog fits viewport; self-deactivation disabled with explanatory message | Scoped PASS |
| Chrome 375 x 812 pagination | 31 accounts across two pages; Next and Previous verified | PASS |
| Chrome 768 x 1024 | Staff layout readable; long usernames wrap; no visible horizontal overflow | Scoped PASS |
| Chrome 768 x 1024 Manage | Dialog fits viewport; self-deactivation disabled | Scoped PASS |
| Chrome 768 x 1024 pagination | Separate complete navigation sequence not confirmed | Not established |
| Staff keyboard navigation | Tab navigation, visible focus and Enter activation reported successful | Scoped PASS |
| Dialog keyboard dismissal | Dismissal reported successful | Scoped PASS |
| Complete focus trap and restoration | Not independently established for Staff dialog | Pending |

These are browser viewport observations, not exhaustive
physical-device or accessibility certification.

### 13.4 Conditional Sign-out Verification

The exact-RC SessionShell implementation distinguishes
normal editing from an order submission that is in progress
or whose outcome is unclear.

Normal sign-out does not require a confirmation dialog.
Confirmation is required while an order is being sent or
its submission outcome remains unclear.

The normal Manager logout observed on 25 December is
therefore consistent with the implemented conditional
behavior rather than evidence of a missing dialog.

Targeted execution:

- File: frontend/src/session/SessionShell.test.tsx
- Command: npm.cmd test -- src/session/SessionShell.test.tsx --reporter=verbose
- Node.js: 26.14.0
- npm: 11.21.3
- Vitest: 5.1.1
- Test files: 1/1 PASS
- Tests: 53/53 PASS
- Duration: 15.08 seconds
- Execution start: 14:16:12 TRT

| Relevant scenario | Result |
| --- | --- |
| Unclear submission prompts confirmation; Sign out anyway clears the attempt | PASS |
| Stay preserves the session and unclear order | PASS |
| Simulated browser dialog closure follows Stay behavior | PASS |
| In-progress submission prompts confirmation | PASS |
| No in-progress or unclear submission signs out directly | PASS |
| Session expiry preserves the unclear order | PASS |
| Restored session displays the user's own unclear order | PASS |
| Different user cannot see the previous user's unclear order | PASS |

These are automated component/session tests using simulated
API responses. The dialog-close test does not constitute a
physical Escape-key browser execution.

Earlier S4-04 targeted recovery-state visual evidence remains
applicable only within its recorded revision and scope.

A new native-browser execution of the conditional confirmation
dialog on the exact RC was not performed. Independent QA
must determine whether the combined automated and prior
visual evidence satisfies the approved mandatory scope.

### 13.5 Q02 / NFR-09, NFR-10 and NFR-13 Evidence Mapping

| Required area | Available evidence | Remaining limitation |
| --- | --- | --- |
| Stable Chrome critical role journeys | Sections 11 and 12; prior S4-04 and S4-41 evidence; native Chrome observations | Complete native Chrome matrix not independently rerun |
| Installed Firefox critical role journeys | Section 13.2, exact RC | Targeted success and denial observations; full matrix not executed |
| Waiter, Chef and Manager success paths | Exact-RC E2E lifecycle and native role observations | Scoped verification |
| Role denial | Exact-RC E2E/API evidence and native Firefox direct-route denial | Full native negative-role matrix not rerun |
| Insufficient stock | Exact-RC E2E shortage and exact-stock scenarios in Section 11; CI #1010 | Separate native-browser shortage presentation not established |
| Stale state and recovery | Exact-RC polling and lost-response E2E; prior S4-04 recovery-state evidence | Full native stale-state presentation coverage not established |
| Keyboard-only critical journeys | Prior S4-04 observations, Staff checks and partial Firefox keyboard interaction | Complete keyboard-only role journeys not established |
| Staff at 375 and 768 px | Section 13.3 and prior responsive evidence | Complete 768 px pagination sequence not confirmed |
| Conditional sign-out | Section 13.4 and prior recovery-state visual evidence | Independent QA scope confirmation pending |

Supporting references:

- [Final acceptance matrix](final-acceptance-matrix.md)
- [Automated browser regression](final-e2e-testing.md)
- [Exact RC CI #1010](https://github.com/seng321-7th-team/PantryChef/actions/runs/51394939571)
- [S4-04 UI acceptance PR #338](https://github.com/seng321-7th-team/PantryChef/pull/338)
- [S4-41 smoke evidence](https://github.com/seng321-7th-team/PantryChef/issues/261)
- [Updated independent QA assessment](https://github.com/seng321-7th-team/PantryChef/pull/344#issuecomment-8068752717)
- [Independent review of v0.2](https://github.com/seng321-7th-team/PantryChef/pull/358#pullrequestreview-6508456019)

The exact-RC CI browser results remain 11/11 Chromium
and 11/11 Firefox. The new 53 component/session test
executions are a separate targeted rerun and are not added
to the number of distinct Final acceptance matrix cases.

### 13.6 Updated PO Disposition - 26 December 2026

The additional evidence strengthens confidence in the
critical role journeys, responsive Staff layout and
conditional sign-out behavior.

No new application defect was identified within the
executed scope.

F-01 remains a verification limitation. The PO does not
classify outstanding mandatory Q02 checks as optional.
Any optional limitation accepted subsequently must have
its impact and acceptance rationale explicitly recorded.

The remaining limitation is incomplete evidence of full
native-browser and keyboard-only coverage, rather than
a demonstrated failure of the executed role workflows.

PO-AC-11 remains pending mandatory-scope reconciliation.
PO-AC-12 remains pending independent QA approval and
the final dated Product Owner decision.

B03 and QA HOLD remain open.

The PO requests independent review of this v0.3 evidence,
including confirmation of which mandatory checks remain
outstanding. No mandatory requirement is waived.

No unconditional product acceptance, Final release merge,
release tag or S4-07 package authorization is granted.

## 14. Additional Q02 Verification and QA Review Response - 26 December 2026

### 14.1 Verification Environment

- Exact RC: 433090b5889fe8b30b52ea3088033ca9344c2582
- Windows 11, native Chrome Stable 159.0.8154.113
- Local application: http://localhost:18084
- Isolated Compose environment: pantrychef-s405-285
- Web, API and database containers healthy.
- RC working tree clean before execution.
- Manual verification window: approximately 16:10-16:31 TRT.

### 14.2 Chrome Keyboard-only Critical Role Journeys

| Role | Executed scenario | Result |
| --- | --- | --- |
| Waiter | Created order #10, table QA26-KB-CH, one Tomato Soup; Pending displayed | PASS |
| Chef | Progressed order #10 through Preparing to Ready | PASS |
| Manager | Confirmed order #10 Ready and inspected inventory balances | PASS |

The operator confirmed that all three role journeys were
completed using keyboard-only interaction.

Visible focus indicators were observed in the Waiter and
Chef screenshots. Manager order status was operator-confirmed.

Tomato inventory readback:

| Checkpoint | Physical (g) | Reserved (g) | Available (g) |
| --- | --- | --- | --- |
| Previously recorded balance | 29400 | 0 | 29400 |
| After order #10 reached Ready | 29100 | 0 | 29100 |

The observed balance is consistent with consumption of
300 g for one Tomato Soup. This manual observation does
not replace automated exactly-once and concurrency evidence.

The global low-stock count remained 51 across inventory pages.

### 14.3 Native Chrome Insufficient Stock and Stale-state Recovery

A controlled stock adjustment was performed in the isolated
RC database while a separate Waiter session retained an
existing order draft.

Test recipe: S405 PO Recipe 1798131971960, version 3.

Ingredient: S405 PO Ingredient 1798131971842.

- Required quantity per portion: 398 g.
- Initial available quantity: 700 g.
- Controlled adjustment: -400 g.
- Available quantity after adjustment: 300 g.
- Draft: one portion, table QA26-STALE-CH.

At approximately 16:27 TRT, the application rejected the
submission with INSUFFICIENT_STOCK.

The error presentation explicitly identified:

- Order not sent: not enough stock.
- Stock changed while the user was ordering.
- Nothing was reserved.
- Required quantity: 398 g.
- Available quantity: 300 g.

The menu updated to Out of stock, the unavailable Add
control was disabled, and the existing draft remained
editable. A visible focus indicator surrounded the error.

The operator removed the unavailable item, added one
Tomato Soup and submitted the corrected order under
table QA26-RECOVERY-CH.

Order #11 was created successfully at approximately
16:28 TRT and displayed Pending.

The success message was visually distinct from the
previous error and received visible focus.

| Verification | Result |
| --- | --- |
| Native Chrome insufficient-stock rejection | PASS |
| Required and available quantity presentation | PASS |
| Stale availability reconciliation | PASS |
| Draft correction and successful resubmission | PASS |
| Visible error and success focus | PASS |
| No residual reservation for rejected ingredient | PASS |

Manager inventory readback confirmed that the rejected
ingredient remained at 300 g physical, 0 g reserved
and 300 g available.

### 14.4 Test Data Cleanup

The recovery order was submitted for cancellation while
Pending. Subsequent inventory readback showed Tomato at
28800 g physical, 0 g reserved and 28800 g available.

The final Cancelled status was not separately captured.

Temporary stock adjustments were reversed using
Physical count correction.

| Ingredient | Temporary balance (g) | Restoration (g) | Target balance (g) |
| --- | --- | --- | --- |
| Tomato | 28800 | +300 | 29100 |
| S405 PO Ingredient | 300 | +400 | 700 |

Completion of both restoration actions was confirmed
by the operator. Final post-restoration screenshots
were not collected.

Historical order and stock-adjustment audit records
were retained.

### 14.5 New Finding - Quantity Limit Inconsistency

A separate boundary observation identified a discrepancy
between the frontend quantity selector and backend validation.

With 29100 g of Tomato available, the frontend permitted
selection of 97 Tomato Soup portions and disabled further
increments at that stock-derived limit.

The attempted submission of 97 portions was rejected with
VALIDATION_FAILED and the following field-level message:

items[0].quantity: quantity must not be greater than 50

The application displayed Order not sent.

This confirms that the backend quantity validation
prevented the invalid submission. However, the frontend
allowed selection of a quantity above the backend limit.

This observation is not counted as an insufficient-stock
test because quantity validation occurred first.

Impact: avoidable submission rejection and additional
user effort when selecting quantities above 50.

Proposed follow-up: reconcile the frontend quantity limit
with the approved API contract and provide clearer
quantity-selection feedback.

Direct numeric quantity entry was also identified as a
potential usability improvement, separate from the
quantity-limit inconsistency.

No application code was changed during this verification.
Severity, mandatory requirement impact and release
disposition remain subject to independent QA and
technical review. The PO does not waive this finding.

### 14.6 Updated Q02 Evidence Reconciliation

This section supersedes the applicable coverage limitations
recorded at the earlier Section 13.5 checkpoint.

| Required area | Current evidence | Disposition |
| --- | --- | --- |
| Native Chrome critical success journeys | Section 14.2 | PASS within executed scope |
| Native Firefox critical success journeys | Section 13.2 | Targeted PASS |
| Role denial | Exact-RC automated evidence and native Firefox direct-route denial | Native Chrome coverage reconciliation pending |
| Native Chrome insufficient stock | Section 14.3 | PASS |
| Native Chrome stale-state recovery | Section 14.3 | PASS |
| Native Firefox insufficient stock and stale-state recovery | Exact-RC automated Firefox evidence; native manual execution outstanding | Pending QA scope reconciliation |
| Keyboard-only critical role journeys | Section 14.2, Chrome | PASS within executed scope |
| Firefox keyboard interaction | Section 13.2 | Partial native coverage |
| Staff responsive 375 and 768 px | Section 13.3 | Scoped PASS; complete 768 px pagination not established |
| Conditional sign-out | Section 13.4, 53/53 tests | Accepted by independent QA review |

The manual Chrome observations are separate from the
previously reported automated acceptance matrix totals.

No unexecuted native-browser scenario is marked PASS.

### 14.7 Updated Product Owner Disposition

Independent QA accepted the conditional sign-out evidence
in its review of v0.3 on 26 December 2026.

Reference:
[Independent QA review of v0.3](https://github.com/seng321-7th-team/PantryChef/pull/358#pullrequestreview-6514357244)

The additional native Chrome evidence addresses critical
keyboard-only role journeys, insufficient-stock presentation
and stale-state recovery.

Remaining native-browser coverage and the newly identified
quantity-limit inconsistency require independent QA
reconciliation.

PO-AC-11 remains pending mandatory-scope reconciliation
and disposition of the new finding.

PO-AC-12 remains pending independent QA approval and
the final dated Product Owner decision.

B03 and QA HOLD remain open. No mandatory requirement
is waived.

No unconditional product acceptance, Final release merge,
release tag or S4-07 package authorization is granted.

## 15. Final Q02 Reconciliation and PO Finding Disposition - 26 December 2026

### 15.1 Verification Environment

- Exact RC: 433090b5889fe8b30b52ea3088033ca9344c2582.
- Detached RC working tree: clean.
- Docker Web, API and PostgreSQL: 3/3 healthy.
- Native Firefox: 162.0.2, 64-bit.
- Update channel: release (Stable).
- Build ID: 20261218144139.
- Windows build: 26300.
- Application URL: http://localhost:18084.
- Verification performed by the Product Owner.

### 15.2 Native Firefox Keyboard-Only Critical Journeys

Order #13, table QA26-KB-FF2, one Tomato Soup,
was created at 17:50 TRT.

| Role | Verification | Result |
| --- | --- | --- |
| Waiter | Keyboard navigation, order creation and Pending status | PASS - operator confirmed; Pending screenshot available |
| Chef | Keyboard navigation, Pending to Preparing to Ready | PASS - operator confirmed; initial Pending screenshot available |
| Manager | Keyboard navigation, Ready status and inventory balance review | PASS - operator confirmed |

The Product Owner confirmed keyboard-only completion,
visible focus and usable controls for all three roles.

The supplied screenshots establish order creation and
initial role visibility. Final Chef and Manager outcomes
are operator-confirmed rather than independently captured
in the supplied screenshots. Exact final stock quantities
are not asserted.

Order #12 was excluded from the complete Firefox-only
journey because its Preparing transition occurred in Chrome.
Its Firefox Ready transition and visible focus were observed
at 17:46 TRT.

The later Orders screenshots also confirm that recovery
order #11 from Section 14.3 was Cancelled.

### 15.3 Quantity-Limit Finding - PO Acceptance Decision

| Field | Disposition |
| --- | --- |
| Finding | Frontend/backend order-line quantity-limit mismatch |
| Severity | Low - usability |
| Classification | Accepted non-blocking limitation |
| Responsible owner | Implementation & Integration Engineer - Tugce Cevik |
| Affected scope | Waiter order entry and API quantity validation |
| Impact | Frontend can allow a quantity above the API maximum of 50 when sufficient stock exists |
| Backend protection | Invalid submission is rejected; no inventory is reserved |
| Workaround | Reduce the quantity to 50 or less and submit an additional order if required |
| Future corrective action | Align frontend quantity cap with the API contract and add boundary regression coverage |
| Retest evidence | Exact-RC rejection documented in Section 14.5; frontend correction not implemented or retested |

PO decision: accept this limitation as non-blocking for
the designated RC, subject to independent QA reconciliation.

Acceptance rationale:

- Backend validation enforces the contractual maximum.
- No invalid order or inventory reservation was observed.
- A practical workaround is available.
- QA, Frontend and DevOps assessments support retaining
  the existing RC.
- A late application change would require additional
  regression and release verification.

This is an explicit acceptance of a documented usability
limitation, not a waiver of mandatory requirements or a
claim that the frontend defect has been corrected.

### 15.4 Audit Visibility Clarification

Section 12 has been corrected to distinguish audit entry
visibility from live refresh behavior.

The audit panel loads on page entry and pagination.
Live polling is not supported. Reopening the Orders &
audit page provides the updated audit information.

The known non-blocking audit refresh limitation remains
consistent with the user guide, jury runbook and meeting
records.

### 15.5 Updated Acceptance Checkpoint

The independent QA review of v0.4 confirmed that the
existing evidence is sufficient for the other requested
Q02 scenarios and identified native Stable Firefox
keyboard-only critical journeys as the remaining
mandatory verification gap.

The additional Firefox evidence is now recorded in
Sections 15.1 and 15.2 for independent QA assessment.

The quantity-limit finding has received an explicit
non-blocking PO disposition in Section 15.3.

The S4-04 reviewer wording correction is addressed
in Section 12 and Section 15.4.

References:

- https://github.com/seng321-7th-team/PantryChef/pull/358#pullrequestreview-6514886949
- https://github.com/seng321-7th-team/PantryChef/pull/358#issuecomment-8095608005
- https://github.com/seng321-7th-team/PantryChef/issues/282#issuecomment-8095653796

PO-AC-11: updated evidence and finding disposition
submitted for independent QA reconciliation.

PO-AC-12: pending formal independent QA approval
and final dated PO acceptance.

B03 and QA HOLD remain open until independent QA
confirms the mandatory acceptance conditions.

No application code was changed. No unexecuted scenario
is marked PASS. Historical verification checkpoints
remain preserved.

No Final release or S4-07 submission authorization
is granted by this update.

## 16. Formal Product Owner Acceptance - 26 December 2026

### 16.1 Independent Review and QA Gate

The Product Owner has reviewed the completed independent
QA assessment and the applicable acceptance evidence.

| Evidence | Final RC disposition |
| --- | --- |
| PO acceptance v0.5, abe1587 | Independently approved by Beyzanur Alpay |
| RC QA assessment, 48f6335 | Independently approved by Burcu Ucuk |
| F-01 / Q02 | RESOLVED |
| B03 | RESOLVED |
| Conditional sign-out | RESOLVED |
| B04 recovery and environment | RESOLVED |
| RC CI #1010 | 8/8 PASS |
| Backend unit-only coverage | 83.04%, required minimum 50% |
| RC Sonar Quality Gate | PASS |
| QA recommendation | RC PASS / GO |
| S4-04 independent acceptance | Confirmed by Tugce Cevik |

Review references:

- https://github.com/seng321-7th-team/PantryChef/pull/358#pullrequestreview-6516558788
- https://github.com/seng321-7th-team/PantryChef/pull/344#pullrequestreview-6516761029
- https://github.com/seng321-7th-team/PantryChef/pull/344#issuecomment-8101278723
- https://github.com/seng321-7th-team/PantryChef/pull/358#issuecomment-8101155607

QA approved the v0.5 acceptance evidence within its
documented scope and limitations. The updated QA assessment
at 48f6335 records B03 resolved and AC1-AC6 evidenced.

The Implementation & Integration Engineer confirmed
formal S4-04 acceptance and ownership of the quantity-limit
follow-up. Section 15.3 has been corrected to reflect
the official project role.

### 16.2 Final Sprint 3 Regression Acceptance Reconciliation

This register supersedes the earlier candidate assessments
in Section 5 without altering historical observations.

| Criterion | Final RC disposition |
| --- | --- |
| PO-AC-01 | PASS - environment and baseline |
| PO-AC-02 | PASS within verified authorization scope |
| PO-AC-03 | PASS - Waiter-only order creation |
| PO-AC-04 | PASS - atomic reservation and shortage |
| PO-AC-05 | PASS - exactly-once consumption |
| PO-AC-06 | PASS - Ready transition |
| PO-AC-07 | PASS - cancellation rules |
| PO-AC-08 | PASS within targeted PO and supporting QA scope |
| PO-AC-09 | PASS within verified low-stock and history scope |
| PO-AC-10 | PASS - approved MVP scope reconciliation |
| PO-AC-11 | PASS - findings disposition and mandatory Q02 reconciliation |
| PO-AC-12 | PASS - documented results, independent evidence approval and dated PO decision |

All twelve original PO acceptance criteria are accepted
within the combined documented verification scope.

This decision does not assert that every individual test
variant was independently rerun by the Product Owner.
Supporting QA, CI and component evidence remains separately
attributed.

### 16.3 Final Requirements and Findings

The newly approved Final requirements remain separately
recorded in Section 6.

The Product Owner accepts the applicable Final functional
requirements and business rules within the documented
verification scope, supported by the independent RC QA
assessment and the additional evidence in Sections 12-15.

The quantity-limit inconsistency remains an accepted
low-severity, non-blocking usability limitation.

The audit panel's lack of live polling remains a known
non-blocking limitation.

The previously documented F-05 disposition remains
applicable. No unresolved mandatory RC verification
blocker or gate exception is recorded.

No unexecuted scenario is represented as a successful
independent execution. No application defect is described
as corrected without implementation and retest evidence.

### 16.4 Dated Product Owner Decision

- Decision date: 26 December 2026.
- Product Owner: Burcu Ucuk.
- Designated RC: 433090b5889fe8b30b52ea3088033ca9344c2582.
- Independent QA evidence approval: abe1587.
- Independently approved RC QA assessment: 48f6335.
- Decision: RC ACCEPTED - PRODUCT OWNER APPROVAL.

The Product Owner accepts the designated RC against
the approved Sprint 3 regression baseline and applicable
Final requirements within the documented verification scope.

The earlier QA HOLD is superseded for this RC by the
independently reviewed RC PASS / GO recommendation.

This decision supports progression to the controlled
Final release process, subject to the remaining release
integration and verification prerequisites.

The Final tag, exact Final SHA, post-merge CI, Final
Sonar evidence, source archive and package integrity
remain subject to separate verification.

S4-07 submission authorization under #289 is not granted
by this decision.

The v0.6 decision record is submitted for independent
review confirmation before closing S4-05.

No application code has been changed. The Sprint 3
release and historical verification records are preserved.
