import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));

/**
 * Integration tests run against their own database: TEST_DATABASE_URL if set,
 * otherwise the DATABASE_URL server with the database `employee_directory_test`.
 * As a safety net, the database name must end in `_test` because tests wipe it.
 */
export function testDatabaseUrl(): string {
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const explicit = process.env.TEST_DATABASE_URL;
  const base = explicit ?? process.env.DATABASE_URL;
  if (!base) {
    throw new Error(
      'Set TEST_DATABASE_URL or DATABASE_URL (see apps/api/.env.example) to run integration tests.',
    );
  }

  const url = new URL(base);
  if (!explicit) url.pathname = '/employee_directory_test';

  const name = url.pathname.slice(1);
  if (!/^[a-z0-9_]+_test$/.test(name)) {
    throw new Error(
      `Refusing to run integration tests against database "${name}": its name must end in "_test".`,
    );
  }
  return url.toString();
}
