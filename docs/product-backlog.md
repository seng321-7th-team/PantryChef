# PantryChef — Product Backlog (Sprint 3 Refinement)

**Project:** PantryChef — Restaurant Order and Inventory Management System  
**Course:** BM 321 / SENG 321 — Software Engineering  
**Baseline:** Sprint 2 — Requirements & Architecture (PR #55)\
**Current Sprint:** Sprint 3 — MVP & CI/CD\
**Document:** Product Backlog — Sprint 3 Refinement\
**File:** `docs/product-backlog.md`  
**Responsible:** Burcu Ücük — Product Owner / Requirements Engineer  
**QA Reviewer:** Beyzanur Alpay  
**API Reviewer:** Ayşe  
**Scope Reviewer:** Tuğçe  
**Version:** 3.1 — Sprint 3 Scope and Backlog Refinement\
**Date:** 1 December 2026\
**Tracking:** [S3-02 — Issue #125](https://github.com/seng321-7th-team/PantryChef/issues/125); [S3-01 — Issue #124](https://github.com/seng321-7th-team/PantryChef/issues/124)\
**Status:** Draft — Pending QA, API, scope, and team review

---

## 1. Purpose

This document refines the Sprint 2 product backlog for Sprint 3 (MVP & CI/CD). It retains the agreed Epics, Features, User Stories, implementation Tasks, Acceptance Criteria, priorities, Story Points, dependencies, and proposed responsible roles, while improving testability and traceability. It is a requirements-planning artifact, not evidence that the features have been implemented.

The Sprint 1 Project Proposal and System Vision & Boundary are the scope baseline. The Sprint 3 SRS refinement (`docs/srs.md`, PR #130) and OpenAPI 0.4.0 (`api/openapi.yaml`) are cross-check references; discrepancies must be resolved through team review rather than silently changing the approved behavior.

The backlog represents product requirements and planned implementation work. Story Points and proposed owners are preliminary and may be revised by the development team. No team approval or implementation completion is implied by this draft.

## 2. Product Overview

PantryChef is a restaurant order and ingredient inventory management system designed to reduce duplicate order entry, prevent ingredient over-allocation, and improve coordination between waiters, kitchen staff, and restaurant managers.

### 2.1 Primary Actors

- **Waiter:** Creates orders, views order status, and cancels eligible orders.
- **Chef / Kitchen Staff:** Views incoming orders, starts preparation, and marks orders as ready.
- **Restaurant Manager:** Manages ingredients, recipes, inventory, alerts, and authorized cancellations.

Suppliers are external stakeholders for future purchasing and goods receipt workflows, not authenticated MVP actors.

### 2.2 MVP Scope

The MVP includes:

1. Staff login (`POST /auth/login`), identity retrieval (`GET /auth/me`), and server-side role-based access. Staff accounts and `ORDER_LATE_CANCEL` permission are provisioned through seed data (S3-11).
2. Ingredient inventory, menu item and versioned recipe management.
3. Order creation and validation restricted to authenticated `WAITER` users, without a separate order-creation permission.
4. Atomic ingredient reservation when an order is created.
5. Kitchen order queue and preparation status updates.
6. Physical stock deduction exactly once when preparation begins.
7. Order cancellation according to role and preparation status.
8. Low-stock monitoring and alerts.
9. Basic order and inventory traceability.

### 2.3 Out of Scope for MVP

The following features are deferred:

- Delivery and delivery-status management.
- Online payment and billing integration.
- Customer-facing ordering applications.
- Supplier integration.
- Automated purchase orders.
- Goods receipt processing.
- Advanced analytics and demand forecasting.
- Table reservations (ingredient reservations remain in scope).

Staff account administration (listing, creation, editing, deactivation, management APIs/screens and dynamic permission grants or revocations) is outside the Sprint 3 MVP under the Option A decision recorded in S3-01 (#124). It may be reconsidered during Final, subject to team agreement. Authentication and server-side authorization remain in scope. API alignment is tracked under S3-14 (#142).

The `Delivered` order status is not part of the MVP. The Supplier is an external stakeholder, not an MVP application actor.

## 3. Core Business Rules

**BR-01 — Order States**

The MVP order states are `Pending`, `Preparing`, `Ready`, and `Cancelled`.

**BR-02 — Atomic Reservation**

When a waiter creates an order, the system checks all required ingredients. If any ingredient is insufficient, the entire order is rejected without creating partial reservations or changing inventory quantities.

**BR-03 — Available Inventory**

Available quantity is calculated as:

`Available Quantity = Physical Quantity - Reserved Quantity`

**BR-04 — Pending Order**

When an order is successfully created, its required ingredients are reserved and its status becomes `Pending`. Physical stock is not deducted.

**BR-05 — Start Preparation**

When the chef starts preparation, the order changes from `Pending` to `Preparing`. Active ingredient reservations transition to `CONSUMED`, reserved quantities decrease, and physical inventory is deducted exactly once in the same atomic transaction.

**BR-06 — Ready Order**

When preparation finishes, the chef changes the order from `Preparing` to `Ready`. No additional stock deduction occurs.

**BR-07 — Cancellation Before Preparation**

A waiter or restaurant manager may cancel a `Pending` order. Its reservations are released, and physical stock remains unchanged.

**BR-08 — Cancellation After Preparation Starts**

Only a restaurant manager or a waiter with the `ORDER_LATE_CANCEL` permission may cancel a `Preparing` or `Ready` order. A cancellation reason and audit record are required. Consumed physical stock is not automatically restored.

**BR-09 — Inventory Consistency**

Concurrent order operations must not cause negative available inventory, duplicate reservations, or duplicate stock deductions.

**BR-10 — Authorization and Traceability**

Unauthorized operations must be rejected. Significant inventory and order changes must be traceable.

## 4. Prioritization and Estimation

| Priority | Meaning |
|---|---|
| P0 | Essential for MVP functionality |
| P1 | Important enhancement or post-MVP functionality |

Story Points use a relative estimation scale: 1, 2, 3, 5, 8, and 13.

Story Points indicate estimated implementation complexity, not hours or guaranteed delivery commitments.

## 5. Epic Overview

| Epic ID | Epic | Priority |
|---|---|---|
| EP-01 | Access Control and Roles | P0 |
| EP-02 | Ingredient Inventory Management | P0 |
| EP-03 | Recipe Management | P0 |
| EP-04 | Order Creation and Atomic Reservation | P0 |
| EP-05 | Kitchen Workflow and Stock Consumption | P0 |
| EP-06 | Order Cancellation and Auditability | P0 |
| EP-07 | Low-Stock Alerts | P0 |
| EP-08 | Purchase Orders and Goods Receipt | P1 |

---

## 6. Detailed Product Backlog

### EP-01 — Access Control and Roles

**Feature:** Staff authentication and server-side role-based operation permissions.

#### US-01 — Role-Based Authorization

**As a** restaurant manager,  
**I want** staff to authenticate and system operations to be restricted according to staff roles,\
**so that** only authorized employees can perform sensitive actions.

- **Priority:** P0
- **Story Points:** 5
- **Proposed Owner:** Backend / API Team
- **Dependencies:** None

**Acceptance Criteria**

**Given** a staff account with a defined role and permissions,\
**When** the account attempts the relevant protected operation, the following expected outcomes apply to the relevant positive or negative scenario:

1. **Then:** The system recognizes the Waiter, Chef, and Restaurant Manager roles.
2. **Then:** Waiters can create orders and cancel eligible orders.
3. **Then:** Chefs can view kitchen orders and update preparation states.
4. **Then:** Restaurant Managers can manage inventory and recipes.
5. **Then:** Unauthorized operations are rejected without changing data.
6. **Then:** Late cancellation is restricted to managers and Waiters with `ORDER_LATE_CANCEL`, subject to US-12.
7. **Given** a valid seeded staff account, **when** login is requested, **then** authentication succeeds and `GET /auth/me` returns the authenticated identity and authorization information.
8. **Given** invalid credentials or an unauthenticated request to a protected operation, **when** the request is submitted, **then** it is rejected without protected data changes.
9. **Given** the Sprint 3 scope, **when** staff accounts and special permissions are provisioned, **then** seed data is used; no staff administration API or screen is required.

**Implementation Tasks**

- Define role identifiers and permissions; implement login and current-user retrieval.
- Coordinate seed-based staff accounts and special permissions with S3-11.
- Implement authorization checks.
- Protect order and inventory operations.
- Write positive and negative authorization tests.

### EP-02 — Ingredient Inventory Management

**Feature:** Ingredient records and inventory quantities.

#### US-02 — Manage Ingredients

**As a** restaurant manager,  
**I want** to create, view, update, and deactivate ingredient records,  
**so that** restaurant inventory information remains accurate.

- **Priority:** P0
- **Story Points:** 5
- **Proposed Owner:** Backend / Inventory Team
- **Dependencies:** US-01

**Acceptance Criteria**

**Given** an ingredient management request and the relevant actor,\
**When** the request is submitted or the resulting record is inspected, the following expected outcomes apply to the relevant positive or negative scenario:

1. **Then:** A manager can create an ingredient with a name, unit, and low-stock threshold.
2. **Then:** Newly created ingredients have `onHand = 0` and `reserved = 0`; nonzero opening stock in the creation request is rejected.
3. **Then:** Initial physical stock is recorded separately through an authorized INITIAL_STOCK inventory adjustment.
4. **Then:** The initial stock adjustment records the responsible actor, timestamp, and reason.
5. **Then:** Required fields are validated.
6. **Then:** Physical quantity cannot be negative.
7. **Then:** Existing ingredient records can be updated by authorized managers; unauthorized users cannot modify ingredients.
8. **Then:** Deactivation does not invalidate historical order records.

**Contract clarification:** New ingredients start with zero physical and reserved stock. Ingredient creation shall not accept an opening stock quantity; a nonzero opening quantity in a creation request shall be rejected. Initial stock shall be recorded separately through an authorized INITIAL_STOCK inventory adjustment.

**Implementation Tasks**

- Define ingredient data model.
- Implement ingredient management operations.
- Validate input fields.
- Implement authorization and tests.
- Initialize new ingredients with zero physical and reserved stock.
- Record initial stock through an audited INITIAL_STOCK adjustment.

#### US-03 — View Available Stock

**As a** restaurant manager,  
**I want** to see physical, reserved, and available ingredient quantities,  
**so that** I can understand current inventory availability.

- **Priority:** P0
- **Story Points:** 3
- **Proposed Owner:** Backend / Inventory Team
- **Dependencies:** US-02

**Acceptance Criteria**

**Given** an ingredient with physical and reserved quantities,\
**When** inventory is retrieved or an order operation occurs, the following expected outcomes apply to the relevant positive or negative scenario:

1. **Then:** Physical and reserved quantities are stored or reliably derived.
2. **Then:** Available quantity equals physical quantity minus reserved quantity.
3. **Then:** Available quantity cannot become negative through normal order operations.
4. **Then:** Inventory values are updated consistently after reservation, consumption, and cancellation.

**Implementation Tasks**

- Define physical and reserved quantity handling.
- Implement available-stock calculation.
- Test quantity changes across order transitions.

#### US-04 — Record Inventory Adjustments

**As a** restaurant manager,  
**I want** to correct inventory quantities with an explanation,  
**so that** stock discrepancies can be recorded transparently.

- **Priority:** P0
- **Story Points:** 5
- **Proposed Owner:** Backend / Inventory Team
- **Dependencies:** US-01, US-02, US-03

**Acceptance Criteria**

**Given** an inventory adjustment request and existing reservations,\
**When** the adjustment is submitted, the following expected outcomes apply to the relevant positive or negative scenario:

1. **Then:** Only authorized managers can adjust physical stock.
2. **Then:** Every adjustment includes a quantity change and reason.
3. **Then:** The system records the responsible user and timestamp.
4. **Then:** Adjustments that would make physical quantity lower than reserved quantity are rejected.
5. **Then:** Adjustments do not silently remove existing reservations.

**Implementation Tasks**

- Implement adjustment operation.
- Add inventory adjustment audit records.
- Validate quantity constraints.
- Test authorized and unauthorized adjustments.

### EP-03 — Recipe Management

**Feature:** Recipe ingredient requirements.

#### US-05 — Manage Recipes

**As a** restaurant manager,  
**I want** to define ingredient quantities required for menu items,  
**so that** the system can calculate inventory requirements automatically.

- **Priority:** P0
- **Story Points:** 8
- **Proposed Owner:** Backend / Inventory Team
- **Dependencies:** US-02

**Acceptance Criteria**

**Given** a recipe or recipe update request,\
**When** the recipe is saved or an existing order is inspected, the following expected outcomes apply to the relevant positive or negative scenario:

1. **Then:** A manager can create and update recipes.
2. **Then:** Each recipe contains ingredient references and quantities per portion.
3. **Then:** Ingredient quantities must be positive.
4. **Then:** A recipe cannot reference an invalid ingredient; inactive ingredient handling shall follow the reviewed API and recipe rules. A recipe containing an inactive ingredient yields zero available portions.
5. **Then:** Only authorized users can modify recipes.
6. **Then:** Existing orders retain their original ingredient requirements when recipes are updated.
7. **Given** an authorized Manager and valid menu item data, **when** a menu item is created, edited or archived, **then** the corresponding catalogue record is updated according to the reviewed API; existing orders retain their snapshots.
8. **Given** a menu item with a current recipe, **when** the catalogue is retrieved, **then** the available portion count reflects the current recipe and available inventory.

**Contract clarification:** Menu item create and update requests shall use a non-negative TRY price not exceeding 9999999999.99, with a monetary precision of two decimal places, in accordance with OpenAPI 0.4.0.

Menu catalogue acceptance coverage is included here for review with the SRS/API owners under S3-14. The US-05 identifier and P0 priority are preserved. Its estimate was revised from 5 to 8 Story Points following development team coordination in Issue #125 on 8 December 2026.

**Implementation Tasks**

- Define recipe and recipe-ingredient models.
- Implement recipe management and coordinate menu catalogue operations and available-portion calculation with S3-37A/B.
- Validate recipe quantities.
- Preserve order ingredient snapshots.
- Test recipe updates and invalid references.

### EP-04 — Order Creation and Atomic Reservation

**Feature:** Waiter order entry and ingredient reservation.

#### US-06 — Create an Order

**As a** waiter,  
**I want** to create an order containing menu items and portion quantities,  
**so that** the kitchen receives accurate order information.

- **Priority:** P0
- **Story Points:** 5
- **Proposed Owner:** Order / API Team
- **Dependencies:** US-01, US-05

**Acceptance Criteria**

**Given** an order creation request with an actor and menu items,\
**When** the request is submitted, the following expected outcomes apply to the relevant positive or negative scenario:

1. **Then:** Only authenticated users with the `WAITER` role can create orders with valid menu items and positive portion quantities; no separate order-creation permission is required. Manager, Chef and unauthenticated requests are rejected without creating orders, reservations or stock changes.
2. **Then:** Invalid or empty orders are rejected.
3. **Then:** A successfully created order receives a unique identifier.
4. **Then:** Its initial state is `Pending`.
5. **Then:** The system stores the order's required ingredient quantities.
6. **Then:** The order is created only if its complete ingredient reservation succeeds.

**Contract clarification:** Returned order items shall preserve the sequence supplied in the POST /orders request body.

**Implementation Tasks**

- Define order and order-item models.
- Implement order creation.
- Validate quantities and menu items.
- Connect order creation to atomic reservation.
- Test valid and invalid orders.

#### US-07 — Reserve Ingredients Atomically

**As a** waiter,  
**I want** the system to reserve all required ingredients when I create an order,  
**so that** accepted orders have sufficient inventory available.

- **Priority:** P0
- **Story Points:** 8
- **Proposed Owner:** Backend / Inventory and Order Teams
- **Dependencies:** US-03, US-05, US-06

**Acceptance Criteria**

**Given** an order request and current ingredient availability,\
**When** reservation is attempted or the request is retried, the following expected outcomes apply to the relevant positive or negative scenario:

1. **Then:** Ingredient requirements are calculated using recipes and ordered portions.
2. **Then:** The system checks available quantities for all required ingredients.
3. **Then:** If every ingredient is sufficient, all required quantities are reserved.
4. **Then:** Physical stock does not decrease at reservation time.
5. **Then:** If any ingredient is insufficient, the entire operation is rejected.
6. **Then:** Failed operations create no order and no partial reservations.
7. **Then:** Concurrent requests cannot reserve more than the available stock.
8. **Then:** Retrying a successful order creation request with the same `Idempotency-Key` and request body replays the original successful response without creating duplicate orders or reservations.
9. **Then:** Reusing the same `Idempotency-Key` with a different request body returns HTTP `422` with error code `IDEMPOTENCY_KEY_REUSED` without creating additional orders or reservations.

**Implementation Tasks**

- Calculate total ingredient requirements.
- Implement transactional stock validation.
- Implement atomic reservation.
- Handle concurrent order requests.
- Add duplicate-request protection.
- Write insufficient-stock and concurrency tests.

### EP-05 — Kitchen Workflow and Stock Consumption

**Feature:** Kitchen order processing.

#### US-08 — View Pending Orders

**As a** chef,  
**I want** to view incoming orders and their details,  
**so that** I can prepare the correct menu items.

- **Priority:** P0
- **Story Points:** 3
- **Proposed Owner:** Kitchen / API Team
- **Dependencies:** US-06, US-07

**Acceptance Criteria**

**Given** orders in the system and a staff actor,\
**When** the kitchen queue is retrieved or a kitchen action is attempted, the following expected outcomes apply to the relevant positive or negative scenario:

1. **Then:** Authorized kitchen staff can view pending orders.
2. **Then:** Each order displays its identifier, items, portions, and status.
3. **Then:** Cancelled orders are not presented as active preparation tasks.
4. **Then:** Unauthorized users cannot perform kitchen-only status updates.

**Implementation Tasks**

- Implement kitchen order retrieval.
- Define kitchen order response data.
- Test visibility and authorization.

#### US-09 — Start Preparation and Consume Stock

**As a** chef,  
**I want** to start preparing a pending order,  
**so that** the system accurately reflects ingredient consumption.

- **Priority:** P0
- **Story Points:** 8
- **Proposed Owner:** Backend / Kitchen and Inventory Teams
- **Dependencies:** US-03, US-07, US-08

**Acceptance Criteria**

**Given** an order and its reservations,\
**When** start preparation is requested, including retries or failures, the following expected outcomes apply to the relevant positive or negative scenario:

1. **Then:** Only an authorized chef can start preparation.
2. **Then:** The operation is valid only for an order in `Pending`.
3. **Then:** The order transitions to `Preparing`.
4. **Then:** The order's active ingredient reservations transition to `CONSUMED`, and the corresponding reserved quantities decrease.
5. **Then:** Corresponding physical quantities are deducted exactly once.
6. **Then:** Status transition and inventory changes are atomic.
7. **Then:** Repeated requests cannot deduct physical inventory again.
8. **Then:** Failed transactions do not leave partially updated order or inventory records.

**Implementation Tasks**

- Implement `Pending` to `Preparing` transition.
- Implement atomic reservation consumption.
- Prevent duplicate deductions.
- Add transaction rollback handling.
- Write transition and idempotency tests.

#### US-10 — Mark an Order as Ready

**As a** chef,  
**I want** to mark a prepared order as ready,  
**so that** the waiter can identify completed kitchen work.

- **Priority:** P0
- **Story Points:** 3
- **Proposed Owner:** Kitchen / API Team
- **Dependencies:** US-09

**Acceptance Criteria**

**Given** an order and a staff actor,\
**When** mark ready is requested or the resulting state is inspected, the following expected outcomes apply to the relevant positive or negative scenario:

1. **Then:** Only authorized kitchen staff can mark an order as `Ready`.
2. **Then:** The transition is allowed only from `Preparing`.
3. **Then:** The transition does not change physical or reserved stock.
4. **Then:** Invalid state transitions are rejected.
5. **Then:** The updated order status is visible to authorized staff.

**Implementation Tasks**

- Implement `Preparing` to `Ready` transition.
- Validate state and role permissions.
- Test inventory invariance.

### EP-06 — Order Cancellation and Auditability

**Feature:** Controlled order cancellation.

#### US-11 — Cancel an Order Before Preparation

**As a** waiter,  
**I want** to cancel an order before preparation begins,  
**so that** its reserved ingredients become available again.

- **Priority:** P0
- **Story Points:** 5
- **Proposed Owner:** Order / Inventory Team
- **Dependencies:** US-07

**Acceptance Criteria**

**Given** an order and its reservations,\
**When** early cancellation is requested or retried, the following expected outcomes apply to the relevant positive or negative scenario:

1. **Then:** A waiter or manager can cancel a `Pending` order.
2. **Then:** The order status changes to `Cancelled`.
3. **Then:** All reservations associated with the order are released atomically.
4. **Then:** Physical stock remains unchanged.
5. **Then:** Repeated cancellation requests do not release reservations more than once.
6. **Then:** A cancelled order cannot return to an active preparation state.

**Implementation Tasks**

- Implement pending-order cancellation.
- Release reservations transactionally.
- Prevent repeated reservation release.
- Test cancellation and invalid transitions.

#### US-12 — Authorized Cancellation After Preparation

**As a** restaurant manager,  
**I want** to cancel an order after preparation has started with a recorded reason,  
**so that** exceptional situations are handled with accountability.

- **Priority:** P0
- **Story Points:** 5
- **Proposed Owner:** Order / API Team
- **Dependencies:** US-01, US-09, US-10

**Acceptance Criteria**

**Given** an order after preparation and an actor with or without permission,\
**When** late cancellation is requested or retried, the following expected outcomes apply to the relevant positive or negative scenario:

1. **Then:** A restaurant manager may cancel an order in `Preparing` or `Ready`.
2. **Then:** A Waiter may perform this action only with the seed-provisioned `ORDER_LATE_CANCEL` permission.
3. **Then:** A cancellation reason is mandatory.
4. **Then:** The system records the actor, timestamp, order, previous status, and reason.
5. **Then:** The order changes to `Cancelled`.
6. **Then:** Consumed physical stock is not automatically restored.
7. **Then:** Repeated cancellation requests do not change inventory quantities.
8. **Then:** Unauthorized requests are rejected without modifying the order.

**Implementation Tasks**

- Implement privileged cancellation permissions.
- Validate cancellation reasons.
- Record cancellation audit events.
- Prevent stock restoration and duplicate effects.
- Test role-based cancellation.

#### US-13 — View Order and Inventory History

**As a** restaurant manager,  
**I want** to review significant order and inventory events,  
**so that** operational changes can be traced.

- **Priority:** P0
- **Story Points:** 5
- **Proposed Owner:** Backend / Audit Team
- **Dependencies:** US-04, US-09, US-11, US-12

**Acceptance Criteria**

**Given** order and inventory events and a staff actor,\
**When** events occur or history access is attempted, the following expected outcomes apply to the relevant positive or negative scenario:

1. **Then:** Significant order transitions are recorded.
2. **Then:** Reservation, consumption, cancellation, and inventory adjustment events are traceable.
3. **Then:** Audit records include actor, timestamp, event type, and relevant identifiers.
4. **Then:** Authorized managers can view audit history.
5. **Then:** Unauthorized users cannot modify audit records through ordinary application operations.

**Implementation Tasks**

- Define audit event model.
- Record order and inventory events.
- Implement authorized history retrieval.
- Test event completeness and access control.

### EP-07 — Low-Stock Alerts

**Feature:** Inventory threshold monitoring.

#### US-14 — Receive Low-Stock Alerts

**As a** restaurant manager,  
**I want** to identify ingredients with low available quantities,  
**so that** I can plan replenishment.

- **Priority:** P0
- **Story Points:** 3
- **Proposed Owner:** Backend / Inventory Team
- **Dependencies:** US-02, US-03

**Acceptance Criteria**

**Given** an ingredient with a threshold and current availability,\
**When** stock changes or alerts are retrieved, the following expected outcomes apply to the relevant positive or negative scenario:

1. **Then:** Each ingredient has a configurable low-stock threshold.
2. **Then:** An active ingredient is flagged when its available quantity is less than or equal to its threshold; deactivated ingredients do not raise alerts.
3. **Then:** Alerts reflect reservations, consumption, cancellation, and inventory adjustments.
4. **Then:** Authorized managers can view current low-stock items.
5. **Then:** The system does not automatically create purchase orders in the MVP.

**Implementation Tasks**

- Implement threshold comparison.
- Implement low-stock list retrieval.
- Test alerts after inventory changes.

### EP-08 — Purchase Orders and Goods Receipt

**Feature:** Future procurement workflow.

**Release Classification:** P1 — Post-MVP

#### US-15 — Create Purchase Orders

**As a** restaurant manager,  
**I want** to create purchase orders for ingredients,  
**so that** replenishment can be planned and documented.

- **Priority:** P1
- **Story Points:** 5
- **Proposed Owner:** Backend / Procurement Team
- **Dependencies:** US-02

**Acceptance Criteria**

1. Authorized managers can create purchase orders.
2. Each purchase order contains supplier information and ingredient quantities.
3. Quantities must be positive.
4. Each purchase order receives a unique identifier.
5. Creating a purchase order does not increase physical inventory.

**Implementation Tasks**

- Define purchase order model.
- Implement purchase order creation.
- Validate order contents.
- Test authorization and stock invariance.

#### US-16 — Receive Goods Without Duplicate Stock Updates

**As a** restaurant manager,  
**I want** to record received goods only once,  
**so that** repeated receipt requests cannot inflate inventory.

- **Priority:** P1
- **Story Points:** 8
- **Proposed Owner:** Backend / Procurement and Inventory Teams
- **Dependencies:** US-02, US-15

**Acceptance Criteria**

1. Goods receipt is linked to a valid purchase order.
2. Only authorized managers can confirm receipt.
3. Accepted quantities are validated.
4. A successful receipt increases physical inventory by the accepted quantities.
5. Repeating the same receipt operation cannot increase stock a second time.
6. The receipt status and inventory changes are committed atomically.
7. Failed receipt operations do not partially increase stock.
8. Receipt events are recorded for traceability.

**Implementation Tasks**

- Define goods receipt model.
- Implement receipt validation.
- Implement transactional stock updates.
- Add duplicate-receipt protection.
- Test repeated and failed receipt operations.

---

## 7. Backlog Summary

| Story | Description | Priority | Points | Main Dependencies |
|---|---|---|---:|---|
| US-01 | Role-Based Authorization | P0 | 5 | None |
| US-02 | Manage Ingredients | P0 | 5 | US-01 |
| US-03 | View Available Stock | P0 | 3 | US-02 |
| US-04 | Record Inventory Adjustments | P0 | 5 | US-01, US-02, US-03 |
| US-05 | Manage Recipes | P0 | 8 | US-02 |
| US-06 | Create an Order | P0 | 5 | US-01, US-05 |
| US-07 | Reserve Ingredients Atomically | P0 | 8 | US-03, US-05, US-06 |
| US-08 | View Pending Orders | P0 | 3 | US-06, US-07 |
| US-09 | Start Preparation and Consume Stock | P0 | 8 | US-03, US-07, US-08 |
| US-10 | Mark an Order as Ready | P0 | 3 | US-09 |
| US-11 | Cancel an Order Before Preparation | P0 | 5 | US-07 |
| US-12 | Authorized Cancellation After Preparation | P0 | 5 | US-01, US-09, US-10 |
| US-13 | View Order and Inventory History | P0 | 5 | US-04, US-09, US-11, US-12 |
| US-14 | Receive Low-Stock Alerts | P0 | 3 | US-02, US-03 |
| US-15 | Create Purchase Orders | P1 | 5 | US-02 |
| US-16 | Receive Goods Without Duplicate Stock Updates | P1 | 8 | US-02, US-15 |

**Estimated P0 Total:** 71 Story Points
**Estimated P1 Total:** 13 Story Points  
**Estimated Overall Total:** 84 Story Points

These estimates represent the planned backlog, not a confirmed Sprint 3 capacity commitment. Following team coordination in Issue #125, US-05 has been revised from 5 to 8 Story Points to reflect recipe versioning, order snapshots, frontend recipe workflows, integration, and testing effort. All other story point estimates and existing priorities are preserved.

## 8. Suggested Implementation Order

The recommended order of implementation is:

1. Confirm scope, backend skeleton, database schema, authentication and CI foundations before dependent features; coordinate seed data.
2. Implement inventory availability and recipe management.
3. Implement order creation and atomic reservations.
4. Implement kitchen order retrieval.
5. Implement preparation transitions and exactly-once stock consumption.
6. Implement cancellation rules and auditability.
7. Implement low-stock alerts.
8. Implement P1 procurement features in a later iteration.

Dependencies may be refined during sprint planning.

## 9. Sprint Baseline and Sprint 2 Refinement Deliverables

Sprint 1 established the project foundation rather than implementing the entire product backlog. Its approved scope and business rules remain the baseline for Sprint 2.

Sprint 1 baseline documentation activities included:

- Preparing and reviewing the Project Proposal.
- Preparing the System Vision & Boundary specification.
- Creating the Initial Product Backlog.
- Reviewing User Stories and Acceptance Criteria with QA.
- Verifying API-related requirements against OpenAPI 0.4.0.
- Checking consistency with the approved RACI Matrix and Sprint Task Board.
- Reviewing priorities, dependencies, and estimates with the team.

Sprint 2 backlog refinement deliverables for Issue #46 are:

1. Review each existing story against `docs/project-proposal.md`, `docs/system-vision.md`, `docs/srs.md`, and `api/openapi.yaml`.
2. Confirm each story has a clear actor, goal, business value, unique ID, priority, estimate, dependencies, and testable acceptance criteria.
3. Check all state transitions and inventory effects against BR-01 through BR-10.
4. Record unresolved scope, permission, API, or terminology differences for review; do not assume they are approved.
5. Submit changes in a feature branch, link the pull request to Issue #46, obtain peer review, and merge into `develop` only after approval.

**Completion evidence:** A reviewed and merged update to `docs/product-backlog.md` on `develop`. Sprint 2 baseline: PR #55. Sprint 3 completion requires separate review and merge.

## 10. Sprint 3 Review and Validation Checklist

- [ ] Product scope and S3-01 decision cross-checked with Tuğçe and the SRS/API owners.
- [ ] Acceptance Criteria reviewed with Beyzanur (QA).
- [ ] API-related requirements reviewed with Ayşe.
- [ ] Story Points and priorities reviewed by the development team.
- [ ] Backlog verified against the latest Project Proposal.
- [ ] Backlog verified against the latest System Vision & Boundary.
- [ ] RACI and task ownership confirmed.
- [ ] Every P0 story checked for unique ID, actor, goal, value, priority, dependencies, and testable acceptance criteria.
- [ ] Requirements traceability and API operation mappings confirmed with SRS and API owners.
- [ ] Any unresolved questions recorded and assigned for review.
- [ ] Product Backlog Pull Request reviewed, approved, and merged into `develop`.

## 11. Definition of Ready

A User Story is ready for implementation when:

1. The business objective is understandable.
2. The responsible actor is identified.
3. Acceptance Criteria are specific and testable.
4. Dependencies are documented.
5. Priority and Story Points have been reviewed.
6. Required API or data model considerations are understood.
7. No unresolved contradiction exists with the approved product scope.

## 12. Sprint 3 Traceability and Review Matrix

The following is a topic-level mapping using this backlog’s existing business-rule labels. Section 12.2 maps story IDs to SRS requirements and OpenAPI 0.4.0 operations. The following crosswalk preserves historical identifiers and distinguishes backlog labels from SRS/FR-NFR labels. Use the document-qualified IDs when linking tests and issues; review the mapping under S3-14 (#142) and S3-24 (#198) before treating it as approved.

| Backlog rule | Corresponding SRS / FR-NFR rule or requirement |
|---|---|
| BR-01 through BR-07 | BR-01 through BR-07 respectively |
| BR-08 | BR-08 (authorization and reason), BR-09 (no stock restoration) |
| BR-09 | BR-03 and BR-11; FR-07, NFR-04, NFR-05 (inventory consistency and duplicate protection) |
| BR-10 | BR-10 and BR-12 (authorization and traceability) |
| US-02 / US-04 opening-stock criteria (no separate historical backlog BR ID) | BR-13; FR-02 and FR-04 |

| Story IDs | Business Rules / Scope | SRS / API Verification Topic | Review Focus |
|---|---|---|---|
| US-01 | BR-08, BR-10 | Roles and authorization | Waiter, Chef, Manager permissions; privileged cancellation |
| US-02, US-03, US-04 | BR-03, BR-09, BR-10 | Ingredients, inventory quantities, adjustments | Available = physical − reserved; audit and quantity invariants |
| US-05 | Recipe and order snapshots | Recipes and recipe versioning | Existing orders retain original ingredient requirements |
| US-06, US-07 | BR-02, BR-04, BR-09 | Order creation and atomic reservation | All-or-nothing validation, concurrency, duplicate requests |
| US-08, US-09, US-10 | BR-01, BR-05, BR-06 | Kitchen queue and order status changes | Pending → Preparing → Ready; exactly-once consumption |
| US-11, US-12 | BR-07, BR-08, BR-10 | Cancellation and authorization | Pending releases reservations; post-start cancellation never restores consumed stock |
| US-13 | BR-10 | Audit trail and history | Actor, timestamp, event and related entity IDs |
| US-14 | MVP low-stock monitoring | Low-stock threshold and alert retrieval | Available-stock threshold, no automatic purchase order |
| US-15, US-16 | P1, post-MVP | Future procurement and goods receipt | Not a Sprint 3 or MVP delivery commitment |

### 12.1 Open Questions for Team Review

- **API alignment — scope decision (#124):** Option A and authenticated `WAITER`-only order creation are confirmed by the Product Owner. Verify login/current-user operations, exclusion of staff administration and rejection of Manager, Chef and unauthenticated order creation under S3-14 (#142).
- Confirm exact SRS requirement IDs and API paths/operation IDs for each applicable story; do not invent missing identifiers.
- Verify implementation and test evidence for the idempotency rules defined in OpenAPI 0.4.0: `Idempotency-Key` is required for order creation and optional for order status updates. Successful responses are replayed for the same key and request body; key reuse with a different body returns `422 IDEMPOTENCY_KEY_REUSED`. Verify duplicate-order prevention and exactly-once stock consumption under US-07 and US-09.
- Confirm implementation and audit handling of the seed-provisioned `ORDER_LATE_CANCEL` permission with the API owner.
- Confirm how recipe snapshots/versioning and low-stock thresholds are represented in the data model.
- Record the agreed US-05 estimation revision and confirm remaining proposed owners, priorities, and dependencies with the development team.
- Keep P1 procurement explicitly outside the MVP unless a formally approved scope change is recorded.


### 12.2 Sprint 3 implementation and test traceability (working mapping)

Task IDs follow the approved Sprint 3 team plan v2.4.

Known GitHub issue references have been updated using the current repository records and the implementation ownership decisions documented in Issue #125.

Inventory read operations are assigned to S3-37B (#119), as clarified by the Technical Lead. Order read operations are assigned to S3-16 (#145), including the filters required by the Waiter and Chef interfaces.

API operation identifiers are reconciled against API contract version 0.4.0 and the Sprint 3 SRS candidate (PR #130, revision cd525e1). The earlier API 0.3.0 baseline was merged through PR #158. Implementation evidence below records available delivery progress without implying final integrated acceptance.

QA task S3-24 (#198) provides the criterion-level test traceability workstream. The following mappings record implementation evidence from the Sprint 3 SRS candidate, supplemented by confirmed merge evidence. Final integrated acceptance and team approval remain pending.

| Story | SRS | Planned tasks / known issues | API operations (examples) | PR / test evidence |
|---|---|---|---|---|
| US-01 | FR-01 | S3-40 (#144), S3-31 (#133), S3-11 (#150) | login, getCurrentUser | Authentication API (#144) and demo seed (#150) closed; integrated acceptance pending. |
| US-02 | FR-02 | S3-37A (#140), S3-34 (#135), S3-05 (#154) | createIngredient, listIngredients, getIngredient, updateIngredient, deactivateIngredient | Catalog API (#140) closed; ingredient UI and validation PRs #224, #236 and #184 merged; final acceptance pending. |
| US-03 | FR-03 | S3-37B (#119), S3-34 (#135) | listInventory, getInventoryItem | Inventory API (#119) closed; inventory read implementation #188 merged; final acceptance pending. |
| US-04 | FR-04 | S3-37B (#119), S3-34 (#135), S3-05 (#154) | createStockAdjustment | Stock adjustment API (#119) closed; adjustment UI #229 merged; validation PR #242 merged into develop (3343d3a); merge revision integration verified; final integrated acceptance pending. |
| US-05 | FR-05 | S3-37B (#119), S3-37A (#140), S3-34 (#135), S3-05 (#154) | listRecipes, replaceRecipe, listRecipeVersions, getRecipe, listMenuItems, createMenuItem, getMenuItem, updateMenuItem, deleteMenuItem | Recipe and catalog APIs (#119, #140) closed; recipe UI #226, validation #231 and menu item UI #238 merged; final integrated acceptance pending. |
| US-06 | FR-06 | S3-16 (#145), S3-32 (#156), S3-40 (#144) | createOrder | Order creation and authentication APIs (#145, #144) closed; waiter order submission implemented; final acceptance pending. |
| US-07 | FR-07 | S3-16 (#145), S3-32 (#156) | createOrder, listReservations | Order reservation API (#145) closed; demo lifecycle evidence (#150) completed; reservation unit-test evidence #230 merged; final integrated acceptance pending. |
| US-08 | FR-08 | S3-16 (#145), S3-33 (#181) | listOrders, getOrder | Order read API (#145) closed; kitchen board implementation available; final acceptance pending. |
| US-09 | FR-09 | S3-17 (#146), S3-33 (#181) | updateOrderStatus | Status and stock deduction API (#146) closed; demo lifecycle evidence (#150) completed; final acceptance pending. |
| US-10 | FR-10 | S3-17 (#146), S3-33 (#181) | updateOrderStatus | Order status API (#146) closed; demo lifecycle evidence (#150) completed; final acceptance pending. |
| US-11 | FR-11 | S3-18 (#147), S3-32 (#156) | updateOrderStatus | Cancellation API (#147) closed; waiter cancellation UI PR #237 merged into develop (f21a210); final integrated acceptance pending. |
| US-12 | FR-12 | S3-18 (#147), S3-32 (#156), S3-34 (#135), S3-40 (#144) | updateOrderStatus | Cancellation and authentication APIs (#147, #144) closed; waiter cancellation and late-cancellation UI PR #237 merged into develop (f21a210); manager cancellation UI PR #244 merged into develop (dbab6ae); final integrated acceptance pending. |
| US-13 | FR-13 | S3-38 (#120), S3-34 (#135) | listAuditLogs, listStockMovements | History and audit API (#120) closed; PR #206 merged; final integrated acceptance pending. |
| US-14 | FR-14 | S3-38 (#120), S3-34 (#135) | listLowStockAlerts | Low-stock API (#120) closed; final integrated acceptance pending. |

**Cross-cutting implementation and verification coordination:**

| Sprint 3 task | GitHub issue | Traceability purpose |
|---|---|---|
| S3-01 — MVP Scope Definition | #124 | Agreed MVP scope and exclusions |
| S3-02 — Refined Product Backlog | #125 | User stories, acceptance criteria, priorities and estimates |
| S3-03 — Functional and Non-Functional Requirements | #129 | Functional and quality requirements |
| S3-04 — Figma–User Story Consistency Review | #153 | UI consistency and role-specific user flows |
| S3-05 — Manager Form Validation | #154 | Client-side validation and associated unit tests |
| S3-06 — MVP Acceptance Review | #155 | Product Owner acceptance of the integrated MVP |
| S3-11 — MVP Seed Data and Demo Scenario | #150 | Repeatable demonstration data and acceptance scenarios |
| S3-14 — Architecture–SRS–OpenAPI Consistency Review | #142 | Architecture, requirements and API contract alignment |
| S3-20 — Software Test Plan | #194 | MVP test scope and verification planning |
| S3-21 — Unit Test Automation | #195 | Recipe calculations and reservation unit tests |
| S3-22 — Stock Reservation, Cancellation & Idempotency Test Cases | #196 | PostgreSQL integration and stock consistency tests |
| S3-23 — Quality Metrics & NFR Verification Criteria | #197 | Coverage and performance verification criteria |
| S3-24 — Requirements–Test Traceability Matrix | #198 | Criterion-level automated and manual test traceability |
| S3-25 — MVP Smoke Test | #199 | Integrated MVP lifecycle verification |
| S3-26 — GitHub Actions CI Pipeline | #114 | Automated continuous integration |
| S3-27 — Unit Test Coverage Gate | #115 | Minimum required unit-test code coverage |

**Outstanding traceability and coordination items:**

- Track Chef Screen implementation and verification under S3-33 (#181).
- Coordinate QA deliverables and verification evidence under S3-20 (#194), S3-21 (#195), S3-22 (#196), S3-23 (#197), S3-24 (#198), and S3-25 (#199).
- Confirm that the inventory read operations assigned to S3-37B are reflected in Issue #119 and the corresponding implementation pull requests.
- Maintain the order read endpoint mapping to S3-16 (#145), including the repeated status and createdBy filters defined in API contract version 0.4.0.
- Complete the remaining SRS, FR/NFR and OpenAPI consistency checks.
- Add implementation pull request links, test-case identifiers and verification results only when the corresponding evidence becomes available.
- Obtain the assigned QA reviewer approval before treating the backlog traceability mapping as final.

US-15 and US-16 remain post-MVP.

Authentication and menu item acceptance coverage are included in US-01 and US-05 respectively, subject to final SRS/API owner review.

Staff administration remains outside the Sprint 3 MVP according to the scope decision recorded in Issue #124. Corresponding API alignment is tracked under S3-14 (#142).

Existing epic identifiers, user story identifiers, priorities and established business rules remain unchanged. Story point estimates are preserved except for the agreed US-05 revision from 5 to 8 points documented in Issue #125.

No implementation completion, successful test execution, or final reviewer approval is claimed.


## 13. Final Scope Confirmation

The agreed MVP order workflow is:

- `Pending`: Ingredients are reserved; physical stock is unchanged.
- `Preparing`: Reserved ingredients are consumed; physical stock is deducted once.
- `Ready`: Preparation is complete; no further stock deduction.
- `Cancelled`: Cancellation follows the applicable authorization and inventory rules.

`Delivered` is explicitly excluded from the MVP.

Purchase orders and goods receipt are included in the initial backlog for future development but are not MVP commitments. Staff administration and table reservations are excluded. Sprint 3 delivery requires a working MVP, automated GitHub Actions CI and at least 50% unit-test code coverage; coverage scope and metric remain subject to S3-23 (#197) and enforcement under S3-27. No successful verification is claimed.

**Document Owner:** Burcu Ücük  
**Deliverable:** `docs/product-backlog.md`  
**Review Status:** Pending QA, API, scope, and team approval.  
**Change Tracking:** [Issue #125](https://github.com/seng321-7th-team/PantryChef/issues/125); Sprint 3 review and merge pending.

---


## 14. Sprint 4 - Approved Final Product Backlog

**Status:** APPROVED - Final requirements baseline authorized and independently approved on 21 December 2026.
**Related issue:** #267
**Approved scope:** #265 / PR #304 merged at c9472a1
**Approved API contract:** 0.5.0 - PR #305 merged at 38d582c

The existing Sprint 3 backlog and historical acceptance evidence
remain unchanged.

P0 represents MUST requirements in the approved Final scope.
The Final story point estimates were confirmed by all six team
members on 20 December 2026: US-17 = 8 SP, US-18 = 5 SP,
and US-19 = 5 SP.

The confirmed estimates do not change the existing Sprint 4 task
allocation or individual workload points.

Evidence: [Team reconciliation in #267](https://github.com/seng321-7th-team/PantryChef/issues/267#issuecomment-7891145691).

### 14.1 Existing User Story Baseline

| Story | Requirement | Priority | Story points |
| --- | --- | --- | --- |
| US-01 | FR-01 | P0 | 5 |
| US-02 | FR-02 | P0 | 5 |
| US-03 | FR-03 | P0 | 3 |
| US-04 | FR-04 | P0 | 5 |
| US-05 | FR-05 | P0 | 8 |
| US-06 | FR-06 | P0 | 5 |
| US-07 | FR-07 | P0 | 8 |
| US-08 | FR-08 | P0 | 3 |
| US-09 | FR-09 | P0 | 8 |
| US-10 | FR-10 | P0 | 3 |
| US-11 | FR-11 | P0 | 5 |
| US-12 | FR-12 | P0 | 5 |
| US-13 | FR-13 | P0 | 5 |
| US-14 | FR-14 | P0 | 3 |

Existing acceptance criteria remain applicable.
US-15 and US-16 retain their historical identifiers and remain
outside the approved Final scope.

### 14.2 Final Refinement of Existing Stories

| Story | Additional acceptance criterion | Related tasks |
| --- | --- | --- |
| US-01 | Given a protected operation, when authentication or authorization fails, then the operation is rejected without unauthorized data changes. | S4-15, S4-16, S4-18 |
| US-02, US-04 | Given invalid Manager form input, when submitted, then accessible feedback is displayed and no invalid stock or ingredient change occurs. | S4-03 |
| US-03 | Given multiple inventory pages, when retrieved without intervening data changes, then the reviewed deterministic ordering is applied consistently. | S4-15, S4-31 |
| US-05 | Given recipe content matching the current version, when an identical replacement is accepted, then the current version is returned without a new version or audit entry. Concurrent identical requests create at most one new version; intervening updates are evaluated against the then-current version. | S4-15, S4-31 |
| US-06, US-07 | Given a repeated submission of the same logical order, when safely retried, then at most one order and one reservation effect are recorded. | S4-17, S4-36 |
| US-13 | Given stock movement history, when an authorized Manager retrieves it, then ingredient names and movement units are available according to the reviewed contract. | S4-31, S4-37 |
| US-14 | Given low-stock ingredients on multiple inventory pages, when the Manager views the low-stock summary, then all applicable active low-stock ingredients are included. | S4-37 |

### 14.3 EP-09 - Staff Administration

#### US-17 - Manage Staff Status and Permissions

**As a** Restaurant Manager,

**I want** to view staff accounts and manage their active status
and eligible permissions,

**so that** access can be controlled without changing staff roles
or creating new accounts.

- **Requirement:** FR-15
- **Priority:** P0 / MUST
- **Story points (team-confirmed):** 8
- **Decision:** S4-D02
- **Dependencies:** US-01, US-12
- **Related issues:** #269, #280, #283, #258

**Acceptance Criteria**

1. **Given** an authenticated Manager, **when** staff accounts
   are requested, **then** the staff list and account details
   are displayed with applicable filtering and pagination.

2. **Given** a Waiter or Chef, **when** Staff administration
   operations are attempted, **then** access is rejected
   without data changes.

3. **Given** an eligible staff account, **when** a Manager
   changes its active status, **then** the new status is
   recorded and auditable.

4. **Given** a Manager's own account or the last active Manager,
   **when** deactivation is attempted, **then** the operation
   is rejected without changing account status, including concurrent attempts to deactivate the last active Manager.

5. **Given** a Waiter account, **when** an authorized Manager
   grants or removes ORDER_LATE_CANCEL, **then** the permission
   change is recorded and auditable.

6. **Given** an account with another role, **when**
   ORDER_LATE_CANCEL is requested, **then** validation rejects
   the operation.

7. **Given** a successful status or permission change,
   **when** the audit history is inspected, **then** the actor
   and old and new values are available.

8. **Given** an invalid Staff update, **when** it is submitted,
   **then** appropriate error feedback is displayed without
   an unintended data change.

9. **Given** the reduced Final scope, **when** Staff functionality
   is reviewed, **then** account creation, role changes, password
   management and physical deletion are not included.

10. **Given** a status or permission change, **when** a later
    protected request is made, **then** enforcement follows
    the approved API 0.5.0 contract, with changes effective on the next request.

### 14.4 EP-10 - Waiter Operational Improvements

#### US-18 - Track Orders in a Dedicated Waiter Interface

**As a** Waiter,

**I want** a dedicated interface for tracking orders,

**so that** I can monitor preparation and perform authorized
cancellation.

- **Requirement:** FR-16
- **Priority:** P0 / MUST
- **Story points (team-confirmed):** 5
- **Decision:** S4-D05
- **Dependencies:** US-01, US-06, US-11, US-12
- **Related issues:** #256, #259

**Acceptance Criteria**

1. **Given** an authenticated Waiter, **when** the Orders
   interface is opened, **then** their own accessible order identifiers,
   items and current statuses are displayed.

2. **Given** an eligible Pending order, **when** cancellation
   succeeds, **then** the order is shown as Cancelled and its
   reservations are released exactly once.

3. **Given** a Waiter without ORDER_LATE_CANCEL, **when**
   late cancellation is attempted, **then** it is rejected
   without modifying the order or stock.

4. **Given** an authorized late cancellation, **when** it
   succeeds with a valid reason, **then** the order status
   changes without automatically restoring consumed stock.

5. **Given** loading, empty or failed API results, **when**
   the interface is displayed, **then** the correct operational
   state and appropriate feedback are shown.

#### US-19 - Recover Safely from Uncertain Order Submission

**As a** Waiter,

**I want** safe retry and recovery behavior after a failed
or uncertain response,

**so that** an order can be recovered without creating
duplicate orders or reservations.

- **Requirement:** FR-17
- **Priority:** P0 / MUST
- **Story points (team-confirmed):** 5
- **Decision:** S4-D05
- **Dependencies:** US-06, US-07
- **Related issues:** #286, #256, #259

**Acceptance Criteria**

1. **Given** an uncertain response to an order submission,
   **when** the same logical order is retried, **then** the
   original idempotency key is reused.

2. **Given** a successfully persisted order with a lost response,
   **when** its request is safely retried, **then** no duplicate
   order or reservation is created.

3. **Given** a new logical order, **when** it is submitted,
   **then** a new idempotency key is used.

4. **Given** a confirmed rejection, **when** the response is
   received, **then** the rejection is distinguished from
   an uncertain outcome.

5. **Given** an uncertain outcome, **when** recovery feedback
   is displayed, **then** success is not claimed before the
   order outcome is confirmed.

6. **Given** repeated or concurrent order attempts,
   **when** verification is performed, **then** existing
   inventory invariants and atomic reservation rules are
   preserved.

### 14.5 Backlog Change Control

- Preserve all existing story identifiers and historical estimates.
- New story estimates were reconciled by all six team members on 20 December 2026.
- Scope changes require a documented Product Owner decision.
- Critical correctness and security defects cannot be deferred
  solely as optional refactoring.
- Procurement and goods receipt remain excluded.
- Planned functionality must not be marked implemented or accepted
  without supporting evidence.
- The Final QA plan and acceptance matrix are approved and
  integrated through PR #318.
- Product Owner freeze authorization was recorded on 21 December 2026.
- QA documentation reconciliation was merged through PR #325.
- Final backlog freeze approved through PR #310 on 21 December 2026.
- Subsequent changes require documented Product Owner authorization.

### 14.6 Reservation Read Operation Scope Clarification

The Technical Lead and QA confirmed on 21 December 2026
that standalone reservation read endpoints are planned,
unimplemented and outside the Final delivery scope.

This clarification does not remove US-07, atomic reservation,
stock consistency, cancellation, order retry or audit requirements.

See the Final requirements freeze record and traceability
matrix for the confirmed QA coverage disposition.

### Final Candidate Supporting Documents

- [Final requirements freeze candidate](sprint4-requirements-freeze.md)
- [Final requirements traceability matrix](testing/sprint4-requirements-traceability.md)
