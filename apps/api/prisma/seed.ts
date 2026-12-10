/**
 * Seeds departments and sample employees.
 *
 * Idempotent (keyed on unique business values, existing rows are left alone), so it is
 * safe to run on every deploy: it fills an empty database and never overwrites changes made
 * through the app. Each employee it creates gets a CREATED audit event, in the same
 * transaction, like one created through the API.
 */
import { loadEnv } from '../src/config/env';
import { createPrismaClient } from '../src/db/prisma';
import { toDbDate } from '../src/lib/db-date';
import { creationChanges } from '../src/modules/employees/employee-audit';
import { SEED_DEPARTMENTS, SEED_EMPLOYEES } from './seed-data';

const SEED_ACTOR = 'system:seed';

async function main() {
  const env = loadEnv();
  const prisma = createPrismaClient(env.DATABASE_URL);

  try {
    const departmentIds = new Map<string, number>();
    for (const name of SEED_DEPARTMENTS) {
      const department = await prisma.department.upsert({
        where: { name },
        update: {},
        create: { name },
      });
      departmentIds.set(name, department.id);
    }

    // Deactivated seed employees get a plausible deactivation timestamp (CHECK requires one).
    const deactivatedAt = new Date('2025-06-30T10:00:00.000Z');
    for (const { department, dateOfJoining, ...employee } of SEED_EMPLOYEES) {
      const exists = await prisma.employee.findUnique({
        where: { employeeId: employee.employeeId },
        select: { id: true },
      });
      if (exists) continue;

      await prisma.$transaction(async (tx) => {
        const created = await tx.employee.create({
          data: {
            ...employee,
            departmentId: departmentIds.get(department)!,
            dateOfJoining: toDbDate(dateOfJoining),
            deactivatedAt: employee.status === 'INACTIVE' ? deactivatedAt : null,
          },
        });
        await tx.employeeEvent.create({
          data: {
            employeeRecordId: created.id,
            type: 'CREATED',
            actor: SEED_ACTOR,
            changes: creationChanges({ ...employee, department, dateOfJoining }),
          },
        });
      });
    }

    const [departments, employees, inactive] = await Promise.all([
      prisma.department.count(),
      prisma.employee.count(),
      prisma.employee.count({ where: { status: 'INACTIVE' } }),
    ]);
    console.log(
      `Seed complete: ${departments} departments, ${employees} employees (${inactive} inactive).`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
