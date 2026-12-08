import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

// Prisma 7 no longer reads .env automatically; load it for local development (Docker/CI set real env vars).
if (existsSync('.env')) process.loadEnvFile('.env');

const databaseUrl = process.env.DATABASE_URL;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  // `prisma generate` (run on install) does not need a database, so the URL is optional here.
  ...(databaseUrl ? { datasource: { url: databaseUrl } } : {}),
});
