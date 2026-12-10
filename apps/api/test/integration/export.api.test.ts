import type { Employee } from '@ed/shared';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { toDbDate } from '../../src/lib/db-date';
import { EXPORT_BATCH_SIZE } from '../../src/modules/employees/employee.service';
import { createTestContext, DEPARTMENTS, employeeInput, resetDatabase } from '../helpers/test-app';

const { prisma, api } = createTestContext();
const EXPORT = '/api/v1/employees/export';
const HEADER =
  'Employee ID,First name,Last name,Email,Department,Date of joining,Status,Deactivated at,Created at,Updated at';

beforeEach(() => resetDatabase(prisma));
afterAll(() => prisma.$disconnect());

async function createEmployee(overrides: Parameters<typeof employeeInput>[0] = {}) {
  const res = await api().post('/api/v1/employees').send(employeeInput(overrides)).expect(201);
  return res.body.data as Employee;
}

/** The body as lines, after checking the BOM; the trailing CRLF leaves no empty line. */
function linesOf(text: string): string[] {
  expect(text.startsWith('﻿')).toBe(true);
  expect(text.endsWith('\r\n')).toBe(true);
  return text.slice(1, -2).split('\r\n');
}

describe('GET /employees/export (CSV)', () => {
  it('downloads the employees the list shows, with its filters and order', async () => {
    const aarav = await createEmployee();
    await createEmployee({
      employeeId: 'EMP002',
      firstName: 'Priya',
      lastName: 'Patel',
      email: 'priya@example.com',
      departmentId: DEPARTMENTS.finance,
    });
    await createEmployee({
      employeeId: 'EMP003',
      firstName: 'Rohan',
      lastName: 'Mehta',
      email: 'rohan@example.com',
      status: 'INACTIVE',
    });

    const res = await api()
      .get(EXPORT)
      .query({ status: 'ACTIVE', sort: 'name', order: 'desc' })
      .expect(200);

    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename=employees-\d{4}-\d{2}-\d{2}\.csv$/,
    );
    expect(res.headers['cache-control']).toBe('no-store');

    const [header, ...rows] = linesOf(res.text);
    expect(header).toBe(HEADER);
    expect(rows).toEqual([
      expect.stringMatching(/^EMP002,Priya,Patel,priya@example.com,Finance,2025-04-15,Active,,/),
      `EMP001,Aarav,Sharma,aarav@example.com,Engineering,2025-04-15,Active,,${aarav.createdAt},${aarav.updatedAt}`,
    ]);
  });

  it('quotes awkward values and neutralises spreadsheet formulas (CSV injection)', async () => {
    await createEmployee({ firstName: '=HYPERLINK("http://evil.example")', lastName: 'Doe, Jr' });

    const [, row] = linesOf((await api().get(EXPORT).expect(200)).text);
    expect(row).toMatch(/^EMP001,"'=HYPERLINK\(""http:\/\/evil\.example""\)","Doe, Jr",/);
  });

  it('streams large directories in keyset batches, every row exactly once', async () => {
    const count = EXPORT_BATCH_SIZE * 2 + 37;
    await prisma.employee.createMany({
      data: Array.from({ length: count }, (_, i) => ({
        employeeId: `EMP${String(i + 1).padStart(5, '0')}`,
        // Two names only: ordering by name is decided by the id tie-breaker across batches.
        firstName: i % 2 ? 'Priya' : 'Aarav',
        lastName: 'Sharma',
        email: `bulk${i + 1}@example.com`,
        departmentId: DEPARTMENTS.engineering,
        dateOfJoining: toDbDate('2024-01-01'),
      })),
    });

    const [, ...rows] = linesOf((await api().get(EXPORT).expect(200)).text);
    const exported = rows.map((row) => row.split(',')[0]);
    expect(exported).toHaveLength(count);
    expect(new Set(exported).size).toBe(count);

    const firstPage = await api().get('/api/v1/employees').query({ pageSize: 100 }).expect(200);
    expect(exported.slice(0, 100)).toEqual(firstPage.body.data.map((e: Employee) => e.employeeId));
  });

  it('returns just the header when nothing matches', async () => {
    await createEmployee();
    const res = await api().get(EXPORT).query({ search: 'nobody' }).expect(200);
    expect(linesOf(res.text)).toEqual([HEADER]);
  });

  it('validates its query like the list does', async () => {
    const res = await api().get(EXPORT).query({ sort: 'password' }).expect(400);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.body.code).toBe('VALIDATION_FAILED');
  });
});
