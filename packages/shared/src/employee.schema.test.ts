import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { addYearsIsoDate, formatIsoDate, isValidIsoDate, todayIsoDate } from './date';
import {
  employeeCreateSchema,
  employeeListQuerySchema,
  employeeUpdateSchema,
  type EmployeeCreateInput,
} from './employee.schema';
import { toFieldErrors } from './validation';

const valid: EmployeeCreateInput = {
  employeeId: 'EMP001',
  firstName: 'Aarav',
  lastName: 'Sharma',
  email: 'aarav@example.com',
  departmentId: 1,
  dateOfJoining: '2025-04-15',
  status: 'ACTIVE',
};

function fieldErrors(input: unknown, schema: z.ZodType = employeeCreateSchema) {
  const result = schema.safeParse(input);
  if (result.success) return {};
  return Object.fromEntries(toFieldErrors(result.error).map((e) => [e.field, e.message]));
}

describe('employeeCreateSchema', () => {
  it('accepts a valid employee', () => {
    expect(employeeCreateSchema.safeParse(valid).success).toBe(true);
  });

  it('reports every missing required field with a readable message', () => {
    expect(fieldErrors({})).toEqual({
      employeeId: 'Employee ID is required',
      firstName: 'First name is required',
      lastName: 'Last name is required',
      email: 'Email is required',
      departmentId: 'Department is required',
      dateOfJoining: 'Date of joining is required',
      status: 'Status is required',
    });
  });

  it('treats whitespace-only text as missing (one message, not two)', () => {
    expect(fieldErrors({ ...valid, firstName: '   ', email: '  ', dateOfJoining: ' ' })).toEqual({
      firstName: 'First name is required',
      email: 'Email is required',
      dateOfJoining: 'Date of joining is required',
    });
  });

  it.each(['plainaddress', 'a@b', '@example.com', 'aarav@', 'aa rav@example.com'])(
    'rejects invalid email %j',
    (email) => {
      expect(fieldErrors({ ...valid, email })).toEqual({ email: 'Enter a valid email address' });
    },
  );

  it('normalises email (trim + lower-case) and employee ID (trim + upper-case)', () => {
    const parsed = employeeCreateSchema.parse({
      ...valid,
      email: '  Aarav.Sharma@Example.COM ',
      employeeId: ' emp042 ',
      firstName: '  Aarav ',
    });
    expect(parsed.email).toBe('aarav.sharma@example.com');
    expect(parsed.employeeId).toBe('EMP042');
    expect(parsed.firstName).toBe('Aarav');
  });

  it.each(['E001', 'EMP01', 'EMP1234567', 'EMP-001', 'XYZ001'])(
    'rejects malformed employee ID %j',
    (employeeId) => {
      expect(fieldErrors({ ...valid, employeeId }).employeeId).toMatch(/must look like EMP001/);
    },
  );

  it.each(['2025-02-30', '2025-13-01', '15-04-2025', '2025/04/15', 'not-a-date'])(
    'rejects invalid date %j',
    (dateOfJoining) => {
      expect(fieldErrors({ ...valid, dateOfJoining })).toEqual({
        dateOfJoining: 'Date of joining must be a valid date (YYYY-MM-DD)',
      });
    },
  );

  it('accepts a leap day and rejects out-of-range joining dates', () => {
    expect(employeeCreateSchema.safeParse({ ...valid, dateOfJoining: '2024-02-29' }).success).toBe(
      true,
    );
    expect(fieldErrors({ ...valid, dateOfJoining: '1949-12-31' }).dateOfJoining).toMatch(/before/);
    const tooFar = addYearsIsoDate(todayIsoDate(), 2);
    expect(fieldErrors({ ...valid, dateOfJoining: tooFar }).dateOfJoining).toMatch(/future/);
  });

  it('rejects an unknown status and enforces name length', () => {
    expect(fieldErrors({ ...valid, status: 'DELETED', lastName: 'x'.repeat(101) })).toEqual({
      status: 'Status must be ACTIVE or INACTIVE',
      lastName: 'Last name must be at most 100 characters',
    });
  });

  it('rejects unknown fields instead of silently dropping them', () => {
    expect(fieldErrors({ ...valid, salary: 100 })).toEqual({ salary: 'Unknown field "salary"' });
  });
});

describe('employeeUpdateSchema', () => {
  const { employeeId: _employeeId, ...editable } = valid;

  it('requires a version for optimistic locking', () => {
    expect(fieldErrors(editable, employeeUpdateSchema)).toEqual({
      version: 'version is required',
    });
    expect(employeeUpdateSchema.safeParse({ ...editable, version: 3 }).success).toBe(true);
  });

  it('refuses to change the employee ID', () => {
    expect(
      fieldErrors({ ...editable, version: 1, employeeId: 'EMP999' }, employeeUpdateSchema),
    ).toEqual({
      employeeId: 'Employee ID cannot be changed after creation',
    });
  });
});

describe('employeeListQuerySchema', () => {
  it('applies defaults and coerces query-string values', () => {
    expect(employeeListQuerySchema.parse({ departmentId: '2', page: '3' })).toEqual({
      departmentId: 2,
      page: 3,
      pageSize: 10,
      sort: 'name',
      order: 'asc',
    });
  });

  it('treats empty parameters as absent', () => {
    expect(employeeListQuerySchema.parse({ search: '', departmentId: '', status: '' })).toEqual({
      page: 1,
      pageSize: 10,
      sort: 'name',
      order: 'asc',
    });
  });

  it('rejects unsupported sort fields and oversized pages', () => {
    const result = employeeListQuerySchema.safeParse({ sort: 'password', pageSize: '1000' });
    expect(result.success).toBe(false);
    expect(
      toFieldErrors(result.error!)
        .map((e) => e.field)
        .sort(),
    ).toEqual(['pageSize', 'sort']);
  });
});

describe('isValidIsoDate', () => {
  it('validates real calendar days only', () => {
    expect(isValidIsoDate('2025-04-15')).toBe(true);
    expect(isValidIsoDate('2023-02-29')).toBe(false);
    expect(isValidIsoDate('2025-4-15')).toBe(false);
  });
});

describe('formatIsoDate', () => {
  it('formats calendar dates the same way everywhere', () => {
    expect(formatIsoDate('2019-09-30')).toBe('30 Sep 2019');
    expect(formatIsoDate('2025-04-05')).toBe('05 Apr 2025');
    expect(formatIsoDate('garbage')).toBe('garbage');
  });
});
