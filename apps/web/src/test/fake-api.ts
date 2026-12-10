import type {
  Department,
  Employee,
  EmployeeCreateInput,
  EmployeeEvent,
  ProblemDetails,
} from '@ed/shared';
import { http, HttpResponse } from 'msw';

/* A small in-memory stand-in for the REST API, so UI tests exercise real fetch calls. */

export const departments: Department[] = [
  { id: 1, name: 'Engineering' },
  { id: 2, name: 'Finance' },
];

export function makeEmployee(overrides: Partial<Employee> & { id: number }): Employee {
  const firstName = overrides.firstName ?? 'Test';
  const lastName = overrides.lastName ?? 'User';
  return {
    employeeId: `EMP${String(overrides.id).padStart(3, '0')}`,
    firstName,
    lastName,
    fullName: `${firstName} ${lastName}`,
    email: `${firstName}.${lastName}@example.com`.toLowerCase(),
    department: departments[0]!,
    dateOfJoining: '2025-04-15',
    status: 'ACTIVE',
    deactivatedAt: null,
    version: 1,
    createdAt: '2025-04-15T10:00:00.000Z',
    updatedAt: '2025-04-15T10:00:00.000Z',
    ...overrides,
  };
}

let employees: Employee[] = [];
let events: Array<EmployeeEvent & { employeeId: number }> = [];
export const requests: Array<{ method: string; path: string; body?: unknown }> = [];

/** Adds `count` more employees (for paging tests). */
export function addEmployees(count: number) {
  const start = employees.length + 1;
  for (let id = start; id < start + count; id++) {
    employees.push(makeEmployee({ id, firstName: 'Bulk', lastName: `Person${id}` }));
  }
}

/** Records an audit event for an employee, as the real API does on every write. */
export function addEvent(employeeId: number, event: Omit<EmployeeEvent, 'id' | 'requestId'>) {
  events.push({ ...event, id: events.length + 1, requestId: null, employeeId });
}

export function resetStore() {
  employees = [
    makeEmployee({ id: 1, firstName: 'Aarav', lastName: 'Sharma' }),
    makeEmployee({ id: 2, firstName: 'Priya', lastName: 'Patel', department: departments[1]! }),
    makeEmployee({
      id: 3,
      firstName: 'Rohan',
      lastName: 'Mehta',
      status: 'INACTIVE',
      deactivatedAt: '2025-06-30T10:00:00.000Z',
    }),
  ];
  events = [];
  requests.length = 0;
}

export function problem(
  status: number,
  code: ProblemDetails['code'],
  detail: string,
  errors?: ProblemDetails['errors'],
) {
  return HttpResponse.json<ProblemDetails>(
    { type: 'about:blank', title: 'Error', status, code, detail, ...(errors ? { errors } : {}) },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

const byId = (id: string | readonly string[] | undefined) =>
  employees.find((e) => e.id === Number(id));

export const handlers = [
  http.get('*/api/v1/departments', () => HttpResponse.json({ data: departments })),

  http.get('*/api/v1/employees', ({ request }) => {
    const url = new URL(request.url);
    const search = url.searchParams.get('search')?.toLowerCase();
    const status = url.searchParams.get('status');
    const departmentId = url.searchParams.get('departmentId');
    const data = employees.filter(
      (e) =>
        (!search || `${e.fullName} ${e.email} ${e.employeeId}`.toLowerCase().includes(search)) &&
        (!status || e.status === status) &&
        (!departmentId || e.department.id === Number(departmentId)),
    );
    const page = Number(url.searchParams.get('page') ?? 1);
    const pageSize = Number(url.searchParams.get('pageSize') ?? 10);
    return HttpResponse.json({
      data: data.slice((page - 1) * pageSize, page * pageSize),
      meta: {
        page,
        pageSize,
        total: data.length,
        totalPages: Math.ceil(data.length / pageSize),
        nextCursor: null,
      },
    });
  }),

  http.get('*/api/v1/employees/:id/events', ({ params }) => {
    if (!byId(params.id)) return problem(404, 'NOT_FOUND', 'Employee not found');
    const history = events
      .filter((event) => event.employeeId === Number(params.id))
      .map(({ employeeId: _employeeId, ...event }) => event)
      .reverse();
    return HttpResponse.json({ data: history });
  }),

  http.get('*/api/v1/employees/:id', ({ params }) => {
    const employee = byId(params.id);
    return employee
      ? HttpResponse.json({ data: employee })
      : problem(404, 'NOT_FOUND', 'Employee not found');
  }),

  http.post('*/api/v1/employees', async ({ request }) => {
    const body = (await request.json()) as EmployeeCreateInput;
    requests.push({ method: 'POST', path: '/employees', body });
    if (employees.some((e) => e.email === body.email)) {
      return problem(409, 'DUPLICATE_VALUE', 'Duplicate', [
        { field: 'email', message: 'An employee with this email already exists' },
      ]);
    }
    const employee = makeEmployee({
      ...body,
      id: employees.length + 1,
      department: departments.find((d) => d.id === body.departmentId)!,
    });
    employees.push(employee);
    return HttpResponse.json({ data: employee }, { status: 201 });
  }),

  http.put('*/api/v1/employees/:id', async ({ params, request }) => {
    const body = await request.json();
    requests.push({ method: 'PUT', path: `/employees/${params.id}`, body });
    const employee = byId(params.id)!;
    Object.assign(employee, body, { version: employee.version + 1 });
    return HttpResponse.json({ data: employee });
  }),

  http.post('*/api/v1/employees/:id/deactivate', ({ params }) => {
    requests.push({ method: 'POST', path: `/employees/${params.id}/deactivate` });
    const employee = byId(params.id)!;
    Object.assign(employee, {
      status: 'INACTIVE',
      deactivatedAt: new Date().toISOString(),
      version: employee.version + 1,
    });
    return HttpResponse.json({ data: employee });
  }),
];
