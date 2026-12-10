import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { Router, type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import type { PrismaClient } from './db/prisma';
import { openApiDocument } from './docs/openapi';
import type { Logger } from './lib/logger';
import { createMetrics, type Metrics } from './lib/metrics';
import { setSpanAttribute } from './lib/telemetry';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import { rateLimiters, type RateLimitConfig } from './middleware/rate-limit';
import { DepartmentRepository } from './modules/departments/department.repository';
import { departmentRouter } from './modules/departments/department.routes';
import { createEmployeeController } from './modules/employees/employee.controller';
import { EmployeeRepository } from './modules/employees/employee.repository';
import { employeeRouter } from './modules/employees/employee.routes';
import { EmployeeService } from './modules/employees/employee.service';

export interface AppDependencies {
  prisma: PrismaClient;
  logger: Logger;
  corsOrigins?: string[];
  /** Express `trust proxy`: which proxies may report the client address (X-Forwarded-For). */
  trustProxy?: boolean | number | string;
  /** Per-client rate limits for /api/v1; off when omitted (tests). */
  rateLimit?: RateLimitConfig;
  metrics?: Metrics;
}

/**
 * Builds the Express app without starting a server, so tests can drive it with
 * supertest. Dependencies are wired by hand here (composition root): no DI framework needed.
 */
export function createApp({
  prisma,
  logger,
  corsOrigins = [],
  trustProxy = false,
  rateLimit,
  metrics = createMetrics(),
}: AppDependencies): Express {
  const departments = new DepartmentRepository(prisma);
  const employees = new EmployeeService(new EmployeeRepository(prisma), departments);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);

  app.use(metrics.middleware);
  app.use(
    pinoHttp({
      logger,
      // Reuse an incoming request id (e.g. from a proxy) or create one; echo it back, tag the
      // trace with it, and store it with audit events, so one id finds everything.
      genReqId: (req, res) => {
        const incoming = req.headers['x-request-id'];
        const id =
          typeof incoming === 'string' && /^[\w-]{1,128}$/.test(incoming) ? incoming : randomUUID();
        res.setHeader('x-request-id', id);
        setSpanAttribute('http.request.id', id);
        return id;
      },
      customLogLevel: (_req, res, err) =>
        err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
      autoLogging: { ignore: (req) => req.url === '/api/health' || req.url === '/metrics' },
      // Keep request logs short: who called what, and how it ended.
      serializers: {
        req: (req: { id: unknown; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          url: req.url,
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
    }),
  );
  // The app is served over plain HTTP locally, so don't force browsers onto HTTPS.
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } }));
  if (corsOrigins.length > 0) app.use(cors({ origin: corsOrigins }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ok', database: 'up' });
    } catch {
      res.status(503).json({ status: 'error', database: 'down' });
    }
  });

  // Prometheus scrape endpoint. Not under /api, so the public proxy never exposes it.
  app.get('/metrics', metrics.handler);

  app.get('/api/openapi.json', (_req, res) => {
    res.json(openApiDocument);
  });
  app.use(
    '/api/docs',
    swaggerUi.serve,
    swaggerUi.setup(openApiDocument, { customSiteTitle: 'Employee Directory API' }),
  );

  const v1 = Router();
  if (rateLimit) v1.use(rateLimiters(rateLimit));
  v1.use('/employees', employeeRouter(createEmployeeController(employees)));
  v1.use('/departments', departmentRouter(departments));
  app.use('/api/v1', v1);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
