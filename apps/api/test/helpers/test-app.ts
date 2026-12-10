import type { EmployeeCreateInput } from '@ed/shared';
import { pino } from 'pino';
import supertest from 'supertest';
import { createApp, type AppDependencies } from '../../src/app';
import { createPrismaClient, type PrismaClient } from '../../src/db/prisma';

export const DEPARTMENTS = { engineering: 1, finance: 2, sales: 3 } as const;

/** A real app wired to the test database, with logging silenced. */
export function createTestContext(options: Omit<AppDependencies, 'prisma' | 'logger'> = {}) {
  const prisma = createPrismaClient(process.env.DATABASE_URL!);
  const app = createApp({ prisma, logger: pino({ level: 'silent' }), ...options });
  return { prisma, api: () => supertest(app) };
}

/** Empties all tables and recreates three departments with predictable ids (1, 2, 3). */
export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  // TRUNCATE skips the audit table's append-only trigger, which guards against UPDATE/DELETE.
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE employee_events, employees, departments RESTART IDENTITY CASCADE',
  );
  await prisma.department.createMany({
    data: [{ name: 'Engineering' }, { name: 'Finance' }, { name: 'Sales' }],
  });
}

export function employeeInput(overrides: Partial<EmployeeCreateInput> = {}): EmployeeCreateInput {
  return {
    employeeId: 'EMP001',
    firstName: 'Aarav',
    lastName: 'Sharma',
    email: 'aarav@example.com',
    departmentId: DEPARTMENTS.engineering,
    dateOfJoining: '2025-04-15',
    status: 'ACTIVE',
    ...overrides,
  };
}
