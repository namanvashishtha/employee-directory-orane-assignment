/**
 * Deploy step: apply pending database migrations (and, if SEED=true, the sample data), then exit.
 *
 * It runs once per deploy as a job of its own: the `migrate` service in docker-compose.yml,
 * a Kubernetes Job or pre-deploy hook elsewhere. It never runs inside the API, so several
 * API replicas never race to migrate, the API needs no DDL rights, and a failed migration
 * stops the rollout before any new code serves traffic.
 *
 * Configuration is read exactly like the API's (including *_FILE secrets), then handed to
 * the Prisma CLI as a plain DATABASE_URL.
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadEnv, SECRET_SETTINGS } from './config/env';

const env = loadEnv();

// Child processes get the resolved URL only, not the settings it was built from.
const childEnv: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: env.DATABASE_URL };
for (const name of SECRET_SETTINGS) {
  if (name !== 'DATABASE_URL') delete childEnv[name];
  delete childEnv[`${name}_FILE`];
}

const runNode = (script: string, args: string[] = []) =>
  execFileSync(process.execPath, [script, ...args], { stdio: 'inherit', env: childEnv });

console.log('Applying database migrations...');
runNode(fileURLToPath(import.meta.resolve('prisma/build/index.js')), ['migrate', 'deploy']);

if (process.env.SEED === 'true') {
  console.log('Seeding sample data (safe to repeat)...');
  runNode(fileURLToPath(new URL('./seed.js', import.meta.url)));
}
