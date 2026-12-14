# PantryChef — Final Sprint Progress, Impediments & Review SLA

**Course:** BM321 — Software Engineering
**Team:** Team 7 (6 members)
**Sprint:** Sprint 4 — Final Project Delivery
**Version:** 1.0 — Draft
**Document owner:** Bilgesu Nacak
**Independent reviewer:** Emre Boz
**Related issue:** [S4-10 — #264](https://github.com/seng321-7th-team/PantryChef/issues/264)
**Official deadline:** 27 December 2026, 23:59 Türkiye time
**Internal submission target:** 26 December 2026, 20:00 Türkiye time

## 1. Purpose

Maintain accurate, dated and traceable records of
Final Sprint progress, issue status, pull requests,
review response times, dependencies and impediments.

This document addresses coordination improvements
identified during the Sprint 3 retrospective.

It distinguishes verified observations, potential risks,
reported blockers and confirmed resolutions.

Historical Sprint 1-3 records remain unchanged.

## 2. References

- [Final project board](https://github.com/orgs/seng321-7th-team/projects/4/views/4)
- [Final milestone](https://github.com/seng321-7th-team/PantryChef/milestone/4)
- [S4-08 — Planning baseline](https://github.com/seng321-7th-team/PantryChef/issues/255)
- [S4-09 — Meeting evidence](https://github.com/seng321-7th-team/PantryChef/issues/263)
- [Sprint 3 meeting records](sprint3-meeting-notes.md)
- [Draft planning PR #281](https://github.com/seng321-7th-team/PantryChef/pull/281)
- [Draft meeting PR #290](https://github.com/seng321-7th-team/PantryChef/pull/290)

## 3. Monitoring Responsibilities

| Member | Monitoring responsibility |
| --- | --- |
| Burcu | Scope, requirements and product acceptance |
| Bilgesu | Board, dependencies, review SLA and impediments |
| Ayse | Technical dependencies and architecture risks |
| Beyzanur | Test results and quality-related findings |
| Emre | CI, Docker, SonarQube and release readiness |
| Tugce | Frontend and integration risks |

Task owners retain responsibility for technical
implementation and corrective actions.

The Scrum Master coordinates reporting and escalation.

## 4. Initial Progress Snapshot

**Date:** 14 December 2026
**Record type:** Pre-sprint preparation snapshot
**Source:** GitHub Final milestone and open PR records

### 4.1 Task Registration

| Member | Registered tasks | Planned tasks | Remaining |
| --- | ---: | ---: | ---: |
| Burcu | 7 | 7 | 0 |
| Bilgesu | 7 | 7 | 0 |
| Ayse | 5 | 7 | 2 |
| Beyzanur | 0 | 7 | 7 |
| Emre | 7 | 7 | 0 |
| Tugce | 7 | 7 | 0 |
| Total | 33 | 42 | 9 |

The registration snapshot represents issue creation,
not implementation or acceptance completion.

Nine planned primary task issues remain unregistered
in this snapshot.

### 4.2 Scrum Master Task Progress

| Task | Issue | Status | Evidence |
| --- | --- | --- | --- |
| S4-08 | #255 | In Progress | Draft PR #281; 6/15 criteria |
| S4-09 | #263 | In Progress | Draft PR #290; 1/13 criteria |
| S4-10 | #264 | In Progress | Initial tracking preparation |
| S4-11 | #266 | Todo | Dependencies pending |
| S4-12 | #268 | Todo | Future demonstration preparation |
| S4-13 | #277 | Todo | Future consistency audit |
| S4-14 | #279 | Todo | Future submission activity |

### 4.3 Open Pull Request Snapshot

| PR | Related task | Purpose |
| --- | --- | --- |
| [#278](https://github.com/seng321-7th-team/PantryChef/pull/278) | S4-29 | Single-command Docker delivery |
| [#281](https://github.com/seng321-7th-team/PantryChef/pull/281) | S4-08 | Final planning baseline |
| [#284](https://github.com/seng321-7th-team/PantryChef/pull/284) | S4-30 | SonarQube analysis and coverage CI |
| [#290](https://github.com/seng321-7th-team/PantryChef/pull/290) | S4-09 | Meeting and decision evidence |

PR #281 and PR #290 are verified draft pull requests.

Open pull requests are not completed tasks.
No technical approval or CI result is inferred for
the other pull requests from their titles alone.

## 5. Daily Progress Monitoring

Daily tracking will include:

- Registered primary tasks and missing issue mappings.
- Task owners, planned reviewers and deadlines.
- Todo, In Progress and Done status distribution.
- Acceptance criteria completion.
- Open, draft, reviewed and merged pull requests.
- Required CI results and tested revisions.
- Dependency handoffs and schedule risks.
- Outstanding decisions and reported impediments.
- Corrective actions and responsible owners.

Daily monitoring is coordinated with S4-09 meeting records.

### 5.1 Daily Record Structure

| Field | Required information |
| --- | --- |
| Date and time | Actual observation timestamp |
| Task or PR | GitHub identifier and link |
| Owner | Responsible team member |
| Progress | Verified current status |
| Evidence | Commit, CI, review or comment permalink |
| Dependency | Required preceding output |
| Risk or blocker | Confirmed issue or potential risk |
| Next action | Responsible member and target |
| Resolution | Verified outcome or pending status |

Future daily observations will be appended with
their actual dates and supporting evidence.

## 6. Review SLA Monitoring

The proposed review response expectations are:

| Metric | Target |
| --- | --- |
| Initial reviewer response | Within 12 hours |
| Review decision or justified escalation | Within 24 hours |
| Blocker notification | Within 2 hours |
| Decision documentation | Same day |
| Task delay requiring replanning | 24 hours |

These expectations remain subject to documented
team confirmation.

### 6.1 Review Measurement Rules

- Record the actual formal review request timestamp.
- Record the first attributable reviewer response.
- Record the review decision or justified escalation.
- Calculate elapsed time from the review request.
- Distinguish a draft PR from a review-ready PR.
- Do not count draft preparation as reviewer delay.
- Record missing timestamps as unavailable.
- Document agreed exceptions transparently.
- Do not infer approval from silence.

### 6.2 Initial Review Tracking

| PR | Review tracking state | Reason |
| --- | --- | --- |
| #281 | Not started | Draft planning PR; formal review pending |
| #290 | Not started | Draft meeting PR; formal review pending |
| #278 | Pending verification | Review timestamps must be inspected |
| #284 | Pending verification | Review timestamps must be inspected |

No SLA compliance percentage is claimed at this stage.

### 6.3 Review Register Structure

| Field | Description |
| --- | --- |
| PR | Pull request identifier |
| Reviewer | Assigned independent reviewer |
| Requested at | Actual review request time |
| First response | Actual response timestamp |
| Decision at | Review or escalation timestamp |
| First response elapsed | Measured elapsed hours |
| Decision elapsed | Measured elapsed hours |
| SLA status | Within target, exceeded, pending or unavailable |
| Evidence | Review or comment permalink |

## 7. Dependency and Schedule Monitoring

The initial S4-08 dependency analysis identified:

- 42 planned primary tasks.
- 131 prerequisite edges.
- 18 coordination references.
- Zero detected prerequisite cycles.
- 10 predecessor reviews after successor candidate dates.
- 35 same-day review-to-candidate handoffs.
- 10 closure-order risks.

These risk categories overlap.

The longest structural submission dependency chain
contains 14 tasks. This is not a duration-based CPM result.

The schedule requires explicit handoff coordination.

## 8. Initial Risk Register

The following entries are potential planning risks,
not confirmed technical blockers.

| ID | Risk | Coordination owner | Next action | Status |
| --- | --- | --- | --- | --- |
| S4-RISK-01 | Incomplete issue registration | Bilgesu / Task owners | Reconcile all 42 tasks | Open |
| S4-RISK-02 | Individual capacity unconfirmed | Bilgesu / Team | Record individual confirmations | Open |
| S4-RISK-03 | Same-day and late dependency handoffs | Bilgesu / Task owners | Agree evidence handoff order | Open |
| S4-RISK-04 | Scope and API decisions pending | Burcu / Ayse | Confirm approved scope and contract | Open |
| S4-RISK-05 | Final release evidence timing | Emre / Beyzanur / Bilgesu | Confirm exact-SHA handoff | Open |
| S4-RISK-06 | Review SLA not yet confirmed | Bilgesu / Team | Confirm working agreement | Open |

Risk status does not establish that a technical failure
or missed deadline has already occurred.

## 9. Impediment and Escalation Log

No confirmed technical blocker is recorded in this
initial snapshot.

This does not establish that all team members are
free of blockers. Individual reports remain pending.

Confirmed impediments will be recorded using:

| Field | Description |
| --- | --- |
| Impediment ID | Unique S4-IMP identifier |
| Identified at | Actual identification timestamp |
| Reported at | Actual notification timestamp |
| Reporter | Attributable source |
| Affected tasks | Task and dependency identifiers |
| Impact | Technical or schedule impact |
| Owner | Responsible resolution owner |
| Escalated at | Actual escalation timestamp |
| Next action | Agreed action and deadline |
| Status | Open, resolved, deferred or escalated |
| Evidence | Issue, PR, CI or comment permalink |

### 9.1 Escalation Process

1. Record the reported impediment.
2. Notify the responsible owner and relevant reviewer.
3. Assess affected dependencies and delivery checkpoints.
4. Monitor the two-hour notification expectation.
5. Record corrective actions and target dates.
6. Coordinate replanning after 24 hours of task delay.
7. Escalate critical delivery risks to the Product Owner
   and Technical Lead.
8. Verify resolution evidence before closing the entry.

Potential risks and reported blockers are maintained
as separate categories.

## 10. PR and Integration Monitoring

The monitoring process covers:

- Small and independently reviewable pull requests.
- Maximum two stacked PR dependency levels as a target.
- Current develop compatibility before merge.
- Successful applicable CI checks.
- Independent reviewer approval.
- OpenAPI-first contract changes.
- Shared documentation and README coordination.
- Traceability between implementation and acceptance evidence.
- Reverification when the tested revision changes.

PR size is assessed in context. No arbitrary numerical
line limit is treated as an approved team policy.

Draft PRs must not be represented as accepted deliverables.

## 11. Shared File Coordination

| Shared area | Coordination owner |
| --- | --- |
| Requirements and backlog | Burcu |
| Sprint coordination documentation | Bilgesu |
| API contracts and architecture | Ayse |
| QA plans and test evidence | Beyzanur |
| README, Docker, CI and release | Emre |
| Frontend and integration documentation | Tugce |

Potential overlapping edits will be coordinated before
merge. Existing valid contributions must be preserved.

## 12. Quality and CI Monitoring

For applicable technical pull requests, record:

- PR identifier and tested commit SHA.
- CI workflow and check names.
- Pending, successful or failed outcomes.
- Unit-only coverage evidence.
- Integration and E2E test results.
- SonarQube analysis where applicable.
- Relevant findings and corrective actions.
- Independent review decision.

Missing verification evidence is not a PASS result.

Technical verification remains the responsibility of
the assigned implementation and QA owners.

## 13. Delivery Checkpoints

All times are Türkiye time.

| Checkpoint | Target |
| --- | --- |
| Initial task registration | 15 December, 18:00 |
| Kickoff and capacity confirmation | 15 December, 20:00 |
| Scope freeze | 16 December |
| Intermediate actual-stack review | 20 December, 20:00 |
| Feature freeze | 23 December, 20:00 |
| Release candidate verification | 24 December |
| Product acceptance and rehearsal | 25 December |
| Final technical evidence | 26 December, 12:00 |
| Final consistency audit | 26 December, 15:00 |
| Product Owner authorization | 26 December, 18:00 |
| Internal Teams submission | 26 December, 20:00 |
| Official submission deadline | 27 December, 23:59 |

Actual checkpoint results and exceptions will be recorded
only after verification.

## 14. Issue Closure Audit

Before marking a primary task complete, verify:

- All applicable acceptance criteria are satisfied.
- Implementation and documentation evidence are linked.
- Required CI and verification results are available.
- Independent approval has been obtained.
- Related deliverables are integrated as required.
- Remaining limitations are explicitly documented.
- Issue and project board status are consistent.

PR cards must not be counted as additional primary tasks.

## 15. Verification and Approval Status

- Initial progress snapshot: documented.
- Initial open PR register: documented.
- Review SLA monitoring framework: prepared.
- Initial schedule risk register: documented.
- Impediment and escalation structure: prepared.
- Daily sprint monitoring: pending.
- Review SLA measurements: pending.
- Team agreement confirmation: pending.
- Final reconciliation: pending.
- Independent reviewer approval: pending.

S4-10 remains In Progress throughout the Final Sprint.
