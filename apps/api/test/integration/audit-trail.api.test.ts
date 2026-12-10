import type { Employee, EmployeeEvent, ProblemDetails } from '@ed/shared';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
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

async function eventsOf(id: number): Promise<EmployeeEvent[]> {
  const res = await api().get(`${BASE}/${id}/events`).expect(200);
  return res.body.data as EmployeeEvent[];
}

const editable = (e: Employee) => ({
  firstName: e.firstName,
  lastName: e.lastName,
  email: e.email,
  departmentId: e.department.id,
  dateOfJoining: e.dateOfJoining,
  status: e.status,
  version: e.version,
});

describe('audit trail (employee_events)', () => {
  it('records who created an employee, every initial value, and the request id', async () => {
    const res = await api()
      .post(BASE)
      .set('X-Actor', 'priya.hr@example.com')
      .set('X-Request-Id', 'req-create-1')
      .send(employeeInput())
      .expect(201);

    const events = await eventsOf(res.body.data.id);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'CREATED',
      actor: 'priya.hr@example.com',
      requestId: 'req-create-1',
      changes: {
        employeeId: { from: null, to: 'EMP001' },
        firstName: { from: null, to: 'Aarav' },
        lastName: { from: null, to: 'Sharma' },
        email: { from: null, to: 'aarav@example.com' },
        department: { from: null, to: 'Engineering' },
        dateOfJoining: { from: null, to: '2025-04-15' },
        status: { from: null, to: 'ACTIVE' },
      },
    });
    expect(Number.isNaN(Date.parse(events[0]!.occurredAt))).toBe(false);
  });

  it('records only the fields that changed, newest first, as "anonymous" without X-Actor', async () => {
    const employee = await createEmployee();
    const res = await api()
      .put(`${BASE}/${employee.id}`)
      .send({ ...editable(employee), lastName: 'Verma', departmentId: DEPARTMENTS.sales })
      .expect(200);

    const [latest, created] = await eventsOf(employee.id);
    expect(created!.type).toBe('CREATED');
    expect(latest).toMatchObject({
      type: 'UPDATED',
      actor: 'anonymous',
      requestId: res.headers['x-request-id'],
      changes: {
        lastName: { from: 'Sharma', to: 'Verma' },
        department: { from: 'Engineering', to: 'Sales' },
      },
    });
    expect(Object.keys(latest!.changes).sort()).toEqual(['department', 'lastName']);
  });

  it('names status changes made through the form as deactivation and reactivation', async () => {
    const employee = await createEmployee();
    const inactive = await api()
      .put(`${BASE}/${employee.id}`)
      .send({ ...editable(employee), status: 'INACTIVE' })
      .expect(200);
    await api()
      .put(`${BASE}/${employee.id}`)
      .send({ ...editable(inactive.body.data), status: 'ACTIVE', firstName: 'Aaru' })
      .expect(200);

    const [reactivated, deactivated] = await eventsOf(employee.id);
    expect(deactivated).toMatchObject({
      type: 'DEACTIVATED',
      changes: { status: { from: 'ACTIVE', to: 'INACTIVE' } },
    });
    expect(reactivated).toMatchObject({
      type: 'REACTIVATED',
      changes: {
        status: { from: 'INACTIVE', to: 'ACTIVE' },
        firstName: { from: 'Aarav', to: 'Aaru' },
      },
    });
  });

  it('records a deactivation once; repeating it is a no-op that adds no event', async () => {
    const employee = await createEmployee();
    await api().post(`${BASE}/${employee.id}/deactivate`).set('X-Actor', 'ops').expect(200);
    await api().post(`${BASE}/${employee.id}/deactivate`).set('X-Actor', 'ops').expect(200);

    const events = await eventsOf(employee.id);
    expect(events.map((e) => e.type)).toEqual(['DEACTIVATED', 'CREATED']);
    expect(events[0]).toMatchObject({
      actor: 'ops',
      changes: { status: { from: 'ACTIVE', to: 'INACTIVE' } },
    });
  });

  it('treats saving an unchanged form as a no-op: no new version and no event', async () => {
    const employee = await createEmployee();
    const res = await api().put(`${BASE}/${employee.id}`).send(editable(employee)).expect(200);

    expect(res.body.data.version).toBe(1);
    expect(await eventsOf(employee.id)).toHaveLength(1);
  });

  it('records nothing for a rejected change (stale version, duplicate email)', async () => {
    const first = await createEmployee();
    const second = await createEmployee({ employeeId: 'EMP002', email: 'priya@example.com' });

    await api()
      .put(`${BASE}/${second.id}`)
      .send({ ...editable(second), email: first.email })
      .expect(409);
    await api()
      .put(`${BASE}/${second.id}`)
      .send({ ...editable(second), lastName: 'Patel', version: 99 })
      .expect(409);

    expect(await eventsOf(second.id)).toHaveLength(1);
  });

  it('writes a change and its event atomically: if the event fails, the change is rolled back', async () => {
    const employee = await createEmployee();
    // Make every new audit row fail. NOT VALID: existing rows are not re-checked.
    await prisma.$executeRawUnsafe(
      'ALTER TABLE employee_events ADD CONSTRAINT test_reject_events CHECK (false) NOT VALID',
    );
    try {
      await api()
        .put(`${BASE}/${employee.id}`)
        .send({ ...editable(employee), lastName: 'Verma' })
        .expect(500);
      await api().post(`${BASE}/${employee.id}/deactivate`).expect(500);
      await api()
        .post(BASE)
        .send(employeeInput({ employeeId: 'EMP002', email: 'other@example.com' }))
        .expect(500);
    } finally {
      await prisma.$executeRawUnsafe(
        'ALTER TABLE employee_events DROP CONSTRAINT test_reject_events',
      );
    }

    const current = await api().get(`${BASE}/${employee.id}`).expect(200);
    expect(current.body.data).toMatchObject({ lastName: 'Sharma', status: 'ACTIVE', version: 1 });
    expect(await prisma.employee.count()).toBe(1);
    expect(await eventsOf(employee.id)).toHaveLength(1);
  });

  it('is append-only: the database rejects UPDATE and DELETE on events', async () => {
    const employee = await createEmployee();

    await expect(
      prisma.$executeRawUnsafe(`UPDATE employee_events SET actor = 'someone else'`),
    ).rejects.toThrow(/append-only/);
    await expect(prisma.$executeRawUnsafe('DELETE FROM employee_events')).rejects.toThrow(
      /append-only/,
    );
    expect((await eventsOf(employee.id))[0]!.actor).toBe('anonymous');
  });

  it('rejects an invalid X-Actor header and writes nothing', async () => {
    const res = await api()
      .post(BASE)
      .set('X-Actor', 'x'.repeat(101))
      .send(employeeInput())
      .expect(400);

    expect((res.body as ProblemDetails).errors).toEqual([
      { field: 'X-Actor', message: 'X-Actor must be at most 100 characters' },
    ]);
    expect(await prisma.employee.count()).toBe(0);
  });

  it('returns 404 for the history of an unknown employee', async () => {
    await api().get(`${BASE}/9999/events`).expect(404);
  });
});
