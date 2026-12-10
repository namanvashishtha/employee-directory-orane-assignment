import type { EmployeeEventType, EmployeeStatus } from './employee.schema';

/* API contract: response shapes shared by the API (producer) and the web app (consumer). */

export interface Department {
  id: number;
  name: string;
}

export interface Employee {
  /** Database-generated primary key. */
  id: number;
  /** Business identifier, e.g. EMP001. Unique, immutable after creation. */
  employeeId: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  department: Department;
  /** Calendar date, `YYYY-MM-DD`. */
  dateOfJoining: string;
  status: EmployeeStatus;
  /** ISO timestamp of the latest deactivation; null while active. */
  deactivatedAt: string | null;
  /** Optimistic-locking token; send it back on update. */
  version: number;
  createdAt: string;
  updatedAt: string;
}

/** Offset paging (`?page=`): numbered pages with a total. */
export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  /** Continue after this page with keyset paging (`?cursor=`); null on the last page. */
  nextCursor: string | null;
}

/** Keyset paging (`?cursor=`): no total and no page numbers, just where to continue. */
export interface CursorPageMeta {
  pageSize: number;
  /** Pass as `cursor` to get the next page; null when there are no more rows. */
  nextCursor: string | null;
}

export interface DataResponse<T> {
  data: T;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PageMeta;
}

export interface CursorPaginatedResponse<T> {
  data: T[];
  meta: CursorPageMeta;
}

/** One audited field: its value before and after the change (null when it had none). */
export type FieldChange = { from: string | null; to: string | null };

/** Audited fields keyed by name, e.g. `{ lastName: { from: 'Sharma', to: 'Verma' } }`. */
export type EmployeeChanges = Partial<Record<AuditedField, FieldChange>>;

export const AUDITED_FIELDS = [
  'employeeId',
  'firstName',
  'lastName',
  'email',
  'department',
  'dateOfJoining',
  'status',
] as const;
export type AuditedField = (typeof AUDITED_FIELDS)[number];

/** An entry in an employee's audit trail (who changed what, when). Append-only. */
export interface EmployeeEvent {
  id: number;
  type: EmployeeEventType;
  /** Who made the change (`X-Actor` header, or `anonymous`). */
  actor: string;
  /** The request that made the change; matches the API logs and the `x-request-id` header. */
  requestId: string | null;
  /** For CREATED, every field's initial value (`from` is null). Otherwise only what changed. */
  changes: EmployeeChanges;
  occurredAt: string;
}

export const ErrorCode = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  MALFORMED_REQUEST: 'MALFORMED_REQUEST',
  NOT_FOUND: 'NOT_FOUND',
  METHOD_NOT_ALLOWED: 'METHOD_NOT_ALLOWED',
  DUPLICATE_VALUE: 'DUPLICATE_VALUE',
  STALE_VERSION: 'STALE_VERSION',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export interface FieldError {
  /** Request field the message belongs to, e.g. `email`. */
  field: string;
  message: string;
}

/** Error body (RFC 9457 Problem Details), served as `application/problem+json`. */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  code: ErrorCode;
  instance?: string;
  requestId?: string;
  errors?: FieldError[];
}
