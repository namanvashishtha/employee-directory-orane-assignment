import type { Employee, ProblemDetails } from '@ed/shared';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { mapPrismaError } from '../../src/errors/prisma-error-mapper';
import { toDbDate } from '../../src/lib/db-date';
import { createTestContext, DEPARTMENTS, employeeInput, resetDatabase } from '../helpers/test-app';

const { prisma, api } = createTestContext();
const BASE = '/api/v1/employees';

beforeEach(() => resetDatabase(prisma));
afterAll(() => prisma.$disconnect());

async function createEmployee(
  overrides: Parameters<typeof employeeInput>[0] = {},
): Promise<Employee> {
  const res = await api().post(BASE).send(employeeInput(overrides)).expect(201);
  return res.body.data as Employee;
}

const fieldsOf = (body: ProblemDetails) =>
  Object.fromEntries((body.errors ?? []).map((e) => [e.field, e.message]));

describe('POST /employees (create)', () => {
  it('creates an employee, normalises input and returns 201 with a Location header', async () => {
    const res = await api()
      .post(BASE)
      .send(employeeInput({ employeeId: ' emp042 ', email: '  Aarav.Sharma@Example.COM ' }))
      .expect(201);

    const employee = res.body.data as Employee;
    expect(res.headers.location).toBe(`${BASE}/${employee.id}`);
    expect(employee).toMatchObject({
      employeeId: 'EMP042',
      email: 'aarav.sharma@example.com',
      fullName: 'Aarav Sharma',
      department: { id: DEPARTMENTS.engineering, name: 'Engineering' },
      dateOfJoining: '2025-04-15',
      status: 'ACTIVE',
      deactivatedAt: null,
      version: 1,
    });

    const stored = await api().get(`${BASE}/${employee.id}`).expect(200);
    expect(stored.body.data).toEqual(employee);
  });

  it('returns 400 Problem Details listing every invalid field', async () => {
    const res = await api()
      .post(BASE)
      .send({ email: 'not-an-email', dateOfJoining: '2025-02-30' })
      .expect(400);

    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.body).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
    expect(fieldsOf(res.body)).toEqual({
      employeeId: 'Employee ID is required',
      firstName: 'First name is required',
      lastName: 'Last name is required',
      email: 'Enter a valid email address',
      departmentId: 'Department is required',
      dateOfJoining: 'Date of joining must be a valid date (YYYY-MM-DD)',
      status: 'Status is required',
    });
  });

  it('rejects malformed JSON and a missing body with clear messages', async () => {
    const malformed = await api()
      .post(BASE)
      .set('Content-Type', 'application/json')
      .send('{"firstName": ')
      .expect(400);
    expect(malformed.body.code).toBe('MALFORMED_REQUEST');

    const missing = await api().post(BASE).expect(400);
    expect(fieldsOf(missing.body)).toEqual({ _root: 'Request body must be a JSON object' });
  });

  it('rejects a department that does not exist', async () => {
    const res = await api()
      .post(BASE)
      .send(employeeInput({ departmentId: 999 }))
      .expect(400);
    expect(fieldsOf(res.body)).toEqual({ departmentId: 'Department does not exist' });
  });

  it('returns 409 for a duplicate Employee ID (case-insensitive after normalisation)', async () => {
    await createEmployee();
    const res = await api()
      .post(BASE)
      .send(employeeInput({ employeeId: 'emp001', email: 'someone.else@example.com' }))
      .expect(409);
    expect(res.body.code).toBe('DUPLICATE_VALUE');
    expect(fieldsOf(res.body)).toEqual({
      employeeId: 'An employee with this Employee ID already exists',
    });
  });

  it('returns 409 for a duplicate email that differs only in case', async () => {
    await createEmployee();
    const res = await api()
      .post(BASE)
      .send(employeeInput({ employeeId: 'EMP002', email: 'AARAV@Example.com' }))
      .expect(409);
    expect(fieldsOf(res.body)).toEqual({ email: 'An employee with this email already exists' });
  });

  it('reports both duplicates at once', async () => {
    await createEmployee();
    const res = await api().post(BASE).send(employeeInput()).expect(409);
    expect(Object.keys(fieldsOf(res.body)).sort()).toEqual(['email', 'employeeId']);
  });

  it('stays consistent under concurrent duplicate creates (the DB constraint is the guarantee)', async () => {
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => api().post(BASE).send(employeeInput())),
    );

    const statuses = responses.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409, 409, 409]);
    for (const conflict of responses.filter((r) => r.status === 409)) {
      expect(conflict.body.code).toBe('DUPLICATE_VALUE');
      expect(conflict.body.errors.length).toBeGreaterThan(0);
    }
    expect(await prisma.employee.count()).toBe(1);
  });

  it('maps real unique-index violations from PostgreSQL to the right field', async () => {
    await createEmployee();
    const base = {
      firstName: 'X',
      lastName: 'Y',
      departmentId: DEPARTMENTS.engineering,
      dateOfJoining: toDbDate('2025-01-01'),
    };

    // Bypass the service pre-check to hit the database constraint directly.
    const emailClash = await prisma.employee
      .create({ data: { ...base, employeeId: 'EMP777', email: 'aarav@example.com' } })
      .catch((e: unknown) => e);
    expect(mapPrismaError(emailClash)?.errors).toEqual([
      { field: 'email', message: 'An employee with this email already exists' },
    ]);

    const idClash = await prisma.employee
      .create({ data: { ...base, employeeId: 'EMP001', email: 'new@example.com' } })
      .catch((e: unknown) => e);
    expect(mapPrismaError(idClash)?.errors).toEqual([
      { field: 'employeeId', message: 'An employee with this Employee ID already exists' },
    ]);
  });

  it('records a deactivation timestamp when created as INACTIVE', async () => {
    const employee = await createEmployee({ status: 'INACTIVE' });
    expect(employee.deactivatedAt).not.toBeNull();
  });
});

