import { describe, expect, it } from 'vitest';
import { DuplicateValueError, NotFoundError } from '../../src/errors/app-error';
import { mapPrismaError } from '../../src/errors/prisma-error-mapper';
import { toProblemDetails } from '../../src/errors/problem-details';
import { Prisma } from '../../src/generated/prisma/client';

const knownError = (code: string, meta: Record<string, unknown> = {}, message = 'db error') =>
  new Prisma.PrismaClientKnownRequestError(message, { code, clientVersion: 'test', meta });

describe('mapPrismaError', () => {
  it('maps a unique violation reported via the pg driver adapter (constraint name)', () => {
    const error = knownError('P2002', {
      driverAdapterError: { cause: { constraint: { index: 'employees_email_key' } } },
    });
    expect(mapPrismaError(error)?.errors).toEqual([
      { field: 'email', message: 'An employee with this email already exists' },
    ]);
  });

  it('maps a unique violation reported via meta.target (column names)', () => {
    const mapped = mapPrismaError(knownError('P2002', { target: ['employee_id'] }));
    expect(mapped).toBeInstanceOf(DuplicateValueError);
    expect(mapped?.errors?.map((e) => e.field)).toEqual(['employeeId']);
  });

  it('maps foreign-key and not-found errors', () => {
    expect(mapPrismaError(knownError('P2003'))?.errors).toEqual([
      { field: 'departmentId', message: 'Department does not exist' },
    ]);
    expect(mapPrismaError(knownError('P2025'))).toBeInstanceOf(NotFoundError);
  });

  it('ignores errors it does not understand (they become a generic 500)', () => {
    expect(mapPrismaError(knownError('P1001'))).toBeNull();
    expect(mapPrismaError(new Error('boom'))).toBeNull();
  });
});

describe('toProblemDetails', () => {
  it('builds an RFC 9457 body with field errors and the request id', () => {
    const error = new DuplicateValueError([{ field: 'email', message: 'taken' }]);
    expect(toProblemDetails(error, { instance: '/api/v1/employees', requestId: 'abc' })).toEqual({
      type: 'https://employee-directory.local/problems/duplicate-value',
      title: 'Conflict',
      status: 409,
      detail: 'A record with the same unique value already exists.',
      code: 'DUPLICATE_VALUE',
      instance: '/api/v1/employees',
      requestId: 'abc',
      errors: [{ field: 'email', message: 'taken' }],
    });
  });
});
