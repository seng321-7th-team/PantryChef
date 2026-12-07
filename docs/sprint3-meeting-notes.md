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

### 4.5 Progress update — December 6, 2026

**Format:** Asynchronous GitHub coordination

**Recorded by:** Bilgesu Nacak

**Contributors referenced:** Bilgesu Nacak, Emre Boz

#### Progress

- Recipe, inventory and related backend dependencies were integrated into the demo seed branch.
- The demo ingredient, inventory record, menu item and initial recipe were verified.
- Four demo accounts were successfully authenticated.
- The manager-authorized INITIAL_STOCK adjustment was verified through the running backend API.
- Opening stock was verified as 1,000 g physical, 0 g reserved and 1,000 g available.
- Repeated seed execution preserved existing stock quantities.
- Fresh-database regression verification was completed.
- Six PostgreSQL seed integration tests passed.
- All 47 backend test suites and 672 backend tests passed locally.
- Backend line coverage reached 96.59%.
- GitHub CI succeeded for commit `fa0b1b2`.

#### Blockers and next steps

| Outstanding action | Owner | Reference |
| --- | --- | --- |
| Complete review of the demo seed implementation. | Bilgesu, Tuğçe | #151 |
| Integrate remaining menu and order write operations. | Designated implementation owners | #175, #209, #210 |
| Execute the complete order lifecycle and verify actual stock values. | Bilgesu | #150 |
| Continue tracking integration dependencies and review status. | Bilgesu | #139 |

**Evidence:**

