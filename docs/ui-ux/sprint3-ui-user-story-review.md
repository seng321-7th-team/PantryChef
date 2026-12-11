# Sprint 3 – Figma–User Story Consistency Review

## 1. Document Information

| Field | Value |
|---|---|
| Project | PantryChef |
| Task | S3-04 |
| GitHub Issue | #153 |
| Sprint | Sprint 3 |
| Version | 0.1 |
| Status | Draft – Preliminary Review |
| Owner | Burcu Ücük |
| Reviewer | Bilgesu Nacak |
| Coordination | Tuğçe Çevik |
| Review Date | 6 December 2026 |
| Reviewed Revision | 5bd070a |
| Review Branch | feature/153-figma-user-story-review |
| Environment | Windows, Chrome, Vite |
| Application Mode | Mock data |
| OpenAPI Baseline | 0.3.0 |

## 2. Purpose

This document evaluates the consistency between the
Sprint 2 Figma prototypes, Sprint 3 MVP requirements,
applicable user stories, and the current PantryChef
frontend implementation.

The review covers the Waiter, Chef, and Restaurant
Manager interfaces, including role-specific actions,
order status representations, inventory information,
validation states, and error handling.

This document supplements the historical Sprint 2
UI–User Story review without replacing or modifying it.

## 3. Review Scope and Limitations

The preliminary review covers:

- Figma design references and documented user flows.
- Role-specific frontend screens.
- Order creation and cancellation representations.
- Kitchen board status transitions.
- Inventory and ingredient management.
- Recipe management and version history.
- Orders and audit log representations.
- MVP scope consistency.

The reviewed frontend runs in mock mode.

Real authentication, authorization, database
persistence, transactional stock operations, and
frontend–backend integration are not certified by
this preliminary review.

Final acceptance requires verification against the
integrated MVP.

## 4. Reference Documents

- [Product Backlog](../product-backlog.md)
- [Software Requirements Specification](../srs.md)
- [Non-Functional Requirements](../non-functional-requirements.md)
- [Figma Links](figma-links.md)
- [User Flows](user-flows.md)
- [UI Prototype](ui-prototype.md)
- [Sprint 2 UI–User Story Review](ui-user-story-review.md)
- [Demo Scenario](demo-scenario.md)
- [Figma Design](https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-2)

Sprint 3 requirements and backlog changes remain
subject to their respective review and approval
processes.

## 5. Review Status Definitions

| Status | Meaning |
|---|---|
| VISUAL MATCH | Relevant visual representation is consistent with the design. |
| PARTIAL | Some expected interface elements exist, but functionality or coverage is incomplete. |
| PENDING | Additional implementation or verification evidence is required. |
| OUT OF SCOPE | Functionality is excluded from the agreed Sprint 3 MVP. |

A visual match does not constitute successful
backend or end-to-end verification.

## 6. User Story Traceability

| User Story | Functional Requirement | Area | Related Issue |
|---|---|---|---|
| US-01 | FR-01 | Authentication and role access | #144 |
| US-02 | FR-02 | Ingredient management | #140, #135, #154 |
| US-03 | FR-03 | Inventory visibility | #119, #135 |
| US-04 | FR-04 | Stock adjustments | #119, #135, #154 |
| US-05 | FR-05 | Recipe management | #119, #140, #135, #154 |
| US-06 | FR-06 | Order creation | #145, #156 |
| US-07 | FR-07 | Stock reservation | #145, #156 |
| US-08 | FR-08 | Kitchen order visibility | #145, #181 |
| US-09 | FR-09 | Start preparation | #146, #181 |
| US-10 | FR-10 | Mark order ready | #146, #181 |
| US-11 | FR-11 | Pending cancellation | #147, #156 |
| US-12 | FR-12 | Exceptional late cancellation | #147, #156, #135, #144 |
| US-13 | FR-13 | Audit and stock history | #120, #135 |
| US-14 | FR-14 | Low-stock alerts | #120, #135 |

