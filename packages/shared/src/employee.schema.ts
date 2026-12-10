import { z } from 'zod';
import { addYearsIsoDate, isValidIsoDate, todayIsoDate } from './date';

/*
 * Employee validation rules: the single source of truth.
 *
 * The web app uses these schemas for instant feedback. The API re-validates every
 * request with the same schemas (the authoritative check), and the database
 * constraints (unique indexes, FK, CHECKs) are the final word.
 */

export const EMPLOYEE_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

/** Assumption: IDs follow the brief's example `EMP001`: "EMP" + 3 to 6 digits. */
export const EMPLOYEE_ID_PATTERN = /^EMP\d{3,6}$/;
export const NAME_MAX_LENGTH = 100;
export const EMAIL_MAX_LENGTH = 254;
/** Assumption: joining dates are plausible: not before 1950, at most one year ahead (offers already accepted). */
export const MIN_JOINING_DATE = '1950-01-01';
export const MAX_JOINING_YEARS_AHEAD = 1;

export const DEFAULT_PAGE_SIZE = 10;
export const MAX_PAGE_SIZE = 100;
/** Page sizes offered in the UI (the API accepts any size from 1 to MAX_PAGE_SIZE). */
export const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;
export const SEARCH_MAX_LENGTH = 100;
export const CURSOR_MAX_LENGTH = 512;

/** Audit trail: what kind of change an employee event records. */
export const EMPLOYEE_EVENT_TYPES = ['CREATED', 'UPDATED', 'DEACTIVATED', 'REACTIVATED'] as const;
export type EmployeeEventType = (typeof EMPLOYEE_EVENT_TYPES)[number];
/** Who made a change, as recorded in the audit trail (the `X-Actor` header until sign-in exists). */
export const ACTOR_MAX_LENGTH = 100;
export const ANONYMOUS_ACTOR = 'anonymous';
export const EMPLOYEE_SORT_FIELDS = [
  'employeeId',
  'name',
  'email',
  'department',
  'dateOfJoining',
  'status',
] as const;
export type EmployeeSortField = (typeof EMPLOYEE_SORT_FIELDS)[number];
export const SORT_ORDERS = ['asc', 'desc'] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

/** "<Label> is required" when the value is missing, otherwise a type message. */
const requiredError =
  (label: string, expected = 'text') =>
  (issue: { input: unknown }) =>
    issue.input === undefined || issue.input === null
      ? `${label} is required`
      : `${label} must be ${expected}`;

const requiredText = (label: string, max: number) =>
  z
    .string({ error: requiredError(label) })
    .trim()
    .min(1, { error: `${label} is required`, abort: true })
    .max(max, { error: `${label} must be at most ${max} characters` });

export const employeeStatusSchema = z.enum(EMPLOYEE_STATUSES, {
  error: (issue) =>
    issue.input === undefined || issue.input === null
      ? 'Status is required'
      : 'Status must be ACTIVE or INACTIVE',
});

export const employeeIdSchema = z
  .string({ error: requiredError('Employee ID') })
  .trim()
  .toUpperCase()
  .min(1, { error: 'Employee ID is required', abort: true })
  .regex(EMPLOYEE_ID_PATTERN, {
    error: 'Employee ID must look like EMP001 (EMP followed by 3 to 6 digits)',
  });

/** Emails are trimmed and lower-cased so uniqueness is case-insensitive. */
export const emailSchema = z
  .string({ error: requiredError('Email') })
  .trim()
  .toLowerCase()
  .min(1, { error: 'Email is required', abort: true })
  .max(EMAIL_MAX_LENGTH, { error: `Email must be at most ${EMAIL_MAX_LENGTH} characters` })
  .pipe(z.email({ error: 'Enter a valid email address' }));

export const departmentIdSchema = z
  .number({ error: requiredError('Department', 'a valid department') })
  .int({ error: 'Department must be a valid department' })
  .positive({ error: 'Department must be a valid department' });

export const dateOfJoiningSchema = z
  .string({ error: requiredError('Date of joining', 'a date') })
  .trim()
  .min(1, { error: 'Date of joining is required', abort: true })
  .superRefine((value, ctx) => {
    if (!isValidIsoDate(value)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Date of joining must be a valid date (YYYY-MM-DD)',
      });
      return;
    }
    if (value < MIN_JOINING_DATE) {
      ctx.addIssue({
        code: 'custom',
        message: `Date of joining cannot be before ${MIN_JOINING_DATE}`,
      });
      return;
    }
    const latest = addYearsIsoDate(todayIsoDate(), MAX_JOINING_YEARS_AHEAD);
    if (value > latest) {
      ctx.addIssue({
        code: 'custom',
        message: 'Date of joining cannot be more than 1 year in the future',
      });
    }
  });

/** A missing or non-object body gets one clear message instead of a type error. */
const bodyError = (issue: { code?: string }) =>
  issue.code === 'invalid_type' ? 'Request body must be a JSON object' : undefined;

const editableFields = {
  firstName: requiredText('First name', NAME_MAX_LENGTH),
  lastName: requiredText('Last name', NAME_MAX_LENGTH),
  email: emailSchema,
  departmentId: departmentIdSchema,
  dateOfJoining: dateOfJoiningSchema,
  status: employeeStatusSchema,
};

