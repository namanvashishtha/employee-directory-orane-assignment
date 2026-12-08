import type { FieldError } from '@ed/shared';
import { Prisma } from '../generated/prisma/client';
import type { AppError } from './app-error';
import { DuplicateValueError, NotFoundError, ValidationError } from './app-error';

/**
 * Unique constraints -> API field errors.
 *
 * The database unique indexes are the source of truth for uniqueness: a
 * "check then insert" in application code can race (two requests both see "free",
 * both insert). Whatever slips past the service pre-check ends up here as P2002.
 */
const UNIQUE_CONSTRAINT_FIELDS: ReadonlyArray<{ hint: string } & FieldError> = [
  {
    hint: 'employeeid',
    field: 'employeeId',
    message: 'An employee with this Employee ID already exists',
  },
  { hint: 'email', field: 'email', message: 'An employee with this email already exists' },
];

/** Converts known Prisma errors into API errors; returns null for anything else. */
export function mapPrismaError(error: unknown): AppError | null {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return null;

  switch (error.code) {
    case 'P2002': {
      const hints = constraintHints(error);
      const fields = UNIQUE_CONSTRAINT_FIELDS.filter(({ hint }) =>
        hints.some((h) => h.includes(hint)),
      ).map(({ field, message }) => ({ field, message }));
      return new DuplicateValueError(
        fields.length > 0 ? fields : [{ field: '_root', message: 'Duplicate value' }],
      );
    }
    case 'P2003':
      // The only foreign key is employees.department_id -> departments.id.
      return new ValidationError([{ field: 'departmentId', message: 'Department does not exist' }]);
    case 'P2025':
      return new NotFoundError('The requested record was not found.');
    default:
      return null;
  }
}

/**
 * Collects whatever the driver tells us about the violated constraint, normalised to
 * lowercase letters only. The `pg` driver adapter reports the constraint name
 * (`employees_email_key`) and older engines report `meta.target` (`['email']`); both are handled.
 */
function constraintHints(error: Prisma.PrismaClientKnownRequestError): string[] {
  const meta = (error.meta ?? {}) as {
    target?: unknown;
    driverAdapterError?: { cause?: { constraint?: { fields?: unknown; index?: unknown } } };
  };
  const constraint = meta.driverAdapterError?.cause?.constraint;
  const raw = [
    ...toArray(meta.target),
    ...toArray(constraint?.fields),
    ...toArray(constraint?.index),
    error.message,
  ];
  return raw
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.toLowerCase().replace(/[^a-z]/g, ''));
}

function toArray(value: unknown): unknown[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}
