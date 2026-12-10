import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestContext, resetDatabase } from '../helpers/test-app';

const { prisma, api } = createTestContext();

beforeAll(() => resetDatabase(prisma));
afterAll(() => prisma.$disconnect());

describe('platform endpoints', () => {
  it('lists departments alphabetically', async () => {
    const res = await api().get('/api/v1/departments').expect(200);
    expect(res.body.data.map((d: { name: string }) => d.name)).toEqual([
      'Engineering',
      'Finance',
      'Sales',
    ]);
  });

  it('reports health including database connectivity', async () => {
    const res = await api().get('/api/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', database: 'up' });
  });

  it('serves the OpenAPI document generated from the shared schemas', async () => {
    const res = await api().get('/api/openapi.json').expect(200);
    expect(res.body.openapi).toBe('3.1.0');
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining([
        '/api/v1/employees/{id}/deactivate',
        '/api/v1/employees/{id}/events',
        '/api/v1/employees/export',
      ]),
    );
    expect(res.body.components.schemas.EmployeeCreateInput.required).toEqual(
      expect.arrayContaining(['employeeId', 'email', 'dateOfJoining', 'status']),
    );
    expect(res.body.components.schemas.EmployeeUpdateInput.properties).not.toHaveProperty(
      'employeeId',
    );
  });

  it('answers unknown routes with a Problem Details 404', async () => {
    const res = await api().get('/api/v1/nope').expect(404);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.body).toMatchObject({ status: 404, code: 'NOT_FOUND', instance: '/api/v1/nope' });
  });

  it('propagates a caller-supplied request id, or generates one', async () => {
    const echoed = await api().get('/api/v1/departments').set('x-request-id', 'trace-123');
    expect(echoed.headers['x-request-id']).toBe('trace-123');

    const generated = await api().get('/api/v1/nope');
    expect(generated.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(generated.body.requestId).toBe(generated.headers['x-request-id']);
  });
});
