import type { Employee } from '@ed/shared';
import { fromDbDate } from '../../lib/db-date';
import type { EmployeeRecord } from './employee.repository';

/** Database record -> API representation (the contract in @ed/shared). */
export function toEmployeeDto(record: EmployeeRecord): Employee {
  return {
    id: record.id,
    employeeId: record.employeeId,
    firstName: record.firstName,
    lastName: record.lastName,
    fullName: `${record.firstName} ${record.lastName}`,
    email: record.email,
    department: { id: record.department.id, name: record.department.name },
    dateOfJoining: fromDbDate(record.dateOfJoining),
    status: record.status,
    deactivatedAt: record.deactivatedAt?.toISOString() ?? null,
    version: record.version,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}
