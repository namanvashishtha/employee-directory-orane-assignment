import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { Router, type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import type { PrismaClient } from './db/prisma';
import { openApiDocument } from './docs/openapi';
import type { Logger } from './lib/logger';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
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
}

/**
 * Builds the Express app without starting a server, so tests can drive it with
 * supertest. Dependencies are wired by hand here (composition root): no DI framework needed.
 */
export function createApp({ prisma, logger, corsOrigins = [] }: AppDependencies): Express {
  const departments = new DepartmentRepository(prisma);
  const employees = new EmployeeService(new EmployeeRepository(prisma), departments);

  const app = express();
  app.disable('x-powered-by');

  app.use(
    pinoHttp({
      logger,
      // Reuse an incoming request id (e.g. from a proxy) or create one; echo it back for tracing.
      genReqId: (req, res) => {
        const incoming = req.headers['x-request-id'];
        const id =
          typeof incoming === 'string' && /^[\w-]{1,128}$/.test(incoming) ? incoming : randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },
      customLogLevel: (_req, res, err) =>
        err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
      autoLogging: { ignore: (req) => req.url === '/api/health' },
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

  app.get('/api/openapi.json', (_req, res) => {
    res.json(openApiDocument);
  });
  app.use(
    '/api/docs',
    swaggerUi.serve,
    swaggerUi.setup(openApiDocument, { customSiteTitle: 'Employee Directory API' }),
  );

  const v1 = Router();
  v1.use('/employees', employeeRouter(createEmployeeController(employees)));
  v1.use('/departments', departmentRouter(departments));
  app.use('/api/v1', v1);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