The mappings are based on the current Sprint 3
requirements and backlog review baseline and remain
subject to final cross-document verification.

## 7. Authentication and Role Access

Figma reference: scr-01-login.

The reviewed frontend provides a demo role selection
screen for Waiter, Chef, and Manager.

The interface explicitly states that no account,
password, or permission is checked in this build.

| Review Item | Status |
|---|---|
| Role selection representation | VISUAL MATCH |
| Real username/password authentication | PENDING |
| Account-derived role assignment | PENDING |
| Session expiration handling | PENDING |
| Backend authorization enforcement | PENDING |

Related issues: #144, #182.

## 8. Waiter Interface Review

Applicable stories: US-06, US-07, US-11, US-12.

Figma references:

- scr-02a-waiter-default
- scr-02b-waiter-insufficient-stock
- scr-02c-waiter-order-sent
- scr-02d-waiter-cancel-dialog
- scr-05f-authorized-waiter-late-cancel
- scr-05g-authorized-waiter-orders
- scr-05h-authorized-waiter-late-cancelled

| Review Item | Status |
|---|---|
| Order creation interface | PARTIAL |
| Menu and availability representation | PARTIAL |
| Current order representation | PARTIAL |
| Successful order submission | PENDING |
| Insufficient stock handling | PENDING |
| Atomic stock reservation | PENDING |
| Pending cancellation | PENDING |
| Authorized late cancellation | PENDING |

Final verification requires the working Waiter
interface and integrated order operations.

Related issues: #145, #147, #156, #182.

## 9. Chef Interface Review

Applicable stories: US-08, US-09, US-10.

Figma references:

- scr-03a-kitchen-board
- scr-03b-kitchen-deducting
- scr-03c-kitchen-preparing
- scr-03d-kitchen-conflict
- scr-03e-kitchen-ready

| Review Item | Status |
|---|---|
| Pending, Preparing and Ready representation | VISUAL MATCH |
| Preparation action | PARTIAL |
| Ready action | PARTIAL |
| Conflict handling | PENDING |
| Automatic refresh verification | PENDING |
| Exactly-once physical stock deduction | PENDING |
| No additional deduction on Ready | PENDING |
| Ready-order date filtering | PENDING |

The Figma prototype limits its demonstration
interactions to order #1042. This limitation must
not be treated as an MVP business rule.

Related issues: #145, #146, #181, #182.

## 10. Manager Interface Review

### 10.1 Inventory and Ingredient Management

Applicable stories: US-02, US-03, US-04, US-14.

Figma references: scr-04a through scr-04k.

| Review Item | Status |
|---|---|
| Inventory table representation | VISUAL MATCH |
| On-hand, reserved and available stock | PARTIAL |
| Low-stock representation | PARTIAL |
| New ingredient form | PARTIAL |
| Required-field validation | PARTIAL |
| Duplicate ingredient handling | PARTIAL |
| Zero-stock initialization | PARTIAL |
| Ingredient editing and lifecycle | PENDING |
| Stock adjustment operations | PENDING |
| Stock movement and reservation history | PENDING |

Mock ingredient operations must be distinguished
from persistent backend operations.

Related issues: #119, #120, #135, #140, #154.

### 10.2 Recipe Management

Applicable story: US-05.

Figma references: scr-06a, scr-06b, scr-06c,
scr-06e, scr-06f and scr-06h.

The reviewed Recipes screen displays sample menu
items, current recipe versions, and version history.

The interface explicitly states that New menu item
and Edit recipe are not connected in this build.

| Review Item | Status |
|---|---|
| Menu item list | VISUAL MATCH |
| Recipe version representation | VISUAL MATCH |
| Recipe ingredient lines | PARTIAL |
| New menu item creation | PENDING |
| Recipe editing | PENDING |
| Recipe quantity validation | PENDING |
| Persistent recipe version history | PENDING |

