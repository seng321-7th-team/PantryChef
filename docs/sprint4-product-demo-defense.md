# PantryChef - Final Product Demo and Defense Content

**Course:** BM321 - Software Engineering
**Sprint:** Sprint 4 - Final Project Delivery
**Task:** S4-06 (#287)
**Owner:** Burcu Ucuk
**Independent reviewer:** Bilgesu Nacak
**Version:** 0.2
**Date:** 22 December 2026
**Status:** Presentation and defense review candidate
**Preparation baseline:** a202843f2d9deb6a4da9bada75b6f6a0d3ff4036

## 1. Purpose and Scope

This document prepares the Product Owner contribution
to the Final Sprint presentation, live demonstration and
jury defense.

It covers stakeholder needs, approved product scope,
backlog prioritization, requirements traceability,
business rules, acceptance decisions and individual
contribution evidence.

Preparation does not establish Final product acceptance,
rehearsal completion or submission authorization.

## 2. Product Problem and Stakeholders

PantryChef addresses restaurant inventory and order
management problems caused by disconnected stock records,
manual ingredient calculations and insufficient visibility
of order progress.

The product connects inventory, recipes and restaurant
orders through a role-based operational workflow.

| Stakeholder | Primary need | Product response |
| --- | --- | --- |
| Restaurant Manager | Reliable stock visibility and operational control | Inventory, recipes, adjustments, audit history and Staff administration |
| Waiter | Reliable order submission and status tracking | Order creation, dedicated Orders interface and cancellation guidance |
| Chef | Accurate kitchen workload and preparation status | Kitchen board and controlled order transitions |
| Restaurant management | Consistent records and accountability | Reservation rules, transaction integrity and operational history |
| Supplier | Future purchasing and goods receipt coordination | External stakeholder; procurement is outside Final scope |

Primary product objectives:

- Prevent inconsistent stock and reservation effects.
- Make order progress visible to authorized roles.
- Maintain traceable operational changes.
- Provide safe recovery from uncertain order submission.
- Deliver a reproducible integrated application.

## 3. Approved Final Product Scope

Sources:

- [Approved scope decision register](sprint4-scope-decision-register.md)
- [Approved requirements freeze v1.0](sprint4-requirements-freeze.md)
- [Software Requirements Specification](srs.md)
- [Functional and non-functional requirements](non-functional-requirements.md)
- [Product Backlog](product-backlog.md)

The approved Final requirements baseline preserves
FR-01 through FR-14 and introduces FR-15 through FR-17.

It preserves NFR-01 through NFR-17 and
BR-01 through BR-13.

### 3.1 Final Functional Priorities

| Requirement | User story | Product value |
| --- | --- | --- |
| FR-15 | US-17 - Manage Staff Status and Permissions | Manager-only account status and Waiter permission management |
| FR-16 | US-18 - Track Orders in a Dedicated Waiter Interface | Clear order tracking and authorized cancellation |
| FR-17 | US-19 - Recover Safely from Uncertain Order Submission | Safe retry without duplicate logical orders |

Additional operational priorities include:

- Global low-stock monitoring across inventory pages.
- Accurate recipe versions and historical movement records.
- Manager form validation and feedback.
- API compatibility and role-based authorization.
- Transaction integrity and reliable order lifecycle behavior.
- Real-stack frontend integration and critical quality remediation.

### 3.2 Explicit Scope Exclusions

The Final scope does not include:

- US-15 - Create Purchase Orders.
- US-16 - Receive Goods Without Duplicate Stock Updates.
- Supplier-facing authenticated application workflows.
- Staff account creation.
- Staff role changes.
- Password management.
- Physical deletion of Staff accounts.
- A new Delivered order status.
- Standalone reservation read endpoints.

The approved Staff functionality is deliberately reduced
to account listing and details, active-status management
and applicable Waiter permissions.

The planned reservation read endpoints remain outside
the implemented Final scope. Atomic reservation effects
during order creation remain mandatory.

The API contract was updated to version 0.5.1 through
[PR #335](https://github.com/seng321-7th-team/PantryChef/pull/335).

This metadata clarification does not introduce the
excluded reservation or account-creation functionality.

## 4. Backlog Prioritization

The Product Owner prioritizes reliability, authorization,
stock consistency and the essential operational workflows
before optional expansion.

P0 / MUST requirements are necessary for the approved
Final product. Low-risk maintainability work may be
classified as SHOULD unless required for mandatory
correctness or security.

| Story | Approved priority | Estimate |
| --- | --- | ---: |
| US-17 - Staff Management | P0 / MUST | 8 SP |
| US-18 - Dedicated Waiter Orders | P0 / MUST | 5 SP |
| US-19 - Retry and Recovery | P0 / MUST | 5 SP |
| Total new story estimates | | 18 SP |

All six team members had acknowledged these estimates by
20 December 2026.

The story estimates are separate from Sprint 4 task
estimates and individual workload points.

The reduced Staff scope balances operational needs,
security, feasibility and the Final delivery schedule.
Procurement remains excluded instead of weakening
mandatory stock and order integrity.

Requirements are controlled through the approved
Product Owner change-control process.

Evidence:

- [S4-01 scope approval, PR #304](https://github.com/seng321-7th-team/PantryChef/pull/304)
- [S4-02 baseline approval, PR #310](https://github.com/seng321-7th-team/PantryChef/pull/310)
- [Final requirements freeze, PR #339](https://github.com/seng321-7th-team/PantryChef/pull/339)
- [Requirements freeze issue #267](https://github.com/seng321-7th-team/PantryChef/issues/267)

## 5. Requirements-to-Test Traceability

The approved
[Final traceability matrix](testing/sprint4-requirements-traceability.md)
connects requirements, user stories, API operations,
design references, implementation tasks and planned tests.

### 5.1 Primary Defense Example - Safe Order Retry

| Traceability element | Actual artifact |
| --- | --- |
| Stakeholder need | Waiter must recover from an uncertain order submission |
| Functional requirement | FR-17 |
| User story | US-19 |
| Related requirements | FR-06 and FR-07 |
| Business rules | BR-02 atomic reservation and BR-11 duplicate request safety |
| API operations | createOrder, getOrder, listOrders |
| Planned verification | S4-RTC-13, S4-RTC-14 and S4-RTC-16 |
| QA cases | O09, O10 and complementary O02 |
| Backend implementation | S4-17, issue #286, PR #311 |
| Frontend implementation | S4-36, issue #256, PR #317 |
| Real-stack automated evidence | S4-24 (#299), PR #328; lost-response E2E order retry scenario |
| Supporting integration work | S4-39 (#259), PR #332; idempotency-key generation |
| Product Owner review | S4-04, issue #282, PR #338 |

Expected behavior:

1. The Waiter submits a logical order.
2. The response is lost or its outcome becomes uncertain.
3. The interface does not report unconfirmed success.
4. Retrying the same logical order reuses its idempotency key.
5. At most one order and one reservation effect persist.
6. A genuinely new order uses a new key.

Implementation and verification evidence:

- [Backend lifecycle hardening, PR #311](https://github.com/seng321-7th-team/PantryChef/pull/311)
- [Waiter retry and Orders interface, PR #317](https://github.com/seng321-7th-team/PantryChef/pull/317)
- [QA confirmation in PR #338](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7960301870)
- [Develop CI #959](https://github.com/seng321-7th-team/PantryChef/actions/runs/51116112038)

QA confirmed that the existing lost-response browser
scenario passed in Chromium and Firefox at revision
25683fa, with one persisted order and reservation effect.

This is revision-specific automated evidence, not a
new Product Owner manual execution or Final RC acceptance.

### 5.2 Additional Traceability Examples

| Requirement and story | Implementation | Verification |
| --- | --- | --- |
| FR-15 / US-17 | PR #306, PR #322, PR #321 | S4-RTC-06 through S4-RTC-11; role checks, Staff changes and audit evidence |
| FR-16 / US-18 | PR #317 and PR #332 | S4-RTC-12 and S4-RTC-15; order tracking, authorization and cancellation |
| FR-14 / US-14 | PR #324 and associated low-stock implementation | Global low-stock summary, pagination and applicable threshold checks |

## 6. Product Owner Presentation Script

Proposed duration: approximately three minutes.

The timing follows the current S4-12 jury runbook draft
and remains subject to team and presentation-format
confirmation.

### Part A - Product Problem (approximately 40 seconds)

PantryChef is a restaurant inventory and order management
system. Our main objective is to connect stock availability,
recipes and restaurant orders in one consistent workflow.

Managers need reliable inventory information, Waiters need
safe order submission and order tracking, and Chefs need
a clear preparation queue. These needs define the product's
role-based requirements.

### Part B - Approved Scope (approximately 50 seconds)

In the Final Sprint, we preserved the accepted MVP
requirements and introduced three additional functional
requirements: reduced Staff administration, dedicated
Waiter Orders, and safe recovery from uncertain submission.

We prioritized operational correctness and security.
Procurement, account creation, role changes and password
management remain outside the approved Final scope.

The requirements were formally frozen through PRs #310
and #339 following independent review.

### Part C - Traceability Example (approximately 50 seconds)

A representative example is FR-17, supported by US-19.

A Waiter may submit an order successfully but lose the
server response. Without retry protection, another
submission could create a duplicate order or reserve
ingredients twice.

Our requirement therefore connects to backend idempotency,
the frontend recovery interface and automated lost-response
verification. The test checks that retry produces only
one persisted order and reservation effect.

### Part D - Acceptance and Handoff (approximately 40 seconds)

As Product Owner, I connect approved requirements to
implementation and verification evidence, document
limitations and record acceptance decisions.

Sprint 3 was formally accepted with twelve of twelve
Product Owner acceptance criteria satisfied.

Final acceptance is a separate activity. It requires
exact release-candidate evidence and independent QA review.

The demonstration will illustrate the approved operational
workflow, including reservation, preparation, cancellation,
role authorization and stock consistency.

The final presentation wording must be updated after
S4-04 and S4-05 are formally completed.

## 7. Live Product Demonstration Contribution

Sources:

- [Approved demo fixtures](sprint4-demo-fixtures.md)
- [S4-11 fixture PR #296](https://github.com/seng321-7th-team/PantryChef/pull/296)
- [S4-12 jury runbook draft, PR #327](https://github.com/seng321-7th-team/PantryChef/pull/327)

The jury environment uses the real frontend, API,
PostgreSQL and a dedicated jury fixture dataset.

### 7.1 Expected Starting Conditions

| Property | Expected value |
| --- | --- |
| Menu item | Tomato Soup |
| Tomato per portion | 300 g |
| Tomato on hand | 1000 g |
| Tomato reserved | 0 g |
| Tomato available | 1000 g |
| Active low-stock fixture ingredients | 51 |

The 1000 g jury baseline must not be confused with the
E2E or performance fixture opening-stock values.

### 7.2 Expected Order Lifecycle and Cancellation

| Step | Order state | On hand (g) | Reserved (g) | Available (g) |
| --- | --- | ---: | ---: | ---: |
| Opening inventory | None | 1000 | 0 | 1000 |
| Waiter creates order A | PENDING | 1000 | 300 | 700 |
| Chef starts order A | PREPARING | 700 | 0 | 700 |
| Chef completes order A | READY | 700 | 0 | 700 |
| Waiter creates order B | PENDING | 700 | 300 | 400 |
| Waiter cancels order B | CANCELLED | 700 | 0 | 700 |
| Authorized Waiter creates order C | PENDING | 700 | 300 | 400 |
| Chef starts order C | PREPARING | 400 | 0 | 400 |
| Authorized late cancellation of C | CANCELLED | 400 | 0 | 400 |

Each order contains one portion.

Product Owner explanation:

- Available stock equals on-hand stock minus reservations.
- Pending orders reserve stock without consuming it.
- Starting preparation consumes the reserved stock once.
- READY causes no second deduction.
- Pending cancellation releases the reservation.
- Authorized late cancellation requires a reason and
  does not automatically restore consumed stock.

Unauthorized late cancellation must be rejected without
changing operational state.

These are expected demo values, not executed rehearsal
results.

### 7.3 Final Feature Demonstration Selection

| Feature | Product Owner explanation |
| --- | --- |
| Staff | Manager-only account management within reduced scope |
| Waiter Orders | Dedicated tracking with appropriate role and status behavior |
| Retry | Safe recovery without duplicate logical order effects |
| Low-stock monitoring | Global qualifying records, not only the visible page |
| History | Traceable movements with recorded ingredient names and units |

The Product Owner contributes the requirement and
business-rule explanations. The detailed live interface
execution remains coordinated with the implementation
engineer and Scrum Master.

Any deliberate network failure demonstration must use
an approved isolated scenario or recorded evidence.
Avoid creating uncontrolled duplicate orders during
the jury presentation.

The exact sequence and duration require team confirmation
before the December 25 rehearsal.

## 8. Product Owner Acceptance Status

### 8.1 Historical Sprint 3 Evidence

| Item | Verified historical result |
| --- | --- |
| Release tag | sprint-3 |
| Release SHA | 67f488acf0f612342e2ba98a01d5db366b6b9a6d |
| Final release CI | #745 PASS |
| Backend unit-only line coverage | 84.27% |
| Applicable coverage threshold | 50% |
| Product Owner acceptance | 12/12 PASS |
| Independent reviewer | Beyzanur Alpay |
| Formal decision | ACCEPTED |

Source: [S3-06 final acceptance decision](https://github.com/seng321-7th-team/PantryChef/issues/155#issuecomment-7671224020).

The historical Sprint 3 evidence is preserved.

### 8.2 Final Sprint Evidence Status

| Activity | Status on 22 December |
| --- | --- |
| S4-01 approved scope | Complete |
| S4-02 requirements freeze | Approved, version 1.0 |
| S4-03 Manager and Staff form quality | Complete |
| S4-04 UI and business-rule acceptance | In progress; preliminary review findings addressed, remaining verification pending |
| S4-05 Final Product Owner acceptance | Pending |
| S4-06 presentation and defense content | Review candidate |
| S4-07 submission authorization | Pending |
| S4-12 rehearsal | Planned for 25 December |

The presentation must distinguish approved requirements,
completed implementation tasks, measured verification
results and formal product acceptance.

No Final release or submission authorization is asserted
by this document.

## 9. Individual Contribution Evidence

| Contribution | Traceable evidence |
| --- | --- |
| Product scope and decision reconciliation | S4-01 #265; PR #304 |
| Final SRS, backlog and traceability | S4-02 #267; PR #310 |
| Formal requirements freeze documentation | PR #339 |
| Manager and Staff form quality implementation | S4-03 #269; PR #322 |
| UI and business-rule acceptance evidence | S4-04 #282; PR #338 |
| Approved API contract decision | PR #305 |
| Historical MVP acceptance | S3-06 #155; PR #252 |
| Product presentation and defense preparation | S4-06 #287 |

Evidence demonstrations should show actual commits,
merged pull requests, approved documentation and
attributable decisions.

Pending work must not be presented as a completed
individual contribution.

## 10. Product Defense Question Bank

### Q1. What problem does PantryChef solve?

It connects inventory, ingredients, recipes and orders
so that restaurant staff can work with consistent
stock information and visible order states.

### Q2. Why is the Staff scope reduced?

The essential operational need is managing existing
account status and applicable Waiter permissions.
Account creation, role changes, password management
and deletion introduce additional security and
implementation complexity outside the approved scope.

### Q3. Why are procurement and goods receipt excluded?

They are future product capabilities. Their exclusion
protects the Final Sprint focus on reliable restaurant
operations and mandatory delivery requirements.

### Q4. How do you prioritize the Product Backlog?

Mandatory business correctness, security and essential
stakeholder workflows take priority over optional
expansion and low-risk maintainability improvements.

### Q5. What is requirements traceability?

It connects a requirement to its user story, design,
implementation task and verification evidence so that
the team can demonstrate why a feature exists and
how its behavior was checked.

### Q6. Why are reserved and available stock different?

Reserved stock belongs to pending orders but is still
physically present. Available stock is the quantity
that can be assigned to additional orders.

### Q7. When is stock physically consumed?

At the transition from PENDING to PREPARING.
The READY transition does not consume stock again.

### Q8. Why is late cancellation different?

Once preparation has started, the ingredients may have
been consumed. Late cancellation therefore requires
appropriate authorization and a reason, and does not
automatically increase physical stock.

### Q9. How are duplicate orders prevented?

The same logical retry uses the same idempotency key.
The application and server distinguish retry from
a new order, and verified scenarios check that duplicate
reservation effects are prevented.

### Q10. Why is the global low-stock count important?

A Manager must see all qualifying active ingredients.
Counting only visible rows can hide shortages on
later inventory pages.

### Q11. Does client-side role validation provide security?

No. It provides appropriate user experience.
Server-side authorization remains authoritative.

### Q12. Does passing CI mean that the product is accepted?

No. CI supports the acceptance decision, but the
Product Owner must also reconcile approved requirements,
business rules, outstanding findings and independent
QA review against the exact release candidate.

### Q13. What is the distinction between requirements
freeze and feature freeze?

Requirements freeze establishes the approved scope
and change-control baseline. Feature freeze concerns
the completion and stabilization of implementation.
Neither automatically establishes Final product acceptance.

### Q14. How do you handle incomplete verification?

Record the exact tested revision, environment, evidence
and limitation. Do not report unexecuted checks as passed.
Release-blocking findings must be resolved before
formal acceptance.

### Q15. What was your individual contribution?

I prepared and reconciled the Final scope, requirements,
backlog, traceability, Manager and Staff form quality,
Product Owner UI verification and acceptance decisions.

My contributions are traceable through the issues
and pull requests listed in Section 9.

## 11. Rehearsal Coordination and Readiness

| Coordination item | Status |
| --- | --- |
| Product Owner content prepared | Candidate |
| Approved requirements and backlog references | Included |
| Expected jury fixture and business-rule results | Included |
| Alignment with S4-12 draft | Documented; confirmation pending |
| Official presentation duration | Pending confirmation |
| December 25 rehearsal | Not yet executed |
| Final product acceptance | Pending S4-05 |
| Independent S4-06 review | Pending |

Before rehearsal:

- Confirm the presentation allocation with the Scrum Master.
- Reconcile product acceptance wording with approved evidence.
- Confirm the isolated jury fixture baseline.
- Agree on the live demonstration handoff and fallback.
- Preserve all historical Sprint 3 evidence.

## 12. S4-06 Acceptance Crosswalk

| Acceptance criterion | Document evidence | Candidate status |
| --- | --- | --- |
| AC1 - Problem, stakeholders, objectives and Final scope | Sections 2, 3 and 6 | Prepared |
| AC2 - Priorities, exclusions and Product Owner decisions | Sections 3 and 4 | Prepared |
| AC3 - Actual requirement-to-test example | Section 5 | Prepared |
| AC4 - Demo fixtures and jury runbook alignment | Sections 7 and 11 | Candidate prepared; coordination confirmation pending |
| AC5 - Individual contributions and defense questions | Sections 8, 9 and 10 | Prepared |
| AC6 - GitHub traceability and independent approval | Supporting references and S4-06 PR | Formal review pending |

## 13. Current Decision

PRODUCT DEMO AND DEFENSE CONTENT - REVIEW CANDIDATE.

The presentation content, demonstration contribution,
traceability example and defense preparation are
documented for independent review.

S4-06 does not authorize Final product acceptance,
claim rehearsal completion or establish submission readiness.
