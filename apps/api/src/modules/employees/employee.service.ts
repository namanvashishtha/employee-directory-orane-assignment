import type {
  Employee,
  EmployeeCreateData,
  EmployeeListQuery,
  EmployeeStatus,
  EmployeeUpdateData,
  FieldError,
  PaginatedResponse,
} from '@ed/shared';
import {
  DuplicateValueError,
  NotFoundError,
  StaleVersionError,
  ValidationError,
} from '../../errors/app-error';
import { toDbDate } from '../../lib/db-date';
import type { DepartmentRepository } from '../departments/department.repository';
import { toEmployeeDto } from './employee.mapper';
import type { EmployeeRecord, EmployeeRepository } from './employee.repository';

/**
 * Business rules for employees. Input arrives already validated and normalised
 * (shared Zod schemas); this layer enforces the rules that need the database.
 */
export class EmployeeService {
  constructor(
    private readonly employees: EmployeeRepository,
    private readonly departments: DepartmentRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async list(query: EmployeeListQuery): Promise<PaginatedResponse<Employee>> {
    const { items, total } = await this.employees.list(query);
    return {
      data: items.map(toEmployeeDto),
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.ceil(total / query.pageSize),
      },
    };
  }

  async getById(id: number): Promise<Employee> {
    return toEmployeeDto(await this.findOrThrow(id));
  }

  async create(input: EmployeeCreateData): Promise<Employee> {
    await this.assertDepartmentExists(input.departmentId);
    await this.assertUnique({ employeeId: input.employeeId, email: input.email });

    const record = await this.employees.create({
      employeeId: input.employeeId,
      firstName: input.firstName,
      lastName: input.lastName,
      email: input.email,
      departmentId: input.departmentId,
      dateOfJoining: toDbDate(input.dateOfJoining),
      status: input.status,
      deactivatedAt: input.status === 'INACTIVE' ? this.now() : null,
    });
    return toEmployeeDto(record);
  }

  async update(id: number, input: EmployeeUpdateData): Promise<Employee> {
    const { version, employeeId: _immutable, ...fields } = input;
    const current = await this.findOrThrow(id);

    // Fail fast on a stale form, before reporting anything else about its contents.
    if (current.version !== version) throw new StaleVersionError();

    await this.assertDepartmentExists(fields.departmentId);
    await this.assertUnique({ email: fields.email }, id);

    const saved = await this.employees.updateIfVersionMatches(id, version, {
      firstName: fields.firstName,
      lastName: fields.lastName,
      email: fields.email,
      departmentId: fields.departmentId,
      dateOfJoining: toDbDate(fields.dateOfJoining),
      status: fields.status,
      deactivatedAt: this.deactivatedAtFor(current, fields.status),
    });
    // Someone saved between our read and our write: their change wins, the client must reload.
    if (!saved) throw new StaleVersionError();

    return this.getById(id);
  }

  /** Soft state change, never a delete. Idempotent: deactivating an inactive employee is a no-op. */
  async deactivate(id: number): Promise<Employee> {
    const current = await this.findOrThrow(id);
    if (current.status === 'INACTIVE') return toEmployeeDto(current);

    await this.employees.deactivateIfActive(id, this.now());
    return this.getById(id);
  }

  private async findOrThrow(id: number): Promise<EmployeeRecord> {
    const record = await this.employees.findById(id);
    if (!record) throw new NotFoundError(`Employee with id ${id} was not found.`);
    return record;
  }

  private async assertDepartmentExists(departmentId: number): Promise<void> {
    if (!(await this.departments.exists(departmentId))) {
      throw new ValidationError([{ field: 'departmentId', message: 'Department does not exist' }]);
    }
  }

  /**
   * Friendly pre-check that can report several duplicates at once. It is not the
   * guarantee: the unique indexes are, and a race that slips past this check is
   * mapped to the same 409 by the error handler.
   */
  private async assertUnique(values: { employeeId?: string; email: string }, excludeId?: number) {
    const conflicts = await this.employees.findUniqueConflicts(values, excludeId);
    const errors: FieldError[] = [];
    if (values.employeeId && conflicts.some((c) => c.employeeId === values.employeeId)) {
      errors.push({
        field: 'employeeId',
        message: 'An employee with this Employee ID already exists',
      });
    }
    if (conflicts.some((c) => c.email === values.email)) {
      errors.push({ field: 'email', message: 'An employee with this email already exists' });
    }
    if (errors.length > 0) throw new DuplicateValueError(errors);
  }

  /** Keeps `deactivatedAt` consistent with status (also enforced by a DB CHECK constraint). */
  private deactivatedAtFor(current: EmployeeRecord, nextStatus: EmployeeStatus): Date | null {
    if (nextStatus === 'ACTIVE') return null;
    return current.status === 'INACTIVE' ? current.deactivatedAt : this.now();
  }
}