describe('GET /employees (list, search, filter)', () => {
  beforeEach(async () => {
    await createEmployee();
    await createEmployee({
      employeeId: 'EMP002',
      firstName: 'Priya',
      lastName: 'Patel',
      email: 'priya.p@example.com',
      dateOfJoining: '2023-08-01',
    });
    await createEmployee({
      employeeId: 'EMP003',
      firstName: 'Rohan',
      lastName: 'Mehta',
      email: 'rohan@example.com',
      departmentId: DEPARTMENTS.finance,
      status: 'INACTIVE',
      dateOfJoining: '2022-01-10',
    });
    await createEmployee({
      employeeId: 'EMP004',
      firstName: 'Meera',
      lastName: 'Sharma',
      email: 'meera@finance.example.com',
      departmentId: DEPARTMENTS.finance,
      dateOfJoining: '2024-02-19',
    });
    await createEmployee({
      employeeId: 'EMP005',
      firstName: 'Kabir',
      lastName: 'Rao',
      email: 'kabir_rao@example.com',
      departmentId: DEPARTMENTS.sales,
      dateOfJoining: '2021-05-17',
    });
  });

  const ids = (body: { data: Employee[] }) => body.data.map((e) => e.employeeId);

  it('lists everyone sorted by name with pagination metadata', async () => {
    const res = await api().get(BASE).expect(200);
    expect(ids(res.body)).toEqual(['EMP001', 'EMP005', 'EMP004', 'EMP002', 'EMP003']);
    expect(res.body.meta).toEqual({
      page: 1,
      pageSize: 10,
      total: 5,
      totalPages: 1,
      nextCursor: null,
    });
  });

  it('paginates', async () => {
    const res = await api().get(BASE).query({ pageSize: 2, page: 2 }).expect(200);
    expect(ids(res.body)).toEqual(['EMP004', 'EMP002']);
    expect(res.body.meta).toMatchObject({ page: 2, pageSize: 2, total: 5, totalPages: 3 });
    expect(res.body.meta.nextCursor).toEqual(expect.any(String)); // page 3 exists
  });

  it.each([
    ['partial, case-insensitive name', 'SHAR', ['EMP001', 'EMP004']],
    ['full name across columns', 'aarav sharma', ['EMP001']],
    ['email fragment', 'finance.example', ['EMP004']],
    ['employee ID', 'emp003', ['EMP003']],
  ])('searches by %s', async (_label, search, expected) => {
    const res = await api().get(BASE).query({ search }).expect(200);
    expect(ids(res.body)).toEqual(expected);
  });

  it('treats % and _ in search as literal characters, not wildcards', async () => {
    expect(ids((await api().get(BASE).query({ search: '%' })).body)).toEqual([]);
    expect(ids((await api().get(BASE).query({ search: '_' })).body)).toEqual(['EMP005']);
  });

  it('filters by department and status, combined with search', async () => {
    const finance = await api().get(BASE).query({ departmentId: DEPARTMENTS.finance }).expect(200);
    expect(ids(finance.body)).toEqual(['EMP004', 'EMP003']);

    const inactive = await api().get(BASE).query({ status: 'INACTIVE' }).expect(200);
    expect(ids(inactive.body)).toEqual(['EMP003']);

    const combined = await api()
      .get(BASE)
      .query({ departmentId: DEPARTMENTS.finance, status: 'ACTIVE', search: 'sharma' })
      .expect(200);
    expect(ids(combined.body)).toEqual(['EMP004']);
  });

  it('returns an empty page (not an error) when nothing matches', async () => {
    const res = await api().get(BASE).query({ search: 'nobody' }).expect(200);
    expect(res.body).toEqual({
      data: [],
      meta: { page: 1, pageSize: 10, total: 0, totalPages: 0, nextCursor: null },
    });
  });

  it('sorts by whitelisted fields only', async () => {
    const byDate = await api()
      .get(BASE)
      .query({ sort: 'dateOfJoining', order: 'desc' })
      .expect(200);
    expect(ids(byDate.body)).toEqual(['EMP001', 'EMP004', 'EMP002', 'EMP003', 'EMP005']);

    const bad = await api().get(BASE).query({ sort: 'password', pageSize: 500 }).expect(400);
    expect(Object.keys(fieldsOf(bad.body)).sort()).toEqual(['pageSize', 'sort']);
  });
});

