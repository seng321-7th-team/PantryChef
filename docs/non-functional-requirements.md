# PantryChef — Functional and Non-Functional Requirements

**Project:** PantryChef — Restaurant Order and Inventory Management System\
**Course:** BM 321 / SENG 321 — Software Engineering\
**Team:** Team 7\
**Baseline:** Sprint 2 — Requirements and Architecture\
**Current Sprint:** Sprint 3 — MVP & CI/CD\
**Responsible:** Burcu Ücük — Product Owner and Requirements Engineer\
**QA Reviewer:** Beyzanur Alpay\
**Technical Reviewers:** Ayşe and Emre\
**Related Issues:** [S3-01 — #124](https://github.com/seng321-7th-team/PantryChef/issues/124), [S3-03 — #129](https://github.com/seng321-7th-team/PantryChef/issues/129)\
**Previous Issue:** #49 — S2-03\
**Version:** 3.1 — Sprint 3 Scope and Requirements Refinement\
**Date:** 1 December 2026\
**Document Status:** Final review candidate — Formal reviewer confirmation and merge pending

---

## 1. Purpose

This document defines the functional and non-functional requirements of PantryChef for the Sprint 3 Minimum Viable Product (MVP), reflecting the Product Owner scope decision in #124. This document specifies requirements, not implemented or verified results.

It refines the high-level requirements established in Sprint 1 and provides a testable foundation for the Software Requirements Specification (SRS), architecture design, implementation, and quality assurance.

The requirements are aligned with the Project Proposal, System Vision and Boundary, and Product Backlog.

## 2. System Scope

PantryChef is a web-based restaurant order and ingredient inventory management system.

The system supports three primary actors:

- **Waiter:** Creates orders, monitors order status, and performs permitted cancellations.
- **Chef / Kitchen Staff:** Views incoming orders and updates preparation status.
- **Restaurant Manager:** Manages ingredients, recipes, inventory adjustments, low-stock alerts, and authorized cancellations.

Customers and suppliers are external stakeholders, not authenticated MVP actors.

The MVP excludes online payments, delivery management, supplier integration, purchasing, goods receipt, table reservations, advanced analytics, and multi-branch management. Other exclusions are documented in `docs/srs.md`.

Staff authentication through `POST /auth/login` and `GET /auth/me`, server-side role-based authorization, and seed-based staff accounts and `ORDER_LATE_CANCEL` permission provisioning (S3-11) remain in scope. Staff account listing, creation, editing, deactivation, management APIs/screens, and dynamic permission administration are outside the Sprint 3 MVP under S3-01 (#124). These features may be reconsidered during the Final stage, subject to team agreement. API alignment is assigned to S3-14 (#142).

The supported order states are `Pending`, `Preparing`, `Ready`, and `Cancelled`. A separate `Delivered` state is excluded.

## 3. Functional Requirements

Functional requirements describe the operations that the system must perform.

### 3.1 Access Control

**FR-01 — Role-Based Authorization**

The system shall authenticate staff users and enforce server-side role-based authorization for protected operations. Supported roles are `WAITER`, `CHEF`, and `MANAGER`. Staff accounts and the `ORDER_LATE_CANCEL` permission shall be provisioned through seed data (S3-11); dynamic account and permission administration is excluded.

**Acceptance Criteria:**
- Staff users can authenticate through `POST /auth/login` and retrieve their identity and authorization information through `GET /auth/me`.
- Authorized users can perform operations permitted for their roles.
- Unauthenticated and unauthorized operations are rejected without modifying application data.
- Only authenticated users with the `WAITER` role may create orders; no separate order-creation permission is required.
- The `ORDER_LATE_CANCEL` permission is explicitly checked for exceptional cancellation by a Waiter.
- Authorization is enforced server-side, not solely through frontend restrictions.

**Related Story:** US-01

### 3.2 Ingredient and Recipe Management

**FR-02 — Ingredient Management**

The system shall allow authorized Restaurant Managers to create, view, update, and deactivate ingredient records.

Each ingredient shall have a name, measurement unit, physical quantity, and low-stock threshold. Newly created ingredients shall start with zero physical and reserved stock. Ingredient creation shall not accept an opening stock quantity; initial stock shall be entered through a separate, authorized inventory adjustment with type `INITIAL_STOCK`.

**Acceptance Criteria:**
- A newly created ingredient has physical stock `0` and reserved stock `0`.
- Supplying a nonzero opening quantity during ingredient creation is rejected rather than silently applied.
- Only an authorized Restaurant Manager can record an `INITIAL_STOCK` adjustment; the adjustment records the actor, timestamp, quantity, and reason/type.
- A successful `INITIAL_STOCK` adjustment changes physical stock exactly once and preserves inventory invariants.

**Related Story:** US-02

**FR-03 — Available Inventory**

The system shall maintain or reliably derive physical, reserved, and available ingredient quantities.

`Available Stock = Physical Stock - Reserved Stock`

Available stock shall not become negative through valid order operations.

**Related Story:** US-03

**FR-04 — Inventory Adjustments**

The system shall allow authorized managers to adjust physical inventory with a recorded reason, actor, and timestamp.

Adjustments that would reduce physical stock below reserved stock shall be rejected. An `INITIAL_STOCK` adjustment is a separate authorized operation from ingredient creation and shall be auditable.

**Opening-stock contract details:** An `INITIAL_STOCK` adjustment requires a positive `quantityDelta` and is accepted at most once per ingredient. A non-positive initial-stock quantity returns `422 VALIDATION_FAILED`. A second `INITIAL_STOCK` adjustment returns `409 DUPLICATE_RESOURCE` without changing stock or creating additional movement or audit records. Subsequent stock changes shall use the appropriate adjustment reason.

**Related Story:** US-04

**FR-05 — Recipe Management**

The system shall allow authorized managers to maintain recipes containing ingredient references and positive quantities per portion.

Existing orders shall preserve their original ingredient requirements after recipe changes.

The Sprint 3 task plan (S3-37A/B) also requires authorized managers to create, list, edit and archive menu items, and to maintain versioned recipes. The menu catalogue shall report available portions derived from the current recipe and available stock. A recipe containing an inactive ingredient shall yield zero available portions. Existing orders shall retain their original ingredient requirements after recipe or catalogue changes. Menu item prices shall follow API contract 0.4.0: a non-negative TRY amount not exceeding 9999999999.99, with a monetary precision of two decimal places for create and update requests. The API consistency review is tracked under S3-14 (#142), and US-05 backlog reconciliation remains tracked under #125. No new requirement identifier or estimate is assigned here.

**Related Story:** US-05

### 3.3 Order Creation and Reservation

**FR-06 — Order Creation**

The system shall allow only authenticated users with the `WAITER` role to create orders containing valid menu items and positive portion quantities. No separate order-creation permission is required. Restaurant Managers, Chefs/Kitchen Staff, and unauthenticated users shall not be permitted to create orders. Rejected authorization requests shall not create orders, reservations, or stock changes.

Successfully created orders shall receive unique identifiers and enter the `Pending` state.

**API Contract Alignment (0.4.0):**

- Order creation shall reject nonexistent, archived or inactive menu items, and menu items whose current recipe uses an inactive ingredient, with `422 MENU_ITEM_UNAVAILABLE`.
- Rejected order creation shall not create partial orders or reservations.
- Returned order items shall preserve the sequence supplied in the `POST /orders` request body.


**Related Story:** US-06

**FR-07 — Atomic Ingredient Reservation**

The system shall calculate all required ingredient quantities and verify availability before accepting an order.

If all ingredients are sufficient, the system shall reserve the complete required quantities atomically.

If any ingredient is insufficient, the system shall reject the entire operation without creating an order or partial reservation.

Physical stock shall remain unchanged during reservation.

Concurrent requests shall not over-reserve available inventory, and repeated logical submissions shall not create duplicate orders or reservations.

**Related Story:** US-07

### 3.4 Kitchen Operations

**FR-08 — Kitchen Order Visibility**

The system shall allow authorized kitchen staff to view incoming `Pending` orders, including order identifiers, menu items, quantities, and statuses.

Cancelled orders shall not appear as active preparation tasks.

**Related Story:** US-08

**FR-09 — Preparation and Stock Consumption**

When an authorized Chef starts preparation, the system shall transition the order from `Pending` to `Preparing`.

Active ingredient reservations shall transition to `CONSUMED`, reserved quantities shall decrease, and physical stock shall be deducted exactly once within the same atomic transaction.

Repeated preparation requests shall not cause additional stock deductions. If the transaction fails, no partial order or inventory changes shall remain.

**Related Story:** US-09

**FR-10 — Order Completion**

The system shall allow authorized kitchen staff to change an order from `Preparing` to `Ready`.

This transition shall not change physical or reserved inventory quantities.

**Related Story:** US-10

### 3.5 Cancellation and Auditability

**FR-11 — Pending Order Cancellation**

The system shall allow a Waiter or Restaurant Manager to cancel a `Pending` order.

Cancellation shall atomically transition active ingredient reservations to `RELEASED` and decrease reserved quantities without changing physical stock.

Repeated cancellation requests shall not release the same reservation more than once.

**Related Story:** US-11

**FR-12 — Exceptional Cancellation**

The system shall allow a Restaurant Manager or a Waiter with the `ORDER_LATE_CANCEL` permission to cancel an order in `Preparing` or `Ready`.

The operation shall require a cancellation reason and record the responsible user, timestamp, previous state, and order identifier.

Previously consumed physical stock shall not be automatically restored.

**Related Story:** US-12

**FR-13 — Operation History**

The system shall maintain traceable records of significant order transitions, reservations, stock consumption, cancellations, and inventory adjustments.

Authorized managers shall be able to review these records.

**Related Story:** US-13

### 3.6 Low-Stock Monitoring

**FR-14 — Low-Stock Alerts**

The system shall identify an ingredient as low-stock when:

`Available Stock <= Low-Stock Threshold`

Deactivated ingredients shall not raise low-stock alerts, consistent with SRS FR-14 and S3-38.

Alerts shall reflect relevant reservations, consumption, cancellations, and inventory adjustments.

Authorized Restaurant Managers shall be able to view current low-stock items.

The MVP shall not automatically create purchase orders.

**Related Story:** US-14

## 4. Non-Functional Requirements

Non-functional requirements describe quality attributes and constraints.

The measurable targets below are **proposed Sprint 3 acceptance targets carried forward from Sprint 2**, not verified implementation results or approved performance commitments. They remain subject to review by the Technical Lead, DevOps Engineer, and QA Engineer. Final targets and measurement conditions shall be documented after team agreement.

### 4.1 Performance

**NFR-01 — Response Time**

Under a proposed test workload of 20 concurrent users, 95% of ordinary order-list and inventory-read requests should complete within 2 seconds in the proposed test environment (a local Docker Compose setup with seeded test data, subject to confirmation against `docs/architecture/infrastructure-requirements.md`).

**Verification:**  Automated API load testing using k6 in the agreed local Docker Compose environment. Use 20 concurrent virtual users with a 1-second think time, a 1-minute warm-up (excluded from results), and a 5-minute measurement window. The workload mix is 40% GET /orders, 40% GET /inventory, and 20% POST /orders with fresh Idempotency-Key values. Record at least 200 successful requests per read endpoint. A run with fewer than 200 successful requests for either read endpoint is inconclusive, even if the observed p95 is within the target. Calculate p95 response time separately for each read endpoint, with an acceptance threshold of p95 ≤ 2 seconds. Unexpected errors and timeouts (10 seconds) must not exceed 1% of all attempts. Record the environment, workload, sample counts, latency results, and error rates. Formal verification remains pending until the tests are executed. See the [detailed performance verification protocol](testing/quality-metrics.md) (S3-23, #197; PR #201).

**NFR-02 — Transaction Performance**

Under the same proposed workload and test environment, 95% of valid order creation and atomic reservation transactions should complete within 3 seconds.

**Verification:** Integration and performance testing using k6 in the agreed local Docker Compose environment. Use 20 concurrent virtual users with a 1-second think time, a 1-minute warm-up (excluded from results), and a 5-minute measurement window. The workload mix is 40% GET /orders, 40% GET /inventory, and 20% POST /orders, using a fresh Idempotency-Key for each new order. Use sufficient seeded inventory to avoid expected insufficient-stock rejections. Record at least 200 successful POST /orders requests. A run with fewer than 200 successful POST /orders requests is inconclusive, even if the observed p95 is within the target. Measure p95 end-to-end transaction latency for successful valid order creation, with an acceptance threshold of p95 ≤ 3 seconds. Unexpected errors and timeouts (10 seconds) must not exceed 1% of all attempts, and there must be zero inventory invariant violations. Record the test environment, workload, sample counts, latency, error rates, and inventory consistency results. Formal verification remains pending until the tests are executed. See the [detailed performance verification protocol](testing/quality-metrics.md) (S3-23, #197; PR #201).

### 4.2 Reliability and Data Integrity

**NFR-03 — Atomic Transactions**

Order creation, ingredient reservation, preparation-related stock consumption, and cancellation-related reservation release shall use all-or-nothing transaction behavior.

**Verification:** Transaction rollback and failure-injection tests.

**NFR-04 — Inventory Consistency**

Valid system operations shall preserve the relationship between physical, reserved, and available stock.

No successful operation shall cause negative available inventory.

**Verification:** Inventory invariant and concurrent-request tests.

**NFR-05 — Duplicate Operation Protection**

Repeated logical order submissions, preparation requests, and cancellation requests shall not produce duplicate inventory effects.

**Verification:** Idempotency and repeated-request tests.

### 4.3 Security

**NFR-06 — Authorization Enforcement**

Protected operations shall enforce authentication and role-based permissions on the server side, including the separate `ORDER_LATE_CANCEL` permission for exceptional cancellation by a Waiter.

Unauthorized requests shall not change protected application data.

**Verification:** Positive and negative authorization tests.

**NFR-07 — Input Validation**

The system shall validate required fields, ingredient quantities, order quantities, identifiers, and cancellation reasons before processing protected operations.

Invalid input shall be rejected without unintended data changes.

**Verification:** Input validation and negative test cases.

**NFR-08 — Sensitive Operation Traceability**

Significant inventory adjustments and exceptional cancellations shall be associated with the responsible user and timestamp.

Audit records shall not be modifiable through ordinary unauthorized application operations.

**Verification:** Audit-record inspection and access-control tests.

### 4.4 Usability

**NFR-09 — Clear Operational Feedback**

The user interface shall display understandable feedback for successful operations, invalid inputs, insufficient inventory, unauthorized actions, and invalid state transitions.

**Verification:** Scenario-based UI acceptance testing.

**NFR-10 — Role-Appropriate Interface**

The interface shall present the relevant operational functions for each supported role and clearly distinguish order status and inventory quantities.

**Verification:** Role-based interface review and usability testing.

### 4.5 Maintainability and Compatibility

**NFR-11 — Modular Design**

The system should separate order management, inventory management, recipe management, authorization, and audit responsibilities into maintainable components.

**Verification:** Architecture and code review.

**NFR-12 — API Contract Consistency**

Implemented API operations shall remain consistent with the reviewed OpenAPI contract and approved business rules.

Changes affecting the API contract shall be documented and reviewed.

**Verification:** API contract review and integration tests.

**NFR-13 — Web Application Compatibility**

The system should support current stable versions of Chrome and Firefox in the agreed test environment.

**Verification:** Cross-browser functional testing.

### 4.6 Testability and Recovery

**NFR-14 — Automated Verification**

Critical business rules shall be covered by automated tests, particularly atomic reservation, concurrent requests, preparation consumption, cancellation, and authorization.

Sprint 3 requires automated GitHub Actions CI and at least 50% unit-only line coverage. The backend CI coverage gate under S3-27 (#115) measures combined line coverage from unit and PostgreSQL integration tests. Combined CI coverage does not establish compliance with the unit-only release requirement. Unit-only line coverage shall be verified separately on the release commit SHA, following the measurement scope defined under S3-23 (#197). No coverage result is asserted here.

**Verification:** Test execution and CI reports for the submitted version.

**NFR-15 — Failure Recovery**

A failed inventory-related transaction shall not leave partially committed order states or inventory quantities.

**Verification:** Simulated transaction failure and rollback tests.

### 4.7 Backup and Deployment Security

**NFR-16 — Backup and Restore**

The PostgreSQL database shall be backed up using `pg_dump` before each sprint demonstration and at least once every 24 hours when operating in a continuously running deployment environment. The recovery point objective (RPO) remains at most 24 hours, and the recovery time objective (RTO) remains at most 30 minutes using documented restore steps. These targets were assessed as feasible during the DevOps review of PR #130; formal verification remains pending.

**Verification:** For Sprint 3, review backup procedures and record available pre-demonstration backup evidence in coordination with the infrastructure owner. Backup automation (IR-08) and the formal restore trial remain Final-stage activities. Before the final demonstration, restore a real backup into a test database, check data integrity, and record elapsed recovery time against the RPO and RTO targets. No successful backup or restore verification is claimed without recorded evidence.

**NFR-17 — Authentication and Secrets**

User passwords shall be stored as salted, one-way password hashes, never as plaintext. The Sprint 3 backend uses scrypt as documented in ADR-006. Access tokens shall expire within at most one hour; the backend supports `JWT_EXPIRES_IN_SECONDS` values from 1 to 3600 seconds, with a default of 3600. Database credentials and JWT signing secrets shall be supplied through environment variables or an equivalent secret-management mechanism and shall not be committed to the repository. If deployed to a publicly reachable host, the application shall be accessible only over HTTPS.

**Verification:** Authentication configuration review, checks that stored passwords are not plaintext, token-expiration tests, repository secret scanning, and HTTPS deployment review when applicable. Confirm these requirements with the API and infrastructure owners.

## 5. Business Rules and Invariants

The following rules are mandatory for MVP consistency:

| ID | Business Rule |
|---|---|
| BR-01 | Supported states are Pending, Preparing, Ready, and Cancelled. |
| BR-02 | Ingredient reservation is atomic. |
| BR-03 | Available Stock = Physical Stock - Reserved Stock. |
| BR-04 | Pending reserves ingredients without reducing physical stock. |
| BR-05 | Preparing consumes reservations and deducts physical stock exactly once. |
| BR-06 | Ready causes no additional stock deduction. |
| BR-07 | Pending cancellation releases reservations without changing physical stock. |
| BR-08 | Preparing/Ready cancellation requires elevated authorization and a recorded reason. |
| BR-09 | Late cancellation does not automatically restore consumed stock. |
| BR-10 | Unauthorized operations and invalid transitions are rejected. |
| BR-11 | Duplicate requests must not create duplicate inventory effects. |
| BR-12 | Significant order and inventory operations must be traceable. |
| BR-13 | New ingredients start with zero stock; opening stock is recorded only through a separate authorized `INITIAL_STOCK` adjustment. |

## 6. Requirements Traceability Matrix

| Functional Requirement | Backlog Story | Related Quality Requirements |
|---|---|---|
| FR-01 | US-01 | NFR-06, NFR-07, NFR-17 |
| FR-02 | US-02 | NFR-07, NFR-08 |
| FR-03 | US-03 | NFR-04 |
| FR-04 | US-04 | NFR-03, NFR-08, NFR-16 |
| FR-05 | US-05 | NFR-07, NFR-11 |
| FR-06 | US-06 | NFR-01, NFR-02, NFR-06, NFR-07 |
| FR-07 | US-07 | NFR-02, NFR-03, NFR-04, NFR-05 |
| FR-08 | US-08 | NFR-01, NFR-10 |
| FR-09 | US-09 | NFR-03, NFR-04, NFR-05 |
| FR-10 | US-10 | NFR-04, NFR-09 |
| FR-11 | US-11 | NFR-03, NFR-05 |
| FR-12 | US-12 | NFR-06, NFR-08 |
| FR-13 | US-13 | NFR-08, NFR-16 |
| FR-14 | US-14 | NFR-04, NFR-09 |

### Sprint 3 Implementation and Verification Traceability

Existing FR, NFR, and US identifiers are preserved. For historical backlog business-rule labels, use the document-qualified crosswalk in Section 12 of `docs/product-backlog.md`; its review under S3-14 and S3-24 (#198) remains pending.

The following implementation mappings are aligned with the Sprint 3 Product Backlog (#125), the SRS (#129), and the approved Sprint 3 team plan v2.4.

Known GitHub issue references have been updated using the current repository records and the implementation ownership decisions documented in Issue #125.

Inventory read operations are assigned to S3-37B (#119). Order read operations are assigned to S3-16 (#145), including the filters required by the Waiter and Chef interfaces.

These mappings identify planned implementation and verification responsibilities, not completed implementation or successful test evidence.

| FR | Sprint 3 implementation tasks | Evidence |
|---|---|---|
| FR-01 | S3-40 (#144), S3-31 (#133), S3-11 (#150) | Authentication API (#144) and demo seed (#150) closed; integrated acceptance pending. |
| FR-02 | S3-37A (#140), S3-34 (#135), S3-05 (#154) | Catalog API (#140) closed; ingredient UI and validation PRs #224, #236 and #184 merged; final acceptance pending. |
| FR-03 | S3-37B (#119), S3-34 (#135) | Inventory API (#119) closed; inventory read implementation #188 merged; final acceptance pending. |
| FR-04 | S3-37B (#119), S3-34 (#135), S3-05 (#154) | Stock adjustment API (#119) closed; adjustment UI #229 merged; validation PR #242 merged into develop (3343d3a); final integrated acceptance pending. |
| FR-05 | S3-37B (#119), S3-37A (#140), S3-34 (#135), S3-05 (#154) | Recipe and catalog APIs (#119, #140) closed; recipe UI #226, validation #231 and menu item UI #238 merged; final integrated acceptance pending. |
| FR-06 | S3-16 (#145), S3-32 (#156), S3-40 (#144) | Order creation and authentication APIs (#145, #144) closed; waiter order submission implemented; final acceptance pending. |
| FR-07 | S3-16 (#145), S3-32 (#156) | Order reservation API (#145) closed; demo lifecycle evidence (#150) completed; reservation unit-test evidence #230 merged; final integrated acceptance pending. |
| FR-08 | S3-16 (#145), S3-33 (#181) | Order read API (#145) closed; kitchen board implementation available; final acceptance pending. |
| FR-09 | S3-17 (#146), S3-33 (#181) | Status and stock deduction API (#146) closed; demo lifecycle evidence (#150) completed; final acceptance pending. |
| FR-10 | S3-17 (#146), S3-33 (#181) | Order status API (#146) closed; demo lifecycle evidence (#150) completed; final acceptance pending. |
| FR-11 | S3-18 (#147), S3-32 (#156) | Cancellation API (#147) closed; waiter cancellation UI PR #237 merged into develop (f21a210); final integrated acceptance pending. |
| FR-12 | S3-18 (#147), S3-32 (#156), S3-34 (#135), S3-40 (#144) | Cancellation and authentication APIs (#147, #144) closed; waiter cancellation and late-cancellation UI PR #237 merged into develop (f21a210); manager cancellation UI PR #244 merged into develop (dbab6ae); final integrated acceptance pending. |
| FR-13 | S3-38 (#120), S3-34 (#135) | History and audit API (#120) closed; PR #206 merged; final integrated acceptance pending. |
| FR-14 | S3-38 (#120), S3-34 (#135) | Low-stock API (#120) closed; final integrated acceptance pending. |

**Cross-cutting requirements and verification coordination:**

| Sprint 3 task | GitHub issue | Traceability purpose |
|---|---|---|
| S3-01 — MVP Scope Definition | #124 | Approved MVP scope and exclusions |
| S3-02 — Refined Product Backlog | #125 | User story and acceptance criteria alignment |
| S3-03 — Functional and Non-Functional Requirements | #129 | Requirements refinement and verification planning |
| S3-04 — Figma–User Story Consistency Review | #153 | UI and requirements consistency |
| S3-05 — Manager Form Validation | #154 | Client-side validation and associated unit tests |
| S3-06 — MVP Acceptance Review | #155 | Integrated MVP acceptance |
| S3-11 — MVP Seed Data and Demo Scenario | #150 | Repeatable demonstration and acceptance scenarios |
| S3-14 — Architecture–SRS–OpenAPI Consistency Review | #142 | Requirements, architecture and API consistency |
| S3-15 — Database Schema and Migrations | #143 | Persistence and database integrity |
| S3-40 — Authentication and Role Guard | #144 | Authentication and server-side authorization |
| S3-23 — Quality Metrics | #197 | Measurable quality targets and coverage definition |
| S3-24 — Requirements–Test Traceability Matrix | #198 | Criterion-level test traceability |
| S3-26 — GitHub Actions CI Pipeline | #114 | Automated continuous integration |
| S3-27 — Unit Test Coverage Gate | #115 | Minimum required unit-test coverage |

**Outstanding traceability and verification items:**

- Add confirmed QA task references as they become available.
- Inventory read endpoint ownership is confirmed under S3-37B (#119). PR #188, merged into develop, implements GET /inventory and GET /ingredients/{ingredientId}/stock. Final integrated verification remains pending.
- Maintain the order read endpoint mapping to S3-16 (#145), including the repeated status and createdBy filters introduced in API contract 0.3.0 (#158) and retained in version 0.4.0.
- Complete final consistency verification with the SRS, Product Backlog and reviewed OpenAPI contract.
- Confirm performance measurement conditions, quality metrics and coverage scope under S3-23 (#197).
- Link verified test-case identifiers and results under S3-24 (#198).
- Add actual implementation pull request references and verification evidence when available.
- Obtain the required technical and QA reviews before treating the traceability mappings as final.

Authentication and menu item acceptance coverage remain aligned with US-01 and US-05 respectively, subject to final cross-document review.

Staff administration remains outside the Sprint 3 MVP under the Product Owner decision recorded in Issue #124. Corresponding API alignment is tracked under S3-14 (#142).

Existing functional requirements, non-functional requirements, user story identifiers, quality targets and established business rules remain unchanged by this traceability update.

Implementation progress and available component-level evidence are recorded against the linked issues and merged pull requests. Final integrated verification, quality evidence reconciliation and reviewer acceptance remain tracked under #197, #198 and #155.


## 7. Acceptance and Verification Scenarios

The following scenarios shall guide requirements validation:

1. **Successful order:** A valid order creates a Pending record and reserves all required ingredients.
2. **Insufficient stock:** An order requiring an unavailable ingredient is rejected without partial changes.
3. **Concurrent orders:** Competing orders cannot reserve more stock than is available.
4. **Preparation:** Starting preparation deducts physical stock exactly once and marks the order's reservations as `CONSUMED`.
5. **Repeated preparation:** Repeating a preparation request causes no additional stock deduction.
6. **Ready transition:** Marking an order Ready does not change inventory quantities.
7. **Pending cancellation:** Cancelling a Pending order releases reservations and preserves physical stock.
8. **Late cancellation:** Authorized cancellation records the reason without automatically restoring consumed ingredients.
9. **Unauthorized action:** A user without permission cannot modify protected data.
10. **Low-stock threshold:** An ingredient is flagged when available stock reaches or falls below its threshold.
11. **Invalid transition:** An unsupported order state transition is rejected.
12. **Transaction failure:** A failed operation leaves no partial inventory or order updates.
13. **Ingredient opening stock:** A newly created ingredient starts at zero; only a separately authorized and logged `INITIAL_STOCK` adjustment establishes opening stock.
14. **Performance protocol:** Execute the proposed read and order-creation load tests; record the measurement window, samples, request mix, error budget, and p95 latencies.
15. **Backup recovery:** Restore a real database backup and record integrity checks and elapsed restore time.
16. **Authentication security:** Check password hashing, token expiry, secret handling, and HTTPS if publicly deployed.
17. **Order creation authorization:** An authenticated Waiter can submit a valid order without an additional permission; Chef, Manager, and unauthenticated requests are rejected without side effects.
18. **Inactive ingredient alerts:** A deactivated ingredient at or below its threshold does not raise a low-stock alert.

## 8. Dependencies and Assumptions

- The system initially supports one restaurant.
- Ingredient quantities and recipes are maintained by authorized staff.
- Restaurant employees are responsible for physical inventory verification.
- Reservations are logical allocations rather than separate physical storage.
- Detailed API paths and schemas are maintained in `api/openapi.yaml`.
- The SRS document and architecture artifacts must follow the same approved business rules.
- Proposed quantitative quality targets and the test protocol require technical, DevOps and QA approval before being treated as baselines.
- Proposed backup and authentication requirements require alignment with the SRS, OpenAPI, infrastructure documentation, and QA test plan.
- Procurement and goods-receipt stories US-15 and US-16 are P1 post-MVP features and are excluded from these MVP requirements.

## 9. Review and Completion Checklist

- [x] Functional requirements reviewed against the Project Proposal.
- [ ] Requirements verified against the System Vision.
- [x] Backlog story references reviewed.
- [ ] Functional requirements checked against the SRS.
- [ ] API-related requirements reviewed against OpenAPI contract 0.4.0.
- [x] Proposed performance targets and reproducible test protocol reviewed by Ayşe, Emre, and Beyzanur.
- [x] FR-02 zero-stock and `INITIAL_STOCK` rules checked against SRS and OpenAPI.
- [ ] NFR-16/17 reviewed against SRS, infrastructure documentation, and QA metrics.
- [x] Testability and verification scenarios reviewed by Beyzanur.
- [x] MVP scope and business rules confirmed.
- [ ] Scope decisions in #124 aligned with SRS, backlog and OpenAPI under S3-14.
- [ ] Implementation issue mappings and test evidence reviewed with the relevant owners.
- [x] BR-13 and FR-02 opening-stock details aligned with the SRS.
- [x] Pull request linked to Issues #124 (S3-01) and #129 (S3-03).
- [ ] Changes reviewed and merged into `develop`.

## 10. Related Documents

- `docs/project-proposal.md`
- `docs/system-vision.md`
- `docs/product-backlog.md`
- `docs/srs.md` — Sprint 3 SRS refinement; cross-document alignment remains subject to review
- `api/openapi.yaml`
- `docs/sprint2-task-board.md`
- `docs/sprint2-raci.md`
- `docs/architecture/infrastructure-requirements.md` — test environment and recovery alignment to be confirmed

## 11. Conclusion

This document establishes a structured and testable requirements baseline for the PantryChef MVP.

It preserves the approved order lifecycle, atomic ingredient reservation, exactly-once physical stock consumption, controlled cancellation, role-based authorization, and low-stock monitoring rules.

The requirements will support Sprint 3 MVP implementation, API consistency, requirements traceability, and verification activities.

**Document Owner:** Burcu Ücük\
**Review Status:** Initial technical and QA approvals recorded; DevOps feasibility review completed without blockers. Final revision confirmation and merge pending.\
**Related Issues:** #124 — S3-01; #129 — S3-03

---


## Sprint 4 - Final Requirements Candidate (S4-02)

**Status:** REVIEW CANDIDATE - Product Owner freeze authorization recorded; independent S4-02 approval pending.
**Related issue:** #267
**Approved scope:** #265 / PR #304 merged at c9472a1
**API contract:** 0.5.0 - S4-15 / PR #305 approved and merged at 38d582c

This section records the Final requirements delta aligned with the approved S4-01 scope.
The preceding Sprint 3 requirements and historical verification
records are preserved. This candidate is not a formal requirements
freeze or evidence of completed implementation.

### 1. Existing Requirements Refinement

| Requirement | Final candidate refinement |
| --- | --- |
| FR-01 | Extend server-side authorization with reduced Manager-only Staff administration. Existing roles and Waiter-only order creation remain unchanged. |
| FR-02, FR-04, FR-05 | Preserve existing Manager validation rules and strengthen accessible field-level and form-level feedback. |
| FR-03 | Require inventory ordering by lower(name), name, id and stable pagination under unchanged dataset conditions. |
| FR-05 | Require identical current recipe content to return the existing version without a new audit entry. Serialize updates for the same menu item; concurrent identical requests create at most one version. Retries after intervening updates compare against the current version. |
| FR-06, FR-07 | Preserve atomic reservation and duplicate-order prevention; strengthen retry and recovery behavior. |
| FR-08 through FR-12 | Preserve the approved order lifecycle, authorization, cancellation and stock-consumption rules. |
| FR-13 | Include the current ingredient name and unit at the time of the stock movement according to API 0.5.0. |
| FR-14 | Provide system-wide low-stock monitoring independent of the current inventory page. |

All existing FR-01 through FR-14 remain MUST requirements.

### 2. Additional Functional Requirements

#### FR-15 - Reduced Staff Administration

**Priority:** MUST
**Related story:** US-17
**Decision:** S4-D02
**Tasks:** S4-03, S4-15, S4-16, S4-38

The system shall allow only authorized Managers to list staff
accounts, view account details, activate or deactivate accounts,
and grant or revoke ORDER_LATE_CANCEL for Waiters.

The system shall:

- Enforce authorization server-side.
- Support role and active-status filters and pagination.
- Prevent Manager self-deactivation.
- Prevent deactivation of the last active Manager, including concurrent deactivation attempts.
- Restrict ORDER_LATE_CANCEL to Waiters.
- Record the actor and old and new values for Staff changes.
- Preserve historical audit references.
- Reject invalid or unauthorized operations without data changes.
- Provide accessible validation and appropriate API error feedback.

Account creation remains seed-based.
Role changes, password management and physical account deletion
remain outside the Final scope.

The approved API 0.5.0 contract requires status and permission
changes to take effect on the next request.
The Staff backend was integrated through PR #306. Final runtime authorization and frontend verification remain pending.

This requirement supersedes the Sprint 3 exclusion of dynamic
account-status and permission administration only within the
approved reduced scope. Product Owner authorization is recorded; formal freeze finalization remains pending independent approval.

#### FR-16 - Dedicated Waiter Orders

**Priority:** MUST
**Related story:** US-18
**Decision:** S4-D05
**Tasks:** S4-36, S4-39

The system shall provide a dedicated Waiter Orders interface
for tracking orders and performing authorized cancellation.

The interface shall:

- Display the current Waiter's own orders using the existing createdBy filter, including identifiers, items and current statuses.
- Provide loading, empty and failure states.
- Support cancellation according to existing authorization rules.
- Preserve the cancellation-reason requirement for late cancellation.
- Reflect successful status changes using current server data.
- Prevent UI behavior from bypassing backend authorization.

The existing order lifecycle and inventory invariants remain
unchanged.

#### FR-17 - Retry and Recovery

**Priority:** MUST
**Related story:** US-19
**Decision:** S4-D05
**Tasks:** S4-17, S4-36, S4-39

The system shall provide safe recovery and clear feedback when
the outcome of an order submission is uncertain.

The system shall:

- Preserve the idempotency key for retries of the same logical order.
- Use a new idempotency key for a new logical order.
- Prevent duplicate orders and duplicate reservations.
- Distinguish confirmed rejection from an uncertain response.
- Preserve existing transaction and stock invariants.
- Provide actionable recovery feedback without implying success
  before the result has been confirmed.

### 3. Non-Functional Requirements Candidate

Existing NFR-01 through NFR-17 remain applicable.

| Verification condition | Candidate target |
| --- | --- |
| Load environment | Clean local Docker Compose stack |
| Concurrent load | 20 virtual users |
| Think time | 1 second |
| Warm-up | 1 minute, excluded from measurements |
| Measurement period | 5 minutes |
| Workload | 40% orders read, 40% inventory read, 20% order creation |
| Successful samples | At least 200 per endpoint |
| Read latency | p95 <= 2 seconds |
| Order creation latency | p95 <= 3 seconds |
| Unexpected failures and timeouts | <= 1% |
| Request timeout | 10 seconds |
| Inventory invariant violations | Zero |
| Separate unit-only line coverage | >= 50% |
| Recovery point objective | <= 24 hours |
| Recovery time objective | <= 30 minutes |

The performance protocol is confirmed by the Technical Lead,
DevOps Engineer and QA Engineer (S4-01, SRC-14, SRC-15 and SRC-19).
Formal performance execution remains pending.

Performance evidence shall record the tested commit SHA,
environment, CPU, RAM, operating system and sufficient seed stock.

No Final performance, coverage, recovery or implementation result
is represented as passed by this candidate.

### 4. Scope Protection

Purchasing, goods receipt, table reservations, payments,
customer self-ordering, delivery tracking and other previously
excluded functionality remain outside the approved Final scope.

Low-risk maintainability refactoring remains SHOULD unless
required to resolve a mandatory correctness or security defect.

BR-01 through BR-13 remain unchanged.

S4-01 formal scope approval is complete.

On 20 December 2026, all six team members confirmed the Final
backlog estimates: US-17 (8 SP), US-18 (5 SP) and US-19 (5 SP).
The Technical Lead also confirmed the historical ADR-001 source
limitation. The original technology decision is preserved without
reconstructing missing meeting evidence.

See the [Final requirements freeze record](sprint4-requirements-freeze.md)
for the complete confirmation and source-verification evidence.

The Final QA plan and acceptance matrix received Product Owner
approval and were merged through PR #318. All 16 proposed
S4-RTC identifiers are mapped to planned QA cases.

S4-31 (#272) and S4-18 (#288) are completed technical
verification tasks, merged through PR #313 (efa0555) and
PR #323 (734ef3d), respectively.

GET /reservations and GET /reservations/{reservationId}
are confirmed as planned, unimplemented and outside the
Final scope by the Technical Lead and QA on 21 December 2026.

Mandatory atomic reservation behavior and existing inventory
invariants remain unchanged.

The QA disposition for A02, A10 and Q01 is documented in the
Final requirements traceability matrix. API 0.5.0 remains the
merged baseline until the proposed metadata-only API 0.5.1
revision is approved and merged through PR #335.

QA documentation reconciliation was merged through PR #325.
Product Owner freeze authorization has been recorded.
Formal freeze finalization, Final regression, runtime acceptance
verification and independent S4-02 approval remain pending.

No Final test execution is claimed by this document.

### Final Candidate Supporting Documents

- [Final requirements freeze candidate](sprint4-requirements-freeze.md)
- [Final requirements traceability matrix](testing/sprint4-requirements-traceability.md)
