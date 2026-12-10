import { createApp } from './app';
import { loadEnv } from './config/env';
import { createPrismaClient } from './db/prisma';
import { createLogger } from './lib/logger';
import { shutdownTracing } from './lib/telemetry';

const env = loadEnv();
const logger = createLogger(env);
const prisma = createPrismaClient(env.DATABASE_URL);
const app = createApp({
  prisma,
  logger,
  corsOrigins: env.CORS_ORIGINS,
  trustProxy: env.TRUST_PROXY,
  rateLimit: env.RATE_LIMIT_ENABLED
    ? {
        windowMs: env.RATE_LIMIT_WINDOW_MS,
        max: env.RATE_LIMIT_MAX,
        writeMax: env.RATE_LIMIT_WRITE_MAX,
      }
    : undefined,
});

const server = app.listen(env.PORT, () => {
  logger.info(`API listening on http://localhost:${env.PORT} (docs at /api/docs)`);
});

/** Stop accepting connections, let in-flight requests finish, then close the DB pool and flush traces. */
function shutdown(signal: NodeJS.Signals) {
  logger.info({ signal }, 'Shutting down');
  const forceExit = setTimeout(() => process.exit(1), 10_000).unref();
  server.close(async () => {
    await prisma.$disconnect();
    await shutdownTracing();
    clearTimeout(forceExit);
    process.exit(0);
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