describe('GET /employees/:id', () => {
  it('returns 404 for an unknown id and 400 for a non-numeric id', async () => {
    const missing = await api().get(`${BASE}/9999`).expect(404);
    expect(missing.body).toMatchObject({ status: 404, code: 'NOT_FOUND' });

    const invalid = await api().get(`${BASE}/abc`).expect(400);
    expect(fieldsOf(invalid.body)).toEqual({ id: 'id must be a positive integer' });
  });
});

describe('PUT /employees/:id (update)', () => {
  const editable = (e: Employee) => ({
    firstName: e.firstName,
    lastName: e.lastName,
    email: e.email,
    departmentId: e.department.id,
    dateOfJoining: e.dateOfJoining,
    status: e.status,
    version: e.version,
  });

  it('updates editable fields and bumps the version', async () => {
    const employee = await createEmployee();
    const res = await api()
      .put(`${BASE}/${employee.id}`)
      .send({ ...editable(employee), lastName: 'Verma', departmentId: DEPARTMENTS.sales })
      .expect(200);

    expect(res.body.data).toMatchObject({
      employeeId: 'EMP001',
      lastName: 'Verma',
      fullName: 'Aarav Verma',
      department: { id: DEPARTMENTS.sales, name: 'Sales' },
      version: 2,
    });
    const list = await api().get(BASE).query({ search: 'verma' }).expect(200);
    expect(list.body.meta.total).toBe(1);
  });

  it('allows keeping the same email but rejects one used by another employee', async () => {
    const first = await createEmployee();
    const second = await createEmployee({ employeeId: 'EMP002', email: 'priya@example.com' });

    await api().put(`${BASE}/${first.id}`).send(editable(first)).expect(200);

    const res = await api()
      .put(`${BASE}/${second.id}`)
      .send({ ...editable(second), email: 'AARAV@example.com' })
      .expect(409);
    expect(fieldsOf(res.body)).toEqual({ email: 'An employee with this email already exists' });
  });

  it('rejects a stale version (optimistic locking) so concurrent edits are not lost', async () => {
    const employee = await createEmployee();
    await api()
      .put(`${BASE}/${employee.id}`)
      .send({ ...editable(employee), firstName: 'First' })
      .expect(200);

    const stale = await api()
      .put(`${BASE}/${employee.id}`)
      .send({ ...editable(employee), firstName: 'Second' })
      .expect(409);
    expect(stale.body.code).toBe('STALE_VERSION');

    const current = await api().get(`${BASE}/${employee.id}`).expect(200);
    expect(current.body.data.firstName).toBe('First');
  });

  it('refuses to change the Employee ID', async () => {
    const employee = await createEmployee();
    const res = await api()
      .put(`${BASE}/${employee.id}`)
      .send({ ...editable(employee), employeeId: 'EMP999' })
      .expect(400);
    expect(fieldsOf(res.body)).toEqual({
      employeeId: 'Employee ID cannot be changed after creation',
    });
  });

  it('keeps deactivatedAt in step with status changes made through the form', async () => {
    const employee = await createEmployee();
    const inactive = await api()
      .put(`${BASE}/${employee.id}`)
      .send({ ...editable(employee), status: 'INACTIVE' })
      .expect(200);
    expect(inactive.body.data.deactivatedAt).not.toBeNull();

    const reactivated = await api()
      .put(`${BASE}/${employee.id}`)
      .send({ ...editable(inactive.body.data), status: 'ACTIVE' })
      .expect(200);
    expect(reactivated.body.data).toMatchObject({
      status: 'ACTIVE',
      deactivatedAt: null,
      version: 3,
    });
  });

  it('returns 404 for an unknown employee', async () => {
    await api()
      .put(`${BASE}/9999`)
      .send({ ...editable(await createEmployee()), version: 1 })
      .expect(404);
  });
});