/** POST /employees body. Strict: unknown fields are rejected, not silently dropped. */
export const employeeCreateSchema = z.strictObject(
  {
    employeeId: employeeIdSchema,
    ...editableFields,
  },
  { error: bodyError },
);

/**
 * PUT /employees/:id body.
 * - `employeeId` is immutable after creation (a business identifier other systems refer to).
 * - `version` enables optimistic locking: the update only applies if nobody saved in between.
 */
export const employeeUpdateSchema = z.strictObject(
  {
    ...editableFields,
    employeeId: z.undefined({ error: 'Employee ID cannot be changed after creation' }).optional(),
    version: z
      .number({ error: requiredError('version', 'a positive integer') })
      .int({ error: 'version must be a positive integer' })
      .positive({ error: 'version must be a positive integer' }),
  },
  { error: bodyError },
);

/** Treat `?param=` (empty) the same as an absent parameter. */
const emptyToUndefined = (value: unknown) => (value === '' || value === null ? undefined : value);

/**
 * Which employees, in which order: shared by the list (GET /employees) and the
 * CSV export (GET /employees/export), so an export always matches what the list shows.
 */
export const employeeFilterQuerySchema = z.object({
  search: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .max(SEARCH_MAX_LENGTH, { error: `Search must be at most ${SEARCH_MAX_LENGTH} characters` })
      .optional(),
  ),
  departmentId: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ error: 'departmentId must be a positive integer' })
      .int({ error: 'departmentId must be a positive integer' })
      .positive({ error: 'departmentId must be a positive integer' })
      .optional(),
  ),
  status: z.preprocess(emptyToUndefined, employeeStatusSchema.optional()),
  sort: z.preprocess(
    emptyToUndefined,
    z
      .enum(EMPLOYEE_SORT_FIELDS, {
        error: `sort must be one of: ${EMPLOYEE_SORT_FIELDS.join(', ')}`,
      })
      .default('name'),
  ),
  order: z.preprocess(
    emptyToUndefined,
    z.enum(SORT_ORDERS, { error: 'order must be asc or desc' }).default('asc'),
  ),
});

/**
 * GET /employees query string. Two ways to page:
 * - `page` (offset): numbered pages with a total, which is what the UI shows.
 * - `cursor` (keyset): pass the previous response's `meta.nextCursor` to continue after
 *   its last row. Cost stays flat however deep you go, and there is no COUNT(*), so this
 *   is the mode for very large tables and for walking the whole directory.
 */
export const employeeListQuerySchema = employeeFilterQuerySchema
  .extend({
    page: z.preprocess(
      emptyToUndefined,
      z.coerce
        .number({ error: 'page must be a positive integer' })
        .int({ error: 'page must be a positive integer' })
        .min(1, { error: 'page must be a positive integer' })
        .default(1),
    ),
    pageSize: z.preprocess(
      emptyToUndefined,
      z.coerce
        .number({ error: `pageSize must be between 1 and ${MAX_PAGE_SIZE}` })
        .int({ error: `pageSize must be between 1 and ${MAX_PAGE_SIZE}` })
        .min(1, { error: `pageSize must be between 1 and ${MAX_PAGE_SIZE}` })
        .max(MAX_PAGE_SIZE, { error: `pageSize must be between 1 and ${MAX_PAGE_SIZE}` })
        .default(DEFAULT_PAGE_SIZE),
    ),
    cursor: z.preprocess(
      emptyToUndefined,
      z.string().max(CURSOR_MAX_LENGTH, { error: 'cursor is not valid' }).optional(),
    ),
  })
  .refine((query) => !(query.cursor && query.page > 1), {
    path: ['page'],
    error: 'page cannot be combined with cursor',
  });

/** GET /employees/export query string: the list's filters and sort, without paging. */
export const employeeExportQuerySchema = employeeFilterQuerySchema;

/**
 * `X-Actor` request header: who is making a change, for the audit trail. Until sign-in
 * exists the caller states it; with SSO this becomes the authenticated user's id.
 */
export const actorSchema = z
  .string()
  .trim()
  .min(1, { error: 'X-Actor must not be blank' })
  .max(ACTOR_MAX_LENGTH, { error: `X-Actor must be at most ${ACTOR_MAX_LENGTH} characters` })
  .regex(/^[^\p{Cc}]+$/u, { error: 'X-Actor must not contain control characters' });

/** Route parameter `:id` (the database-generated primary key). */
export const idParamSchema = z.object({
  id: z.coerce
    .number({ error: 'id must be a positive integer' })
    .int({ error: 'id must be a positive integer' })
    .positive({ error: 'id must be a positive integer' }),
});

/** What a client sends. */
export type EmployeeCreateInput = z.input<typeof employeeCreateSchema>;
export type EmployeeUpdateInput = z.input<typeof employeeUpdateSchema>;
/** What the server works with after validation and normalisation. */
export type EmployeeCreateData = z.output<typeof employeeCreateSchema>;
export type EmployeeUpdateData = z.output<typeof employeeUpdateSchema>;
export type EmployeeListQuery = z.output<typeof employeeListQuerySchema>;
export type EmployeeListParams = Partial<EmployeeListQuery>;
export type EmployeeFilterQuery = z.output<typeof employeeFilterQuerySchema>;
export type EmployeeExportQuery = z.output<typeof employeeExportQuerySchema>;
