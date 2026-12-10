import type {
  CursorPaginatedResponse,
  Department,
  Employee,
  EmployeeCreateData,
  EmployeeEvent,
  EmployeeExportQuery,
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
import type { RequestContext } from '../../lib/request-context';
import type { DepartmentRepository } from '../departments/department.repository';
import { creationChanges, diffChanges, snapshotOf, updateEventType } from './employee-audit';
import { toEmployeeDto, toEmployeeEventDto } from './employee.mapper';
import { decodeCursor, encodeCursor } from './employee-order';
import type { EmployeeRecord, EmployeeRepository } from './employee.repository';

/** Rows per database query while exporting: one batch is in memory at a time. */
export const EXPORT_BATCH_SIZE = 500;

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

  /** Offset paging by default; keyset paging when the query carries a `cursor`. */
  async list(
    query: EmployeeListQuery,
  ): Promise<PaginatedResponse<Employee> | CursorPaginatedResponse<Employee>> {
    const { sort, order, pageSize } = query;
    const nextCursorAfter = (items: EmployeeRecord[], hasMore: boolean) =>
      hasMore && items.length > 0 ? encodeCursor(items.at(-1)!, sort, order) : null;

    if (query.cursor !== undefined) {
      const position = decodeCursor(query.cursor, sort, order);
      if (!position) {
        throw new ValidationError([
          {
            field: 'cursor',
            message: 'cursor is not valid for this sort and order; start again without it',
          },
        ]);
      }
      // One extra row tells us whether another page exists, without a COUNT(*).
      const rows = await this.employees.findAfter(query, position, pageSize + 1);
      const items = rows.slice(0, pageSize);
      return {
        data: items.map(toEmployeeDto),
        meta: { pageSize, nextCursor: nextCursorAfter(items, rows.length > pageSize) },
      };
    }

    const { items, total } = await this.employees.findPage(query, {
      skip: (query.page - 1) * pageSize,
      take: pageSize,
    });
    return {
      data: items.map(toEmployeeDto),
      meta: {
        page: query.page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
        nextCursor: nextCursorAfter(items, query.page * pageSize < total),
      },
    };
  }

  /** Every employee the list would show for these filters, in the same order, batch by batch. */
  async *exportBatches(query: EmployeeExportQuery): AsyncGenerator<Employee[]> {
    for await (const batch of this.employees.batches(query, EXPORT_BATCH_SIZE)) {
      yield batch.map(toEmployeeDto);
    }
  }

  async getById(id: number): Promise<Employee> {
    return toEmployeeDto(await this.findOrThrow(id));
  }

  async listEvents(id: number): Promise<EmployeeEvent[]> {
    await this.findOrThrow(id);
    return (await this.employees.findEvents(id)).map(toEmployeeEventDto);
  }

  async create(input: EmployeeCreateData, context: RequestContext): Promise<Employee> {
    const department = await this.requireDepartment(input.departmentId);
    await this.assertUnique({ employeeId: input.employeeId, email: input.email });

    const record = await this.employees.create(
      {
        employeeId: input.employeeId,
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email,
        departmentId: input.departmentId,
        dateOfJoining: toDbDate(input.dateOfJoining),
        status: input.status,
        deactivatedAt: input.status === 'INACTIVE' ? this.now() : null,
      },
      {
        type: 'CREATED',
        ...context,
        changes: creationChanges({ ...input, department: department.name }),
      },
    );
    return toEmployeeDto(record);
  }

  async update(id: number, input: EmployeeUpdateData, context: RequestContext): Promise<Employee> {
    const { version, employeeId: _immutable, ...fields } = input;
    const current = await this.findOrThrow(id);

    // Fail fast on a stale form, before reporting anything else about its contents.
    if (current.version !== version) throw new StaleVersionError();

    const department = await this.requireDepartment(fields.departmentId);
    const before = snapshotOf(current);
    const changes = diffChanges(before, {
      employeeId: current.employeeId,
      firstName: fields.firstName,
      lastName: fields.lastName,
      email: fields.email,
      department: department.name,
      dateOfJoining: fields.dateOfJoining,
      status: fields.status,
    });

    // Saving an unchanged form is a no-op: no write, no new version, nothing to audit.
    if (Object.keys(changes).length === 0) return toEmployeeDto(current);

    await this.assertUnique({ email: fields.email }, id);

    const saved = await this.employees.updateIfVersionMatches(
      id,
      version,
      {
        firstName: fields.firstName,
        lastName: fields.lastName,
        email: fields.email,
        departmentId: fields.departmentId,
        dateOfJoining: toDbDate(fields.dateOfJoining),
        status: fields.status,
        deactivatedAt: this.deactivatedAtFor(current, fields.status),
      },
      { type: updateEventType(current.status, fields.status), ...context, changes },
    );
    // Someone saved between our read and our write: their change wins, the client must reload.
    if (!saved) throw new StaleVersionError();

    return this.getById(id);
  }

  /** Soft state change, never a delete. Idempotent: deactivating an inactive employee is a no-op. */
  async deactivate(id: number, context: RequestContext): Promise<Employee> {
    const current = await this.findOrThrow(id);
    if (current.status === 'INACTIVE') return toEmployeeDto(current);

    await this.employees.deactivateIfActive(id, this.now(), {
      type: 'DEACTIVATED',
      ...context,
      changes: { status: { from: 'ACTIVE', to: 'INACTIVE' } },
    });
    return this.getById(id);
  }

  private async findOrThrow(id: number): Promise<EmployeeRecord> {
    const record = await this.employees.findById(id);
    if (!record) throw new NotFoundError(`Employee with id ${id} was not found.`);
    return record;
  }

  private async requireDepartment(departmentId: number): Promise<Department> {
    const department = await this.departments.findById(departmentId);
    if (!department) {
      throw new ValidationError([{ field: 'departmentId', message: 'Department does not exist' }]);
    }
    return department;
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
