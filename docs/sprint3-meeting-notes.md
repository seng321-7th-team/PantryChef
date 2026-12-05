# PantryChef — Sprint 3 Meeting Notes

**Course:** BM321 — Software Engineering  
**Team:** 7 (six members)  
**Sprint:** Sprint 3 — MVP & CI/CD  
**Deadline:** December 14, 2026, 23:59 (Türkiye time)  
**Scrum Master / record owner:** Bilgesu Nacak  
**Document status:** In progress  
**Related issue:** [S3-09 — #131](https://github.com/seng321-7th-team/PantryChef/issues/131)  
**Reference:** [Sprint 2 meeting notes](sprint2-meeting-notes.md)

## 1. Sprint goal

Deliver the first working PantryChef MVP, configure automated continuous integration with GitHub Actions, and achieve at least 50% unit-test coverage. Track delivery evidence through GitHub Issues, pull requests, reviews, and CI results.

## 2. Team and roles

| Member | Role |
| --- | --- |
| Burcu Ücük | Product Owner & Requirements Engineer |
| Bilgesu Nacak | Scrum Master & Agile Process Coach |
| Ayşe Dural | Lead Software Architect & Technical Lead |
| Beyzanur Alpay | QA & Test Automation Engineer |
| Emre Boz | DevOps & CI/CD Infrastructure Engineer |
| Tuğçe Çevik | Implementation & Integration Engineer |

## 3. Sprint Planning and confirmed decisions

### 3.1 Task distribution — November 25, 2026

| Field | Record |
| --- | --- |
| Date | November 25, 2026 |
| Discussion window | 17:00–19:00 (Türkiye time) |
| Format | Asynchronous discussion in the PantryChef team WhatsApp group |
| Participants | PantryChef Team 7 members |
| Topic | Sprint 3 task ownership and review assignments |
| Outcome | The team agreed on the revised task distribution recorded in `SPRINT3_SON.pdf` (v2.4). |
| Recorded by | Bilgesu Nacak |

**Decision record:** Bilgesu shared the initial Sprint 3 task distribution in the team WhatsApp group. The team discussed the workload, revised selected ownership and review assignments, and agreed on the final distribution.

| Task ID | Decision |
| --- | --- |
| S3-04 | Burcu remains responsible for comparing the working screens with the Figma prototypes and acceptance criteria. Bilgesu takes over the review from Tuğçe. |
| S3-19 | Ayşe retains responsibility for C4 and UML diagrams, architecture decision records, and related technical documentation under one task. |
| S3-37A | Tuğçe owns the ingredient and menu item APIs, including `/menu-items`. |
| S3-37B | Emre owns recipe management, recipe versioning, stock adjustments, and the calculation of available portions from the current recipe and available stock. |

**Evidence:** The final task distribution PDF (`SPRINT3_SON.pdf`, v2.4) records the agreed owners and reviewers. The WhatsApp discussion is the source of the planning decisions.

### 3.2 Planning follow-up

| Action | Owner | Tracking reference |
| --- | --- | --- |
| Apply the agreed task ownership and review assignments to the Sprint 3 project board. | Bilgesu Nacak | [S3-07 — #123](https://github.com/seng321-7th-team/PantryChef/issues/123) |
| Align the Sprint 3 RACI matrix and relevant general RACI sections with the final task distribution. | Bilgesu Nacak | [S3-08 — #126](https://github.com/seng321-7th-team/PantryChef/issues/126) |
| Coordinate the menu item API with recipe creation and the available-portion calculation. | Tuğçe Çevik and Emre Boz | S3-37A and S3-37B |

## 4. Stand-up and progress updates

The following entries document asynchronous team coordination and progress reported through GitHub issues, pull requests and review discussions. They do not represent synchronous meetings unless explicitly stated.

### 4.1 Progress update — December 2, 2026

**Format:** Asynchronous GitHub coordination
**Recorded by:** Bilgesu Nacak
**Contributors referenced:** Bilgesu Nacak, Burcu Ücük

#### Progress

- The dedicated Sprint 3 project view was created with the Sprint 3 milestone filter and Todo, In Progress and Done columns.
- The task ownership and review assignments were checked against the approved v2.4 task distribution.
- Burcu completed an interim review of the project board under S3-07.
- The Sprint 3 RACI matrix and backend project skeleton were recorded as completed.

#### Decisions and action items

| Action | Owner | Reference |
| --- | --- | --- |
| Track all 41 planned task IDs without counting linked PRs as additional tasks. | Bilgesu | #123 |
| Maintain task ownership, reviewers, milestone assignments and completion evidence. | Bilgesu | #123 |
| Continue collecting issue, PR, review and test evidence throughout the sprint. | Bilgesu | #139 |

**Blocker:** Full task coverage and final board verification remained pending.

**Evidence:** [S3-07 interim reviewer assessment](https://github.com/seng321-7th-team/PantryChef/issues/123#issuecomment-7346400852).

### 4.2 Progress update — December 3, 2026

**Format:** Asynchronous GitHub coordination
**Recorded by:** Bilgesu Nacak
**Contributors referenced:** Bilgesu Nacak, Ayşe Dural, Emre Boz, Tuğçe Çevik

#### Progress

- Backend CI implementation and its authentication configuration were integrated through #159 and #176.
- Frontend and backend coverage gates were integrated through #137.
- Required backend CI check documentation was integrated through #172.
- Local PostgreSQL and Compose configuration progressed through #122 and #171.
- Shared frontend HTTP client and authentication adapters were integrated through #134 and #163.
- Initial demo ingredient and menu item seeding was verified locally under #150.

#### Blockers and next steps

| Blocker or outstanding action | Owner | Reference |
| --- | --- | --- |
| Complete authentication, recipe and inventory dependencies for demo verification. | Ayşe, Emre, Bilgesu | #144, #119, #150 |
| Reconcile project board statuses with actual acceptance criteria and supporting evidence. | Bilgesu | #123 |
| Create or link missing QA and UI task issues. | Beyzanur, Tuğçe | #123 |
| Continue tracking review and integration dependencies. | Bilgesu | #139 |

**Evidence:**

- [Sprint 3 status update — December 3](https://github.com/seng321-7th-team/PantryChef/issues/139#issuecomment-7390594561)
- [CI verification run](https://github.com/seng321-7th-team/PantryChef/actions/runs/46962062826)

### 4.3 Progress update — December 4, 2026

**Format:** Asynchronous GitHub coordination
**Recorded by:** Bilgesu Nacak
**Contributors referenced:** Ayşe Dural, Tuğçe Çevik, Bilgesu Nacak

#### Progress

- Authentication and role guard implementation was integrated through #173.
- OpenAPI contract version 0.3.0 was integrated through #158.
- The schema follow-up concerning case-insensitive ingredient uniqueness and INITIAL_STOCK was integrated through #180.
- The previously missing UI tasks were created:
  - S3-33 — Chef screen (#181).
  - S3-35 — Frontend–backend integration (#182).
  - S3-36 — Figma links and UI documentation (#183).
- The three UI tasks were subsequently verified in the Sprint 3 project view.

#### Next steps

- Continue frontend and backend integration using the updated API contract.
- Verify the remaining QA task coverage.
- Complete demo accounts using the authentication module's password helper.

**Evidence:** [S3-07 board coordination](https://github.com/seng321-7th-team/PantryChef/issues/123).

### 4.4 Progress update — December 5, 2026

**Format:** Asynchronous GitHub coordination
**Recorded by:** Bilgesu Nacak
**Contributors referenced:** Bilgesu Nacak, Emre Boz

#### Milestone snapshot

| Metric | Count |
| --- | ---: |
| Planned tasks | 41 |
| Issues assigned to the Sprint 3 milestone | 35 |
| Closed issues | 6 |
| Open issues | 29 |
| Missing task issues | 6 |

These counts exclude pull requests and do not represent the overall implementation completion percentage.

#### Progress

- Four demo accounts were implemented with role-based access and the ORDER_LATE_CANCEL permission assigned only to the privileged waiter.
- Backend build, lint, API health, authentication and profile verification passed locally.
- Repeated account seeding retained four users and one permission record.
- Demo account implementation was pushed in commit `2a2be28`.
- Demo setup instructions, verified results and outstanding dependencies were documented in commit `85b9b03`.
- Emre identified the missing initial inventory record in the demo seed and clarified the required inventory and recipe service integration.

#### Blockers

| Reference | Impact | Follow-up owner | Status |
| --- | --- | --- | --- |
| #160 | Blocks the dependent recipe, inventory and history PR chain. | Beyzanur, Emre | Review pending |
| #161, #162, #169, #188 | Prevents completion of recipe and inventory integration for the demo. | Emre and designated reviewers | Integration pending |
| #150 | Initial inventory record, recipe and full stock lifecycle verification remain incomplete. | Bilgesu | Dependency pending |
| S3-20–25 | Six QA task issues are missing from the Sprint 3 milestone. | Beyzanur | Follow-up required |

#### Next steps

- Complete reviews and integrate the dependent backend services in order.
- Create the initial inventory record and recipe using the designated backend services.
- Verify opening stock through the manager-authorized INITIAL_STOCK endpoint.
- Execute and record the complete order and stock lifecycle.
- Follow up on missing QA tasks and coverage evidence.
- Continue preparing the final consistency review and submission evidence.

**Evidence:**

- [Sprint 3 tracking and blockers — #139](https://github.com/seng321-7th-team/PantryChef/issues/139)
- [MVP seed and demo scenario — #150](https://github.com/seng321-7th-team/PantryChef/issues/150)
- [Demo scenario PR — #151](https://github.com/seng321-7th-team/PantryChef/pull/151)
- [Inventory and recipe integration clarification](https://github.com/seng321-7th-team/PantryChef/issues/150#issuecomment-7441356471)

**Overall status:** Sprint 3 remains in progress. Final MVP acceptance, release-level test coverage verification, Sprint Review and Retrospective outcomes are pending.

## 5. Sprint Review

Record the MVP demonstrations, feedback, and resulting action items after the review takes place.

## 6. Sprint Retrospective

Record the team’s observations and agreed improvements after the retrospective takes place.
