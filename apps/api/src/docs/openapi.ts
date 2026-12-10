import {
  ACTOR_MAX_LENGTH,
  AUDITED_FIELDS,
  CURSOR_MAX_LENGTH,
  DEFAULT_PAGE_SIZE,
  EMPLOYEE_EVENT_TYPES,
  EMPLOYEE_SORT_FIELDS,
  EMPLOYEE_STATUSES,
  MAX_PAGE_SIZE,
  SEARCH_MAX_LENGTH,
  employeeCreateSchema,
  employeeUpdateSchema,
} from '@ed/shared';
import { z } from 'zod';

/**
 * OpenAPI 3.1 document. Request bodies are generated from the same Zod schemas the
 * API validates with (Zod 4's built-in JSON Schema export), so docs cannot drift
 * from behaviour. Response shapes mirror the TypeScript contract in @ed/shared.
 */

type JsonSchema = Record<string, unknown>;

function fromZod(schema: z.ZodType, omit: string[] = []): JsonSchema {
  const json = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as JsonSchema & {
    properties?: Record<string, JsonSchema>;
    required?: string[];
  };
  delete json.$schema;
  for (const key of omit) {
    delete json.properties?.[key];
    json.required = json.required?.filter((k) => k !== key);
  }
  return json;
}

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const problem = (description: string, example?: JsonSchema) => ({
  description,
  content: {
    'application/problem+json': { schema: ref('ProblemDetails'), ...(example ? { example } : {}) },
  },
});
const json = (description: string, schema: JsonSchema) => ({
  description,
  content: { 'application/json': { schema } },
});
const idParam = {
  name: 'id',
  in: 'path',
  required: true,
  description: 'Database-generated employee id',
  schema: { type: 'integer', minimum: 1 },
};
const actorHeader = {
  name: 'X-Actor',
  in: 'header',
  description:
    'Who is making the change, recorded in the audit trail (default `anonymous`). Stands in for the signed-in user until authentication exists.',
  schema: { type: 'string', maxLength: ACTOR_MAX_LENGTH },
};
const rateLimited = problem('Too many requests (`RATE_LIMITED`); see the `Retry-After` header');

/** Query parameters shared by the list and the CSV export: which employees, in which order. */
const filterParameters = [
  {
    name: 'search',
    in: 'query',
    description:
      'Case-insensitive. Every whitespace-separated term must match first name, last name, email or employee ID.',
    schema: { type: 'string', maxLength: SEARCH_MAX_LENGTH },
  },
  { name: 'departmentId', in: 'query', schema: { type: 'integer', minimum: 1 } },
  { name: 'status', in: 'query', schema: { type: 'string', enum: [...EMPLOYEE_STATUSES] } },
  {
    name: 'sort',
    in: 'query',
    schema: { type: 'string', enum: [...EMPLOYEE_SORT_FIELDS], default: 'name' },
  },
  {
    name: 'order',
    in: 'query',
    schema: { type: 'string', enum: ['asc', 'desc'], default: 'asc' },
  },
];

const createBody = fromZod(employeeCreateSchema);
const updateBody = fromZod(employeeUpdateSchema, ['employeeId']);
// Formats that live inside pipes/refinements and are not visible to the JSON Schema export.
for (const body of [createBody, updateBody] as Array<{ properties: Record<string, JsonSchema> }>) {
  body.properties.email = { ...body.properties.email, format: 'email' };
  body.properties.dateOfJoining = { ...body.properties.dateOfJoining, format: 'date' };
}

