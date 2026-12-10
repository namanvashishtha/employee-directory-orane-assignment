import { EMPLOYEE_SORT_FIELDS, SORT_ORDERS, type Employee, type ProblemDetails } from '@ed/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { toDbDate } from '../../src/lib/db-date';
import { createTestContext, DEPARTMENTS, resetDatabase } from '../helpers/test-app';

const { prisma, api } = createTestContext();
const BASE = '/api/v1/employees';

const FIRST = ['Aarav', 'Priya', 'Rohan', 'Meera'];
const LAST = ['Sharma', 'Patel'];
const DEPARTMENT_IDS = Object.values(DEPARTMENTS);

/**
 * 30 employees with plenty of ties: only 8 distinct names, 3 departments, 2 statuses and
 * 5 joining dates. Keyset paging is only correct if the id tie-breaker works.
 */
beforeAll(async () => {
  await resetDatabase(prisma);
  await prisma.employee.createMany({
    data: Array.from({ length: 30 }, (_, i) => {
      const status = i % 3 === 0 ? ('INACTIVE' as const) : ('ACTIVE' as const);
      return {
        employeeId: `EMP${String(i + 1).padStart(3, '0')}`,
        firstName: FIRST[i % FIRST.length]!,
        lastName: LAST[i % LAST.length]!,
        email: `person${i + 1}@example.com`,
        departmentId: DEPARTMENT_IDS[i % DEPARTMENT_IDS.length]!,
        dateOfJoining: toDbDate(`202${i % 5}-03-01`),
        status,
        deactivatedAt: status === 'INACTIVE' ? new Date('2025-06-30T10:00:00Z') : null,
      };
    }),
  });
});
afterAll(() => prisma.$disconnect());

const ids = (body: { data: Employee[] }) => body.data.map((e) => e.employeeId);
const fieldsOf = (body: ProblemDetails) =>
  Object.fromEntries((body.errors ?? []).map((e) => [e.field, e.message]));

/** Follows `meta.nextCursor` from the first (offset) page to the end. */
async function walkWithCursor(query: Record<string, string | number>) {
  const first = await api()
    .get(BASE)
    .query({ ...query, pageSize: 4 })
    .expect(200);
  const seen = ids(first.body);
  let cursor: string | null = first.body.meta.nextCursor;
  for (let pages = 0; cursor; pages++) {
    if (pages > 20) throw new Error('cursor paging did not terminate');
    const res = await api()
      .get(BASE)
      .query({ ...query, pageSize: 4, cursor })
      .expect(200);
    expect(res.body.meta).toEqual({ pageSize: 4, nextCursor: res.body.meta.nextCursor });
    seen.push(...ids(res.body));
    cursor = res.body.meta.nextCursor;
  }
  return seen;
}

describe('keyset (cursor) pagination', () => {
  const combinations = EMPLOYEE_SORT_FIELDS.flatMap((sort) =>
    SORT_ORDERS.map((order) => [sort, order] as const),
  );

  it.each(combinations)(
    'walks sort=%s order=%s in exactly the order of the full list',
    async (sort, order) => {
      const everyone = await api().get(BASE).query({ sort, order, pageSize: 100 }).expect(200);
      expect(await walkWithCursor({ sort, order })).toEqual(ids(everyone.body));
    },
  );

  it('combines with search and filters', async () => {
    const query = { search: 'sharma', status: 'ACTIVE', departmentId: DEPARTMENTS.finance };
    const everyone = await api()
      .get(BASE)
      .query({ ...query, pageSize: 100 })
      .expect(200);
    expect(everyone.body.data.length).toBeGreaterThan(0);
    expect(await walkWithCursor(query)).toEqual(ids(everyone.body));
  });

  it('stays put when rows are added before the cursor (OFFSET would shift by one)', async () => {
    const first = await api().get(BASE).query({ pageSize: 4 }).expect(200);
    const expectedNext = await api().get(BASE).query({ pageSize: 4, page: 2 }).expect(200);

    const early = await prisma.employee.create({
      data: {
        employeeId: 'EMP999',
        firstName: 'Aadya',
        lastName: 'Agarwal',
        email: 'aadya@example.com',
        departmentId: DEPARTMENTS.sales,
        dateOfJoining: toDbDate('2025-01-01'),
      },
    });
    try {
      const next = await api()
        .get(BASE)
        .query({ pageSize: 4, cursor: first.body.meta.nextCursor })
        .expect(200);
      expect(ids(next.body)).toEqual(ids(expectedNext.body));
    } finally {
      await prisma.employee.delete({ where: { id: early.id } });
    }
  });

  it('rejects a cursor that is malformed, made for another sort, or combined with page', async () => {
    const first = await api().get(BASE).query({ pageSize: 4 }).expect(200);
    const cursor = first.body.meta.nextCursor as string;

    const garbage = await api().get(BASE).query({ cursor: 'not-a-cursor' }).expect(400);
    expect(Object.keys(fieldsOf(garbage.body))).toEqual(['cursor']);

    const otherSort = await api().get(BASE).query({ cursor, sort: 'email' }).expect(400);
    expect(Object.keys(fieldsOf(otherSort.body))).toEqual(['cursor']);

    const withPage = await api().get(BASE).query({ cursor, page: 2 }).expect(400);
    expect(fieldsOf(withPage.body)).toEqual({ page: 'page cannot be combined with cursor' });
  });
});

describe('trigram search indexes', () => {
  it('serve the ILIKE search on every searched column', async () => {
    // The exact shape Prisma generates for `contains` + `mode: 'insensitive'`. Sequential
    // scans are disabled so the planner shows whether the indexes *can* serve the query
    // (on a table this small it would otherwise just scan).
    const plan = await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET LOCAL enable_seqscan = off');
      return tx.$queryRawUnsafe<Array<{ 'QUERY PLAN': string }>>(
        `EXPLAIN SELECT id FROM employees
          WHERE first_name ILIKE ('%' || 'harm' || '%') OR last_name ILIKE ('%' || 'harm' || '%')
             OR email ILIKE ('%' || 'harm' || '%') OR employee_id ILIKE ('%' || 'harm' || '%')`,
      );
    });
    const text = plan.map((row) => row['QUERY PLAN']).join('\n');

    for (const index of [
      'employees_first_name_trgm_idx',
      'employees_last_name_trgm_idx',
      'employees_email_trgm_idx',
      'employees_employee_id_trgm_idx',
    ]) {
      expect(text).toContain(`Bitmap Index Scan on ${index}`);
    }
  });
});