describe('POST /employees/:id/deactivate', () => {
  it('deactivates without deleting the record', async () => {
    const employee = await createEmployee();
    const res = await api().post(`${BASE}/${employee.id}/deactivate`).expect(200);

    expect(res.body.data).toMatchObject({ id: employee.id, status: 'INACTIVE', version: 2 });
    expect(res.body.data.deactivatedAt).not.toBeNull();

    const stored = await api().get(`${BASE}/${employee.id}`).expect(200);
    expect(stored.body.data.status).toBe('INACTIVE');
    const inactiveList = await api().get(BASE).query({ status: 'INACTIVE' }).expect(200);
    expect(inactiveList.body.meta.total).toBe(1);
  });

  it('is idempotent: deactivating twice changes nothing the second time', async () => {
    const employee = await createEmployee();
    const first = await api().post(`${BASE}/${employee.id}/deactivate`).expect(200);
    const second = await api().post(`${BASE}/${employee.id}/deactivate`).expect(200);
    expect(second.body.data).toEqual(first.body.data);
  });

  it('returns 404 for an unknown employee', async () => {
    await api().post(`${BASE}/9999/deactivate`).expect(404);
  });
});

describe('no hard delete', () => {
  it('rejects DELETE with 405 and keeps the record', async () => {
    const employee = await createEmployee();
    const res = await api().delete(`${BASE}/${employee.id}`).expect(405);

    expect(res.headers.allow).toBe('GET, PUT');
    expect(res.body.code).toBe('METHOD_NOT_ALLOWED');
    expect(await prisma.employee.count()).toBe(1);
  });
});