export const openApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'Employee Directory API',
    version: '1.1.0',
    description:
      'List, search, export, create, update and deactivate employees, with a full audit trail. Errors use RFC 9457 Problem Details. Requests are rate-limited per client (IETF `RateLimit` headers; `429` when exceeded).',
  },
  servers: [{ url: '/' }],
  tags: [{ name: 'Employees' }, { name: 'Departments' }, { name: 'Health' }],
  paths: {
    '/api/v1/employees': {
      get: {
        tags: ['Employees'],
        summary: 'List employees (search, filter, sort, paginate)',
        description:
          'Two ways to page. `page` (offset) returns numbered pages and a total. `cursor` (keyset) continues after the last row of a previous page: pass its `meta.nextCursor`. Keyset pages cost the same however deep you go and skip the COUNT, so use them to walk large result sets. Every response includes `nextCursor`, so a client can start with page 1 and continue with cursors.',
        parameters: [
          ...filterParameters,
          {
            name: 'page',
            in: 'query',
            description: 'Offset paging. Cannot be combined with `cursor` (except page 1).',
            schema: { type: 'integer', minimum: 1, default: 1 },
          },
          {
            name: 'pageSize',
            in: 'query',
            schema: {
              type: 'integer',
              minimum: 1,
              maximum: MAX_PAGE_SIZE,
              default: DEFAULT_PAGE_SIZE,
            },
          },
          {
            name: 'cursor',
            in: 'query',
            description:
              'Keyset paging: `meta.nextCursor` from the previous page, requested with the same `sort` and `order`. Opaque.',
            schema: { type: 'string', maxLength: CURSOR_MAX_LENGTH },
          },
        ],
        responses: {
          200: json('A page of employees', {
            oneOf: [ref('EmployeePage'), ref('EmployeeCursorPage')],
          }),
          400: problem('Invalid query parameters, or a cursor that does not fit the sort'),
          429: rateLimited,
        },
      },
      post: {
        tags: ['Employees'],
        summary: 'Create an employee',
        parameters: [actorHeader],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: ref('EmployeeCreateInput'),
              example: {
                employeeId: 'EMP013',
                firstName: 'Aarav',
                lastName: 'Sharma',
                email: 'aarav@example.com',
                departmentId: 1,
                dateOfJoining: '2025-04-15',
                status: 'ACTIVE',
              },
            },
          },
        },
        responses: {
          201: {
            ...json('Created', ref('EmployeeResponse')),
            headers: {
              Location: { schema: { type: 'string' }, description: 'URL of the new employee' },
            },
          },
          400: problem('Validation failed', {
            type: 'https://employee-directory.local/problems/validation-failed',
            title: 'Bad Request',
            status: 400,
            detail: 'One or more fields are invalid.',
            code: 'VALIDATION_FAILED',
            errors: [{ field: 'email', message: 'Enter a valid email address' }],
          }),
          409: problem('Employee ID or email already in use', {
            type: 'https://employee-directory.local/problems/duplicate-value',
            title: 'Conflict',
            status: 409,
            detail: 'A record with the same unique value already exists.',
            code: 'DUPLICATE_VALUE',
            errors: [{ field: 'email', message: 'An employee with this email already exists' }],
          }),
          429: rateLimited,
        },
      },
    },
    '/api/v1/employees/export': {
      get: {
        tags: ['Employees'],
        summary: 'Download employees as CSV',
        description:
          'Every employee matching the same filters and sort as the list, as a CSV file (UTF-8 with BOM, RFC 4180). Streamed in keyset batches, so any size works. Cells that a spreadsheet would run as a formula are prefixed with an apostrophe.',
        parameters: filterParameters,
        responses: {
          200: {
            description: 'CSV file',
            headers: {
              'Content-Disposition': {
                schema: { type: 'string' },
                description: 'attachment; filename=employees-YYYY-MM-DD.csv',
              },
            },
            content: { 'text/csv': { schema: { type: 'string' } } },
          },
          400: problem('Invalid query parameters'),
          429: rateLimited,
        },
      },
    },
    '/api/v1/employees/{id}': {
      get: {
        tags: ['Employees'],
        summary: 'Get one employee',
        parameters: [idParam],
        responses: {
          200: json('The employee', ref('EmployeeResponse')),
          404: problem('Employee not found'),
        },
      },
      put: {
        tags: ['Employees'],
        summary: 'Update an employee (optimistic locking via `version`)',
        description:
          'Send the `version` you loaded. If someone else saved in between, the update is rejected with 409 STALE_VERSION. Employee ID cannot be changed. An update that changes nothing is a no-op: the version stays and no audit event is written.',
        parameters: [idParam, actorHeader],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('EmployeeUpdateInput') } },
        },
        responses: {
          200: json('The updated employee', ref('EmployeeResponse')),
          400: problem('Validation failed'),
          404: problem('Employee not found'),
          409: problem('Duplicate email (DUPLICATE_VALUE) or stale version (STALE_VERSION)'),
          429: rateLimited,
        },
      },
    },
    '/api/v1/employees/{id}/deactivate': {
      post: {
        tags: ['Employees'],
        summary: 'Deactivate an employee (idempotent; the record is kept)',
        parameters: [idParam, actorHeader],
        responses: {
          200: json('The employee, now INACTIVE', ref('EmployeeResponse')),
          404: problem('Employee not found'),
          429: rateLimited,
        },
      },
    },
    '/api/v1/employees/{id}/events': {
      get: {
        tags: ['Employees'],
        summary: "An employee's audit trail (who changed what, when), newest first",
        description:
          'Every create, update and deactivation is recorded in the same database transaction as the change. The trail is append-only.',
        parameters: [idParam],
        responses: {
          200: json('Audit events, newest first', {
            type: 'object',
            properties: { data: { type: 'array', items: ref('EmployeeEvent') } },
            required: ['data'],
          }),
          404: problem('Employee not found'),
        },
      },
    },
    '/api/v1/departments': {
      get: {
        tags: ['Departments'],
        summary: 'List departments',
        responses: {
          200: json('All departments', {
            type: 'object',
            properties: { data: { type: 'array', items: ref('Department') } },
            required: ['data'],
          }),
        },
      },
    },
    '/api/health': {
      get: {
        tags: ['Health'],
        summary: 'Liveness + database connectivity',
        responses: {
          200: json('Healthy', { type: 'object' }),
          503: json('Database unreachable', { type: 'object' }),
        },
      },
    },
  },
  components: {
    schemas: {
      EmployeeCreateInput: createBody,
      EmployeeUpdateInput: updateBody,
      Department: {
        type: 'object',
        properties: { id: { type: 'integer' }, name: { type: 'string' } },
        required: ['id', 'name'],
      },
      Employee: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          employeeId: { type: 'string', example: 'EMP001' },
          firstName: { type: 'string' },
          lastName: { type: 'string' },
          fullName: { type: 'string' },
          email: { type: 'string', format: 'email' },
          department: ref('Department'),
          dateOfJoining: { type: 'string', format: 'date' },
          status: { type: 'string', enum: [...EMPLOYEE_STATUSES] },
          deactivatedAt: { type: ['string', 'null'], format: 'date-time' },
          version: { type: 'integer', minimum: 1 },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
        required: [
          'id',
          'employeeId',
          'firstName',
          'lastName',
          'fullName',
          'email',
          'department',
          'dateOfJoining',
          'status',
          'deactivatedAt',
          'version',
          'createdAt',
          'updatedAt',
        ],
      },
      EmployeeResponse: {
        type: 'object',
        properties: { data: ref('Employee') },
        required: ['data'],
      },
      EmployeePage: {
        type: 'object',
        properties: {
          data: { type: 'array', items: ref('Employee') },
          meta: {
            type: 'object',
            properties: {
              page: { type: 'integer' },
              pageSize: { type: 'integer' },
              total: { type: 'integer' },
              totalPages: { type: 'integer' },
              nextCursor: { type: ['string', 'null'] },
            },
            required: ['page', 'pageSize', 'total', 'totalPages', 'nextCursor'],
          },
        },
        required: ['data', 'meta'],
      },
      EmployeeCursorPage: {
        type: 'object',
        description: 'A keyset page (requested with `cursor`): no total, just where to continue.',
        properties: {
          data: { type: 'array', items: ref('Employee') },
          meta: {
            type: 'object',
            properties: {
              pageSize: { type: 'integer' },
              nextCursor: {
                type: ['string', 'null'],
                description: 'Pass as `cursor` for the next page; null on the last page.',
              },
            },
            required: ['pageSize', 'nextCursor'],
          },
        },
        required: ['data', 'meta'],
      },
      EmployeeEvent: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          type: { type: 'string', enum: [...EMPLOYEE_EVENT_TYPES] },
          actor: { type: 'string', example: 'anonymous' },
          requestId: {
            type: ['string', 'null'],
            description: 'The request that made the change (matches the logs)',
          },
          changes: {
            type: 'object',
            description:
              'Audited fields that changed (every field for CREATED, with `from: null`). Department is recorded by name.',
            propertyNames: { enum: [...AUDITED_FIELDS] },
            additionalProperties: {
              type: 'object',
              properties: {
                from: { type: ['string', 'null'] },
                to: { type: ['string', 'null'] },
              },
              required: ['from', 'to'],
            },
            example: { lastName: { from: 'Sharma', to: 'Verma' } },
          },
          occurredAt: { type: 'string', format: 'date-time' },
        },
        required: ['id', 'type', 'actor', 'requestId', 'changes', 'occurredAt'],
      },
      FieldError: {
        type: 'object',
        properties: { field: { type: 'string' }, message: { type: 'string' } },
        required: ['field', 'message'],
      },
      ProblemDetails: {
        type: 'object',
        properties: {
          type: { type: 'string' },
          title: { type: 'string' },
          status: { type: 'integer' },
          detail: { type: 'string' },
          code: { type: 'string' },
          instance: { type: 'string' },
          requestId: { type: 'string' },
          errors: { type: 'array', items: ref('FieldError') },
        },
        required: ['type', 'title', 'status', 'detail', 'code'],
      },
    },
  },
} as const;