Related issues: #119, #135, #140, #154.

### 10.3 Orders and Audit Log

Applicable stories: US-11, US-12, US-13.

Figma references: scr-05a through scr-05h.

The reviewed interface displays sample orders,
order statuses, cancellation controls, and audit
log entries.

The interface explicitly states that Cancel and
Late cancel are not connected in this build.

| Review Item | Status |
|---|---|
| Order list representation | VISUAL MATCH |
| Order status representation | VISUAL MATCH |
| Audit log representation | VISUAL MATCH |
| Pending cancellation operation | PENDING |
| Late cancellation operation | PENDING |
| Mandatory late cancellation reason | PENDING |
| Persistent audit records | PENDING |

Related issues: #120, #135, #147, #182.

### 10.4 Staff Permissions

Figma reference: scr-08a-staff-permissions.

The reviewed frontend contains a sample staff
permissions screen. Changing and saving permissions
is not connected.

Dynamic staff administration is excluded from
the agreed Sprint 3 MVP.

The seeded ORDER_LATE_CANCEL permission and its
backend enforcement remain subject to verification.

| Review Item | Status |
|---|---|
| Dynamic staff permission management | OUT OF SCOPE |
| Seed-based permission enforcement | PENDING |
| Final MVP navigation consistency | PENDING |

Related issues: #124, #144, #150, #182.

## 11. Business Rule Verification

| Business Rule | Integrated Verification |
|---|---|
| Only authenticated Waiters create orders | PENDING |
| Order creation reserves stock atomically | PENDING |
| Available = On hand - Reserved | PENDING |
| Pending orders do not deduct physical stock | PENDING |
| Preparing consumes active reservations | PENDING |
| Physical stock is deducted exactly once | PENDING |
| Ready causes no additional deduction | PENDING |
| Pending cancellation releases reservations | PENDING |
| Late cancellation does not restore stock | PENDING |
| Late cancellation requires authorization and reason | PENDING |
| Inventory quantities remain non-negative | PENDING |
| Inactive ingredients are excluded from low-stock alerts | PENDING |

## 12. Preliminary Findings Register

| ID | Finding | Classification | Related Issue |
|---|---|---|---|
| S3-04-F01 | Figma table selector differs from the agreed optional table label. | Documented design difference | #156 |
| S3-04-F02 | Historical staff permissions screen remains visible in the demo. | Scope alignment | #124, #182 |
| S3-04-F03 | Demo role selection is not real authentication. | Integration pending | #144, #182 |
| S3-04-F04 | Kitchen prototype interactions are limited to a sample order. | Prototype limitation | #181 |
| S3-04-F05 | Uncertain order submission outcomes require additional verification. | Verification pending | #156 |
| S3-04-F06 | Recipe creation and editing are not connected. | Implementation pending | #135, #154 |
| S3-04-F07 | Manager cancellation controls are not connected. | Integration pending | #135, #147 |
| S3-04-F08 | Persistent stock and audit history require integrated evidence. | Verification pending | #119, #120, #182 |

These findings are preliminary observations.
Existing implementation issues are referenced to
avoid duplicating team responsibilities.

Final classifications and closure decisions require
review against the integrated application.

## 13. Supporting Evidence

- Reviewed application revision: 5bd070a.
- Review date: 6 December 2026.
- Local frontend: http://127.0.0.1:5173/
- Application mode: Mock data.
- Sprint 2 Figma design and exported prototype.
- Manual visual inspection of role-specific screens.
- Existing UI/UX documentation.

Automated test evidence, final application revision,
and integrated verification results will be added
when available.

## 14. Final Review Checklist

- [ ] Complete relevant Figma and user flow verification.
- [ ] Complete Waiter acceptance criteria verification.
- [ ] Complete Chef acceptance criteria verification.
- [ ] Complete Manager acceptance criteria verification.
- [ ] Confirm role-specific MVP scope consistency.
- [ ] Verify integrated order and inventory business rules.
- [ ] Finalize findings and follow-up issue references.
- [ ] Record final application revision and evidence.
- [ ] Obtain assigned reviewer approval.

