import {
  AUDITED_FIELDS,
  type AuditedField,
  type EmployeeChanges,
  type EmployeeEventType,
  type EmployeeStatus,
} from '@ed/shared';
import { fromDbDate } from '../../lib/db-date';
import type { EmployeeRecord } from './employee.repository';

/*
 * What the audit trail records about an employee. Values are stored as they read to a
 * person at the time of the change (the department's name, not its id), because the trail
 * must stay true even if reference data changes later.
 */

/** Every audited field's value as text. */
export type AuditSnapshot = Record<AuditedField, string>;

export function snapshotOf(record: EmployeeRecord): AuditSnapshot {
  return {
    employeeId: record.employeeId,
    firstName: record.firstName,
    lastName: record.lastName,
    email: record.email,
    department: record.department.name,
    dateOfJoining: fromDbDate(record.dateOfJoining),
    status: record.status,
  };
}

/** A new employee: every field's initial value. */
export function creationChanges(snapshot: AuditSnapshot): EmployeeChanges {
  return Object.fromEntries(
    AUDITED_FIELDS.map((field) => [field, { from: null, to: snapshot[field] }]),
  );
}

/** Only the fields whose value differs. An empty result means the update changes nothing. */
export function diffChanges(before: AuditSnapshot, after: AuditSnapshot): EmployeeChanges {
  return Object.fromEntries(
    AUDITED_FIELDS.filter((field) => before[field] !== after[field]).map((field) => [
      field,
      { from: before[field], to: after[field] },
    ]),
  );
}

/** Status changes are named for what they mean, so the trail can be scanned at a glance. */
export function updateEventType(before: EmployeeStatus, after: EmployeeStatus): EmployeeEventType {
  if (before === 'ACTIVE' && after === 'INACTIVE') return 'DEACTIVATED';
  if (before === 'INACTIVE' && after === 'ACTIVE') return 'REACTIVATED';
  return 'UPDATED';
}
