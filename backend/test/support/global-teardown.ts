import { Client } from 'pg';
import { testRunSchemaPattern } from './test-run';

/**
 * Jest globalTeardown: drops the schemas this run's database suites created. It runs once,
 * after every suite has finished, so no schema is dropped while another suite is still reading
 * the catalog (the Kysely Migrator in initial-schema.integration.spec.ts reads the table list of
 * the whole database).
 */
export default async function globalTeardown(): Promise<void> {
  const url = process.env.TEST_DATABASE_URL;
  const run = process.env.PANTRYCHEF_TEST_RUN;
  if (url === undefined || run === undefined) {
    return;
  }
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query<{ nspname: string }>(
      'SELECT nspname FROM pg_namespace WHERE nspname LIKE $1',
      [testRunSchemaPattern(run)],
    );
    for (const { nspname } of rows) {
      await client.query(`DROP SCHEMA IF EXISTS "${nspname.replace(/"/g, '""')}" CASCADE`);
    }
  } finally {
    await client.end();
  }
}