## 15. Preliminary Conclusion

The reviewed frontend provides role-specific
representations of the planned PantryChef MVP.

Several interface elements are visually consistent
with the Sprint 2 design. However, mock data,
unconnected controls, and pending integration
prevent final MVP consistency approval.

S3-04 remains In Progress.

Final approval is pending integrated verification,
resolution or assignment of relevant findings,
and review by the assigned reviewer.

## 16. Follow-up Documentation Reconciliation

### 16.1 Review Baseline

Follow-up review date: 8 December 2026.

| Reference | Revision or Version |
|---|---|
| Original visual review | 5bd070a |
| Updated develop baseline | 8582ee0 |
| Sprint 3 Product Backlog draft (PR #128) | 856faf2 |
| Sprint 3 Requirements draft (PR #130) | ba6fe4d |
| OpenAPI contract version | 0.3.0 |

The original visual observations remain historical evidence
and are not represented as observations of the updated
application revision.

### 16.2 User Story and Requirement Traceability

All 14 MVP user story identifiers were compared against
the functional requirement traceability table in the
current Sprint 3 requirements draft.

| Verification | Result |
|---|---|
| US-01 through US-14 identifiers | 14/14 PASS |
| FR-01 through FR-14 mappings | 14/14 PASS |
| OpenAPI contract version identification | PASS |
| Final approved documentation baseline | PENDING |
| OpenAPI operation ID reconciliation | 14/14 PASS |
| Integrated application verification | PENDING |

US-15 and US-16 remain outside the Sprint 3 MVP scope.

The backlog and requirements references are draft revisions.
Final reconciliation must be performed against the approved
documentation baseline.

### 16.3 Updated Implementation Inventory

The updated develop baseline includes the following
frontend components and supporting modules:

| Area | Implementation Reference |
|---|---|
| Authentication | SignInPage.tsx |
| Inventory | InventoryStockPage.tsx |
| Stock history | StockHistory.tsx |
| Recipe management | RecipesHttpPage.tsx |
| Audit history | AuditLogPanel.tsx |
| Order submission | orderSubmissionStore.ts |
| Ingredient validation | ingredientForm.ts |
| Kitchen board | KitchenBoardPage.tsx |

These references establish implementation availability
at the source-file level only.

They do not establish successful runtime behavior,
authorization enforcement, transactional consistency,
or final acceptance.

### 16.4 Findings and Remaining Verification

All eight preliminary findings remain traceable to
their existing related implementation issues.

Final findings dispositions require current application
evidence and verification against the approved requirements
and OpenAPI contract.

No integrated verification result or final reviewer
approval is claimed by this documentation update.

### 16.5 OpenAPI Operation Traceability Verification

Verification date: 8 December 2026.

The API operation mappings in the Sprint 3 Product
Backlog and SRS drafts were compared using an automated
PowerShell verification against OpenAPI 0.3.0.

Verification baselines:

- Product Backlog: 856faf2.
- SRS: ba6fe4d.
- Application baseline: 8582ee0.
- OpenAPI contract: 0.3.0.

| Verification Metric | Result |
|---|---|
| Product Backlog mappings | 14/14 PASS |
| SRS mappings | 14/14 PASS |
| Total OpenAPI operation IDs | 33 |
| Referenced unique API operations | 27/27 PASS |
| Missing operation IDs | 0 |
| Cross-document mapping mismatches | 0 |
| Overall operation ID traceability | PASS |

All 14 MVP user story and functional requirement
API mappings are consistent across the reviewed
documentation drafts.

The verification confirms operation ID existence
and cross-document mapping consistency.

It does not certify request and response behavior,
authorization enforcement, transactional behavior,
or successful end-to-end integration.

Final reconciliation against approved documentation
and integrated application evidence remains pending.

## 17. Updated Implementation Evidence

Review date: 11 December 2026.

### 17.1 Updated Baseline

| Reference | Revision |
|---|---|
| Original visual review | 5bd070a |
| Previous documentation review | eb6ec1c |
| Frontend regression verification | 50bbf49 |
| Updated develop baseline | f3b8783 |
| Merged Product Backlog | PR #128 (50bbf49) |
| Requirements review candidate | PR #130 (cd525e1) |

The original mock-mode observations remain historical
evidence. This update does not repeat or replace the
original visual inspection.

### 17.2 Automated Regression Evidence

| Verification | Result |
|---|---|
| Manager regression tests | 362/362 PASS |
| Full frontend test files | 53/53 PASS |
| Full frontend tests | 1015/1015 PASS |
| Frontend line coverage | 97.19% |
| Typecheck | PASS |
| Lint | PASS |
| Production build | PASS |

The initial Kitchen Board timeout passed on isolated
recheck and subsequent full regression without code
changes. The full regression used two test workers.

These results were obtained at revision 50bbf49.
They are automated frontend evidence, not live
end-to-end acceptance results.

### 17.3 Updated Findings Register

| Finding | Updated evidence | Disposition |
|---|---|---|
| S3-04-F01 | Optional table label covered by NewOrderPage tests. | Design difference documented; integrated verification pending. |
| S3-04-F02 | Option A scope decision (#124); HTTP navigation tests exclude staff administration. | Outside MVP scope; final navigation verification pending. |
| S3-04-F03 | SignInPage and SessionShell authentication tests passed. | Implementation and automated evidence available; live verification pending. |
| S3-04-F04 | KitchenBoardPage tests passed 48/48, including actions on eligible orders. | Prototype limitation addressed by automated evidence. |
| S3-04-F05 | Order submission, retry, uncertain-outcome and retention tests passed. | Automated evidence available; integrated verification pending. |
| S3-04-F06 | Recipe and menu item implementation available; PRs #231, #238 and #242 merged. | Implementation available; live verification pending. |
| S3-04-F07 | Waiter cancellation and late cancellation merged in PR #237. Manager cancellation remains a separate verification item. | Partial progress; Manager cancellation pending. |
| S3-04-F08 | Inventory and audit frontend tests passed; demo lifecycle evidence merged in PR #240. | Supporting evidence available; live persistence verification pending. |

All eight original finding identifiers and their
historical observations remain preserved.

### 17.4 Remaining Final Review Activities

- Reconcile against the approved SRS and FR/NFR baseline
  after PR #130 is merged.
- Verify live role-specific frontend and backend behavior.
- Confirm Manager cancellation implementation status.
- Verify persistent inventory and audit behavior.
- Complete final findings disposition and CI verification.
- Obtain assigned reviewer approval.

Local live API verification was unavailable because the
backend environment was not running and Docker was
not accessible.

No final integrated acceptance is claimed.

Issue #153 remains In Progress.


## 18. Live Integrated UI Consistency Verification

Review date: 11 December 2026.

### 18.1 Execution Environment

| Property | Observed value |
|---|---|
| Reviewed develop revision | f3b87837cb72208d6211476f77675010225a2cb6 |
| Environment | Windows, WSL 2, Docker Compose |
| Docker Engine | 29.10.1 |
| PostgreSQL | 18.7 |
| Frontend | HTTP mode, API v1 |
| Browser | Microsoft Edge |
| Demo seed | SUCCESS |
| Initial container health | 3/3 healthy |
| API and database health | UP |

This section records live observations and supersedes
the previous local environment availability limitation.
Historical mock and automated evidence remains unchanged.

### 18.2 Integrated UI and User Story Verification

| Story | Observed behavior | Result |
|---|---|---|
| US-01 | Four demo accounts signed in; role-specific navigation observed. | PASS - UI |
| US-02 | Ingredient creation, required fields, threshold validation and duplicate rejection. | PASS |
| US-03 | Physical, reserved and available stock displayed consistently. | PASS |
| US-04 | Valid and invalid adjustments, opening stock and duplicate prevention. | PASS |
| US-05 | Initial recipe creation, quantity validation and v2 publishing. | PASS |
| US-06 | Waiter created orders with and without a table label. | PASS |
| US-07 | Pending order reserved 300 g without physical deduction. | PASS |
| US-08 | Waiter order appeared on the Chef Kitchen Board. | PASS |
| US-09 | Preparing transition consumed 300 g and cleared reservation. | PASS |
| US-10 | Ready transition caused no additional stock deduction. | PASS |
| US-11 | Pending cancellation released 300 g without physical deduction. | PASS |
| US-12 | Authorized Waiter late cancellation succeeded with mandatory reason. | PASS - Waiter path |
| US-13 | Stock history and selected Manager audit events observed. | PARTIAL |
| US-14 | Low-stock alerts appeared at zero stock and cleared after adjustment. | PASS - observed fixture |

These observations cover selected live UI scenarios.
They do not constitute full acceptance of all story
criteria or backend authorization paths.

S3-05 live Manager verification completed 18/18
selected UI tests successfully. See issue #154.

### 18.3 Observed Stock Lifecycle

All quantities below refer to Tomato in grams.

| Order | Stage | Physical | Reserved | Available |
|---|---|---:|---:|---:|
| #1 | Opening | 1000 | 0 | 1000 |
| #1 | Pending | 1000 | 300 | 700 |
| #1 | Preparing | 700 | 0 | 700 |
| #1 | Ready | 700 | 0 | 700 |
| #2 | Pending | 700 | 300 | 400 |
| #2 | Cancelled | 700 | 0 | 700 |
| #3 | Pending | 700 | 300 | 400 |
| #3 | Preparing | 400 | 0 | 400 |
| #3 | Late cancelled | 400 | 0 | 400 |

Intermediate cancellation stock states are supported
by the recorded stock history. Final stock was observed
as Tomato 400/0/400 g and test Milk 500/0/500 ml.

The Waiter interface prevented selecting a third
Tomato Soup portion when only two were available.

### 18.4 Updated Historical Findings

| Finding | Live disposition |
|---|---|
| S3-04-F01 | Optional table label verified with orders #1 and #2. |
| S3-04-F02 | Dynamic staff administration absent from observed role navigation. |
| S3-04-F03 | Real demo account authentication observed; full negative authorization verification remains separate. |
| S3-04-F04 | Real Chef board displayed and processed created orders. |
| S3-04-F05 | Uncertain submission and retry behavior not repeated in this UI session. |
| S3-04-F06 | Live ingredient and recipe creation, validation and version publishing verified. |
| S3-04-F07 | Normal and authorized Waiter cancellation verified; Manager order list and cancellation remain blocked. |
| S3-04-F08 | Persistent stock history and selected audit events verified; complete order-history verification remains pending. |

### 18.5 Additional Live Findings

| ID | Observation | Status | Follow-up |
|---|---|---|---|
| S3-04-F09 | Manager Orders list displays an API integration placeholder. | BLOCKED | #135, #182 |
| S3-04-F10 | Dedicated Waiter Orders page displays an API integration placeholder. | BLOCKED | #156, #182 |
| S3-04-F11 | Available portions remained stale immediately after submission and updated after page refresh. | OPEN - review needed | #156, #182 |

The findings apply to the tested revision and must be
reconciled with the final integrated implementation.
No implementation changes are included in this review.

### 18.6 Remaining Review Activities

- Confirm final approved requirements baseline after PR #130.
- Reconcile the identified integration findings.
- Verify affected paths on the final release revision.
- Obtain assigned reviewer approval.

The live review substantially advances S3-04 but
does not claim final MVP consistency approval.
Issue #153 remains In Progress.
