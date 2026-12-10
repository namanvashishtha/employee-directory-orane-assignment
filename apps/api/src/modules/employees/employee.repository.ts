import type { EmployeeChanges, EmployeeEventType, EmployeeFilterQuery } from '@ed/shared';
import type { PrismaClient } from '../../db/prisma';
import type { Prisma } from '../../generated/prisma/client';
import { afterPosition, orderByFor, positionOf, sortTerms, type Position } from './employee-order';

const employeeInclude = {
  department: { select: { id: true, name: true } },
} satisfies Prisma.EmployeeInclude;

export type EmployeeRecord = Prisma.EmployeeGetPayload<{ include: typeof employeeInclude }>;
export type EmployeeEventRecord = Prisma.EmployeeEventGetPayload<object>;

/** Writable columns (everything except identity, version and timestamps managed here or by the DB). */
export type EmployeeWriteData = Pick<
  Prisma.EmployeeUncheckedCreateInput,
  'firstName' | 'lastName' | 'email' | 'departmentId' | 'dateOfJoining' | 'status' | 'deactivatedAt'
>;

/** An audit event to record together with a change. */
export interface NewEmployeeEvent {
  type: EmployeeEventType;
  actor: string;
  requestId: string | null;
  changes: EmployeeChanges;
}

/**
 * Persistence for employees. Knows about Prisma and SQL concerns (filters,
 * ordering, conditional updates, transactions); knows nothing about HTTP.
 *
 * Every write records its audit event in the same transaction as the change: either both
 * are committed or neither is, so the trail can never miss a change or describe one that
 * did not happen.
 */
export class EmployeeRepository {
  constructor(private readonly db: PrismaClient) {}

  /** Offset paging: one page plus the total number of matches. */
  async findPage(
    query: EmployeeFilterQuery,
    { skip, take }: { skip: number; take: number },
  ): Promise<{ items: EmployeeRecord[]; total: number }> {
    const where = buildWhere(query);
    const [items, total] = await this.db.$transaction([
      this.db.employee.findMany({
        where,
        include: employeeInclude,
        orderBy: orderByFor(sortTerms(query.sort, query.order)),
        skip,
        take,
      }),
      this.db.employee.count({ where }),
    ]);
    return { items, total };
  }

  /** Keyset paging: up to `take` rows after `position` (from the start when null). No COUNT. */
  findAfter(
    query: EmployeeFilterQuery,
    position: Position | null,
    take: number,
  ): Promise<EmployeeRecord[]> {
    const terms = sortTerms(query.sort, query.order);
    const where = buildWhere(query);
    return this.db.employee.findMany({
      where: position ? { AND: [where, afterPosition(terms, position)] } : where,
      include: employeeInclude,
      orderBy: orderByFor(terms),
      take,
    });
  }

  /**
   * Every matching row in list order, `batchSize` rows per query. Keyset paging keeps
   * each query as cheap as the first however far in it is, and only one batch is in
   * memory at a time, so this can walk a table of any size.
   */
  async *batches(query: EmployeeFilterQuery, batchSize: number): AsyncGenerator<EmployeeRecord[]> {
    const terms = sortTerms(query.sort, query.order);
    let position: Position | null = null;
    for (;;) {
      const rows = await this.findAfter(query, position, batchSize);
      if (rows.length > 0) yield rows;
      if (rows.length < batchSize) return;
      position = positionOf(rows.at(-1)!, terms);
    }
  }

  findById(id: number): Promise<EmployeeRecord | null> {
    return this.db.employee.findUnique({ where: { id }, include: employeeInclude });
  }

  /** Which of the given unique values are already used (optionally ignoring one employee). */
  findUniqueConflicts(values: { employeeId?: string; email: string }, excludeId?: number) {
    const or: Prisma.EmployeeWhereInput[] = [{ email: values.email }];
    if (values.employeeId) or.push({ employeeId: values.employeeId });
    return this.db.employee.findMany({
      where: { OR: or, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
      select: { employeeId: true, email: true },
    });
  }

  /** The audit trail of one employee, newest first. */
  findEvents(id: number): Promise<EmployeeEventRecord[]> {
    return this.db.employeeEvent.findMany({
      where: { employeeRecordId: id },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
    });
  }

  create(
    data: EmployeeWriteData & { employeeId: string },
    event: NewEmployeeEvent,
  ): Promise<EmployeeRecord> {
    return this.db.$transaction(async (tx) => {
      const record = await tx.employee.create({ data, include: employeeInclude });
      await recordEvent(tx, record.id, event);
      return record;
    });
  }

  /**
   * Optimistic locking: the UPDATE only matches if the row still has the version the
   * client loaded. Returns false when someone else saved first (or the row is gone);
   * then nothing is written, the audit event included.
   */
  updateIfVersionMatches(
    id: number,
    version: number,
    data: EmployeeWriteData,
    event: NewEmployeeEvent,
  ): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      const { count } = await tx.employee.updateMany({
        where: { id, version },
        data: { ...data, version: { increment: 1 } },
      });
      if (count !== 1) return false;
      await recordEvent(tx, id, event);
      return true;
    });
  }

  /**
   * Conditional state transition: only an ACTIVE row is changed, so concurrent
   * deactivations cannot overwrite the original deactivation timestamp, and only the
   * request that actually deactivated records the event.
   */
  deactivateIfActive(id: number, at: Date, event: NewEmployeeEvent): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      const { count } = await tx.employee.updateMany({
        where: { id, status: 'ACTIVE' },
        data: { status: 'INACTIVE', deactivatedAt: at, version: { increment: 1 } },
      });
      if (count !== 1) return false;
      await recordEvent(tx, id, event);
      return true;
    });
  }
}

function recordEvent(
  tx: Prisma.TransactionClient,
  employeeRecordId: number,
  event: NewEmployeeEvent,
) {
  return tx.employeeEvent.create({ data: { employeeRecordId, ...event } });
}

/**
 * Search: every whitespace-separated term must match first name, last name,
 * email or employee ID (case-insensitive). So "aarav sharma" finds Aarav Sharma
 * even though no single column contains the full name. Each term becomes
 * `ILIKE '%term%'` on four columns, served by the trigram indexes.
 */
function buildWhere(query: EmployeeFilterQuery): Prisma.EmployeeWhereInput {
  const terms = (query.search ?? '').split(/\s+/).filter(Boolean).map(escapeLikePattern);
  return {
    ...(query.departmentId ? { departmentId: query.departmentId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(terms.length > 0
      ? {
          AND: terms.map((term) => ({
            OR: [
              { firstName: { contains: term, mode: 'insensitive' as const } },
              { lastName: { contains: term, mode: 'insensitive' as const } },
              { email: { contains: term, mode: 'insensitive' as const } },
              { employeeId: { contains: term, mode: 'insensitive' as const } },
            ],
          })),
        }
      : {}),
  };
}

/**
 * Prisma's `contains` becomes `ILIKE '%term%'` without escaping, so a user typing
 * `%` or `_` would match everything. Escape LIKE metacharacters (backslash is
 * PostgreSQL's default LIKE escape character).
 */
function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_]/g, '\\$&');
}
