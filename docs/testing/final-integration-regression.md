# Final PostgreSQL integration regression

[S4-23 / #298](https://github.com/seng321-7th-team/PantryChef/issues/298) evidence for the first implementation slice. Scenario IDs follow the [Final acceptance matrix candidate in #318](https://github.com/seng321-7th-team/PantryChef/pull/318).

| Scenario | Automated check | Execution |
| --- | --- | --- |
| A05 | Two reads of the same three inventory pages plus an empty fourth page. Verify stable ordering, 52 qualifying IDs without duplicates or omissions, and the same global pagination metadata on every page. | NOT RUN |
| A06 | Verify the full Manager alert list with 51 below-threshold ingredients and one exactly at the threshold after reservation. Exclude above-threshold and inactive controls and verify the inactive inventory filter. Browser behavior remains separate. | NOT RUN |

The suite uses the existing PostgreSQL schema-per-run helpers and creates its own fixtures. It can run independently or alongside the other integration suites. Existing order atomicity, retry and retention tests remain in their original suites.

## Reproduce against PostgreSQL

Use a disposable PostgreSQL 18 database with a role that can create schemas. Set `TEST_DATABASE_URL` to its connection string in the shell before running these commands from the repository root. Install the backend dependencies from its lockfile before testing.

```bash
cd backend
: "${TEST_DATABASE_URL:?Set TEST_DATABASE_URL to a disposable PostgreSQL database}"
npm test -- --runInBand --runTestsByPath test/integration/inventory-low-stock.integration.spec.ts
npm test -- --roots=test/integration
```

Run the focused command again to check isolation across independent runs. Record the tested SHA, command, run ID or environment, duration and passed, failed and skipped counts. Without `TEST_DATABASE_URL`, database suites skip and provide no execution evidence.

The implementation checkout did not have reachable PostgreSQL or the backend test dependencies. No Jest execution or JUnit evidence is recorded. [PR #315](https://github.com/seng321-7th-team/PantryChef/pull/315) remains separate from this change.
