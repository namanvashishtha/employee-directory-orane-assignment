import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestContext, employeeInput, resetDatabase } from '../helpers/test-app';

describe('rate limiting', () => {
  // Each app gets fresh counters, so every test starts with a full budget.
  const contexts = [createTestContext()];
  const limited = (max: number, writeMax: number) => {
    const context = createTestContext({ rateLimit: { windowMs: 60_000, max, writeMax } });
    contexts.push(context);
    return context;
  };

  beforeAll(() => resetDatabase(contexts[0]!.prisma));
  afterAll(() => Promise.all(contexts.map(({ prisma }) => prisma.$disconnect())));

  it('answers 429 Problem Details with Retry-After once a client is over the limit', async () => {
    const { api } = limited(3, 10);
    for (let i = 0; i < 3; i++) {
      const ok = await api().get('/api/v1/departments').expect(200);
      expect(ok.headers['ratelimit-policy']).toContain('"requests"; q=3; w=60');
    }

    const res = await api().get('/api/v1/departments').expect(429);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.body).toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
      title: 'Too Many Requests',
    });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('gives writes their own, tighter budget without limiting reads', async () => {
    const { api } = limited(100, 1);
    await api().post('/api/v1/employees').send(employeeInput()).expect(201);

    const res = await api()
      .post('/api/v1/employees')
      .send(employeeInput({ employeeId: 'EMP002', email: 'second@example.com' }))
      .expect(429);
    expect(res.body.code).toBe('RATE_LIMITED');
    await api().get('/api/v1/employees').expect(200);
  });

  it('never limits the health check or the metrics endpoint', async () => {
    const { api } = limited(1, 1);
    await api().get('/api/v1/departments').expect(200);
    await api().get('/api/v1/departments').expect(429);

    await api().get('/api/health').expect(200);
    await api().get('/metrics').expect(200);
  });
});

describe('metrics', () => {
  const { prisma, api } = createTestContext();
  afterAll(() => prisma.$disconnect());

  it('exposes Prometheus metrics labelled by route template, never by raw URL', async () => {
    await api().get('/api/v1/employees/424242').expect(404); // fails inside the router
    await api().get('/api/v1/employees/abc').expect(400);
    await api().get('/api/v1/no-such-route').expect(404);

    const res = await api().get('/metrics').expect(200);
    expect(res.headers['content-type']).toMatch(/^text\/plain/);
    expect(res.text).toContain(
      'http_requests_total{method="GET",route="/api/v1/employees/:id",status_code="404"} 1',
    );
    expect(res.text).toContain(
      'http_requests_total{method="GET",route="/api/v1/employees/:id",status_code="400"} 1',
    );
    expect(res.text).toContain(
      'http_requests_total{method="GET",route="unmatched",status_code="404"} 1',
    );
    expect(res.text).toContain('http_request_duration_seconds_bucket');
    expect(res.text).toContain('process_cpu_user_seconds_total');
    expect(res.text).not.toContain('424242');
    expect(res.text).not.toContain('no-such-route');
  });
});
