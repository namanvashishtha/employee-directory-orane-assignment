import type { EmployeeStatus } from './employee.schema';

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

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface DataResponse<T> {
  data: T;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PageMeta;
}

export const ErrorCode = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  MALFORMED_REQUEST: 'MALFORMED_REQUEST',
  NOT_FOUND: 'NOT_FOUND',
  METHOD_NOT_ALLOWED: 'METHOD_NOT_ALLOWED',
  DUPLICATE_VALUE: 'DUPLICATE_VALUE',
  STALE_VERSION: 'STALE_VERSION',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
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
