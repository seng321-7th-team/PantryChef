# PantryChef - Final Manager and Staff Form Quality

**Task:** S4-03 (#269)
**Owner:** Burcu Ucuk
**Reviewer:** Tugce Cevik
**Version:** 0.1 - Review candidate
**Date:** 17 December 2026
**Approved scope:** #265 / PR #304
**API contract:** 0.5.0 / PR #305
**Integration coordination:** S4-16 (#283), S4-38 (#258)

## 1. Scope and Responsibilities

S4-03 provides reusable Staff form validation, restricted
update-payload construction, error handling and improvements
to existing Manager form feedback.

The real Staff screen and API integration remain under S4-38.
Backend authorization, transactional validation and persistence
remain authoritative under S4-16.

Account creation, role changes, name changes, password
management and physical deletion are excluded.

## 2. Staff Form Acceptance Rules

| Rule | Expected behavior | Verification |
| --- | --- | --- |
| S4-FQ-01 | Only Managers may initiate Staff updates | Unit test; runtime authorization under S4-38 and QA |
| S4-FQ-02 | Updates contain only changed active and permissions fields | Unit test |
| S4-FQ-03 | Unchanged values do not produce an update payload | Unit test |
| S4-FQ-04 | Manager self-deactivation is rejected | Unit test and backend enforcement |
| S4-FQ-05 | At least one active Manager remains, including concurrent requests | Backend authoritative; conflict feedback unit-tested |
| S4-FQ-06 | ORDER_LATE_CANCEL is assignable only to Waiters | Unit test and backend enforcement |
| S4-FQ-07 | Grant sends the complete permission list; revoke sends an empty list | Unit test |
| S4-FQ-08 | Invalid and rejected operations show applicable feedback | Unit test |
| S4-FQ-09 | Uncertain outcomes require authoritative account readback | Unit test; screen integration pending |
| S4-FQ-10 | Forms support keyboard access and accessible error feedback | Staff screen verification under S4-38 |

A paginated Staff list must not be treated as the authoritative
active Manager count. Concurrent protection remains server-side.

## 3. Shared Staff Form Integration

Module:
[staffForm.ts](../../frontend/src/features/manager/staffForm.ts)

| Function | Integration responsibility |
| --- | --- |
| staffFormValues | Initialize the form from authoritative account details |
| validateStaffForm | Validate the current actor, target and proposed values |
| buildStaffUpdate | Build a restricted payload or identify invalid/unchanged values |
| describeStaffFailure | Map server errors to fields, notices and reload requests |

The S4-38 screen should:

- Use the logged-in account as the current actor.
- Use authoritative Staff details as the target.
- Submit only a successful buildStaffUpdate result.
- Prevent repeated submission while a request is pending.
- Hide the permission control for non-Waiters.
- Associate field errors with their controls using aria-describedby.
- Set aria-invalid for invalid controls.
- Move focus to the first invalid field when appropriate.
- Announce form-level errors through an accessible alert.
- Preserve entered values after rejected requests.
- Read authoritative account state after uncertain updates.
- Avoid displaying unconfirmed success.
- Handle session expiration through the shared API client.

Client-side validation is a usability mechanism, not
an authorization boundary.

## 4. Existing Manager Form Rules

| Form | Preserved validation and feedback |
| --- | --- |
| Ingredient create/edit | Required name, code-point length, valid unit, nonnegative threshold, duplicate and resource-in-use feedback |
| Stock adjustment | Valid ingredient identifier, nonzero quantity, allowed reason, note constraints and stock conflict handling |
| Menu item create/edit | Required name, price constraints, description length and API field errors |
| Recipe create/edit | Valid ingredient references, positive quantities, nonduplicate lines and recipe-level feedback |

The backend remains authoritative for unique names, current
stock, ingredient availability, authorization and transactions.

## 5. Uncertain Outcome Improvements

Ingredient, menu item and recipe forms previously used messages
that implied a requested data refresh had already succeeded.

The revised notices distinguish:

- An update that may have succeeded.
- A requested refresh.
- A result that has actually been verified.

The user is instructed to inspect current server data before
retrying an uncertain operation.

## 6. Verification Evidence

Local development baseline: c9472a1.

| Test group | Result |
| --- | --- |
| Initial Manager regression suite | 394/394 PASS |
| Added Staff validation and error-handling tests | 24/24 PASS |
| Added uncertain-outcome regression tests | 6/6 PASS |
| Updated Manager test suite | 424/424 PASS |
| TypeScript typecheck | PASS |
| Full frontend test suite | 1109/1109 PASS across 58 files |
| ESLint | PASS |
| Production build | PASS |
| Whitespace validation | PASS |

Environment: Windows PowerShell, Node.js 26.14.0,
npm 11.21.3, Vitest 5.1.1.

The results concern local frontend unit and component tests.
They do not constitute real-browser Final acceptance,
Staff API integration verification or backend security acceptance.

## 7. Handoff and Completion Conditions

S4-03 provides the shared implementation and validation rules
for S4-38. Tuğçe integrates them into the real Staff screen
and verifies responsive, keyboard and accessible error behavior.

Runtime authorization, concurrent account protection,
audit evidence and actual UI/API integration must be verified
through the corresponding implementation and QA tasks.

Applicable CI, independent S4-03 review and supporting
integration coordination remain pending.

No Final product acceptance is claimed.
