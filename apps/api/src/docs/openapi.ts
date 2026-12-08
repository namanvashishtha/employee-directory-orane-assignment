import {
  DEFAULT_PAGE_SIZE,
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
    version: '1.0.0',
    description:
      'List, search, create, update and deactivate employees. Errors use RFC 9457 Problem Details.',
  },
  servers: [{ url: '/' }],
  tags: [{ name: 'Employees' }, { name: 'Departments' }, { name: 'Health' }],
  paths: {
    '/api/v1/employees': {
      get: {
        tags: ['Employees'],
        summary: 'List employees (search, filter, sort, paginate)',
        parameters: [
          {
            name: 'search',
            in: 'query',
            description:
              'Case-insensitive. Every whitespace-separated term must match first name, last name, email or employee ID.',
            schema: { type: 'string', maxLength: SEARCH_MAX_LENGTH },
          },
          { name: 'departmentId', in: 'query', schema: { type: 'integer', minimum: 1 } },
          { name: 'status', in: 'query', schema: { type: 'string', enum: [...EMPLOYEE_STATUSES] } },
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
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
            name: 'sort',
            in: 'query',
            schema: { type: 'string', enum: [...EMPLOYEE_SORT_FIELDS], default: 'name' },
          },
          {
            name: 'order',
            in: 'query',
            schema: { type: 'string', enum: ['asc', 'desc'], default: 'asc' },
          },
        ],
        responses: {
          200: json('A page of employees', ref('EmployeePage')),
          400: problem('Invalid query parameters'),
        },
      },
      post: {
        tags: ['Employees'],
        summary: 'Create an employee',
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
          'Send the `version` you loaded. If someone else saved in between, the update is rejected with 409 STALE_VERSION. Employee ID cannot be changed.',
        parameters: [idParam],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('EmployeeUpdateInput') } },
        },
        responses: {
          200: json('The updated employee', ref('EmployeeResponse')),
          400: problem('Validation failed'),
          404: problem('Employee not found'),
          409: problem('Duplicate email (DUPLICATE_VALUE) or stale version (STALE_VERSION)'),
        },
      },
    },
    '/api/v1/employees/{id}/deactivate': {
      post: {
        tags: ['Employees'],
        summary: 'Deactivate an employee (idempotent; the record is kept)',
        parameters: [idParam],
        responses: {
          200: json('The employee, now INACTIVE', ref('EmployeeResponse')),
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
            },
            required: ['page', 'pageSize', 'total', 'totalPages'],
          },
        },
        required: ['data', 'meta'],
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