- [Demo scenario issue](https://github.com/seng321-7th-team/PantryChef/issues/150)
- [Demo seed implementation PR](https://github.com/seng321-7th-team/PantryChef/pull/151)
- [GitHub CI verification](https://github.com/seng321-7th-team/PantryChef/actions/runs/47698212323)

### 4.6 Progress update — December 7, 2026

**Format:** Asynchronous GitHub coordination

**Recorded by:** Bilgesu Nacak

**Contributors referenced:** Bilgesu Nacak, Emre Boz, Tuğçe Çevik, Burcu Ücük

#### Milestone snapshot

| Metric | Count |
| --- | ---: |
| Planned tasks | 41 |
| Issues assigned to the Sprint 3 milestone | 41 |
| Closed issues | 9 |
| Open issues | 32 |
| Missing task issues | 0 |

This snapshot reflects the December 7 milestone reconciliation. Pull requests are excluded from task counts. Issue closure counts do not represent overall MVP completion.

#### Progress and coordination decisions

- Sprint 3 task coverage was reconciled against the planned 41 tasks.
- Project board tracking and blocker records were updated under #123 and #139.
- A preliminary review of the Figma documentation PR #207 was recorded without granting final approval.
- Emre proposed integrating the demo seed implementation before completing the full order lifecycle to unblock S3-29 (#117).
- Bilgesu agreed to the staged integration approach.
- PR #151 was updated to reference #150 without automatically closing it.
- Full order lifecycle verification and recorded demo evidence remain part of #150.
- Tuğçe reviewed PR #151 and requested a case-insensitive ingredient lookup correction and a corresponding integration regression test.
- Optional password preservation, UUID collision prevention and documentation improvements were also addressed.
- The latest develop revision `f274b37` was integrated into the seed branch.
- Review corrections were committed and pushed in commit `2c430d5`.
- Build, ESLint and TypeScript typecheck passed.
- All nine seed integration tests passed.
- All 48 backend test suites and 706 backend tests passed locally.
- Backend line coverage reached 96.71%.
- GitHub CI succeeded for commit `2c430d5`.
- PR #151 was updated with the latest verification evidence and a re-review was requested from Tuğçe.
- Tuğçe approved the updated seed implementation at commit `2c430d5`.
- PR #151 was successfully merged into develop at commit `5dd0c89`.
- Emre was notified that the seed implementation is available for S3-29 (#117).
- Menu service PR #175 was merged into develop at commit `ee66561`.
- The remaining order lifecycle integration dependencies are #209 and #210.
- Ingredient update and deactivation PR #174 was merged into develop at commit `54ecf0c`.
- The integration introduced an unresolved `INGREDIENT_AUDIT` dependency in CatalogModule, causing backend CI and API startup failures.
- PR #214 resolved the missing dependency binding and was merged at commit `ec272d8`.
- Ingredient DTO and validation PR #152 was merged at commit `9fa8eda`.
- Develop CI recovery at commit `9fa8eda` was reported by Tuğçe, with workflow run `47883676989`.
- The develop dependency injection blocker is resolved; PR #215 requires separate CI verification before approval.

#### Blockers and next steps

| Outstanding action | Owner | Reference | Status |
| --- | --- | --- | --- |
| Re-review the updated demo seed implementation. | Tuğçe | #151 | Approved — Resolved |
| Integrate the approved seed implementation to unblock deployment setup. | Bilgesu, Emre | #151, #117 | Merged — Seed dependency resolved |
| Integrate menu services. | Tuğçe | #175 | Merged — Resolved |
| Integrate ingredient update and deactivation services. | Tuğçe | #174 | Merged |
| Resolve the IngredientAudit dependency binding. | Tuğçe | #214 | Merged — Resolved |
| Integrate ingredient DTOs and validation. | Tuğçe | #152 | Merged |
| Verify the Docker seed integration after the dependency fix. | Emre, Bilgesu | #215 | Re-verification pending |
| Complete remaining order operation integration. | Ayşe | #209, #210 | Integration pending |
| Execute and record the complete order and stock lifecycle. | Bilgesu | #150 | Dependency pending |
| Continue final deliverable consistency checks. | Bilgesu | #167 | In progress |
| Record Sprint Review and Retrospective outcomes. | Bilgesu, Team 7 | #131 | Discussions pending |
| Prepare final submission evidence. | Bilgesu | #168 | Pending |

#### Decisions

- Keep #150 open until all demo acceptance criteria are satisfied.
- Merge the seed implementation only after the required reviewer approval and successful CI verification.
- Complete the remaining demo evidence through a follow-up documentation PR.
- Preserve the distinction between verified opening stock and expected order lifecycle stock values.
- Continue documenting asynchronous coordination without representing it as a synchronous meeting.

**Evidence:**

- [Sprint 3 project board tracking](https://github.com/seng321-7th-team/PantryChef/issues/123)
- [Sprint 3 blocker tracking](https://github.com/seng321-7th-team/PantryChef/issues/139)
- [Seed integration coordination](https://github.com/seng321-7th-team/PantryChef/pull/151#issuecomment-7483408643)
- [Approved and merged seed PR](https://github.com/seng321-7th-team/PantryChef/pull/151)
- [Merged menu services PR](https://github.com/seng321-7th-team/PantryChef/pull/175)
- [Seed integration handoff to Emre](https://github.com/seng321-7th-team/PantryChef/issues/117#issuecomment-7489439407)
- [Reviewer-requested corrections](https://github.com/seng321-7th-team/PantryChef/pull/151#issuecomment-7489002444)
- [Seed PR CI — commit 2c430d5](https://github.com/seng321-7th-team/PantryChef/actions/runs/47867523996)
- [Ingredient update and deactivation PR](https://github.com/seng321-7th-team/PantryChef/pull/174)
- [IngredientAudit dependency fix](https://github.com/seng321-7th-team/PantryChef/pull/214)
- [Ingredient DTO and validation PR](https://github.com/seng321-7th-team/PantryChef/pull/152)
- [Develop CI — commit 9fa8eda](https://github.com/seng321-7th-team/PantryChef/actions/runs/47883676989)
- [Docker seed integration PR](https://github.com/seng321-7th-team/PantryChef/pull/215)
- [Preliminary Figma review](https://github.com/seng321-7th-team/PantryChef/pull/207#pullrequestreview-6224942051)

**Overall status:** Sprint 3 remains in progress. Final MVP acceptance, release-level test coverage verification, Sprint Review and Retrospective outcomes are pending.

## 5. Sprint Review

Record the MVP demonstrations, feedback, and resulting action items after the review takes place.

## 6. Sprint Retrospective

Record the team’s observations and agreed improvements after the retrospective takes place.
