/**
 * Seeds departments and sample employees.
 *
 * Idempotent (upserts keyed on unique business values, `update: {}`), so it is safe
 * to run on every container start: it fills an empty database and never overwrites
 * changes made through the app.
 */
import { loadEnv } from '../src/config/env';
import { createPrismaClient } from '../src/db/prisma';
import { toDbDate } from '../src/lib/db-date';
import { SEED_DEPARTMENTS, SEED_EMPLOYEES } from './seed-data';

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
      await prisma.employee.upsert({
        where: { employeeId: employee.employeeId },
        update: {},
        create: {
          ...employee,
          departmentId: departmentIds.get(department)!,
          dateOfJoining: toDbDate(dateOfJoining),
          deactivatedAt: employee.status === 'INACTIVE' ? deactivatedAt : null,
        },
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
