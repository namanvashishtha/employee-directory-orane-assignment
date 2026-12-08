import type { EmployeeListQuery, EmployeeSortField, SortOrder } from '@ed/shared';
import type { PrismaClient } from '../../db/prisma';
import type { Prisma } from '../../generated/prisma/client';

const employeeInclude = {
  department: { select: { id: true, name: true } },
} satisfies Prisma.EmployeeInclude;

export type EmployeeRecord = Prisma.EmployeeGetPayload<{ include: typeof employeeInclude }>;

/** Writable columns (everything except identity, version and timestamps managed here or by the DB). */
export type EmployeeWriteData = Pick<
  Prisma.EmployeeUncheckedCreateInput,
  'firstName' | 'lastName' | 'email' | 'departmentId' | 'dateOfJoining' | 'status' | 'deactivatedAt'
>;

/**
 * Persistence for employees. Knows about Prisma and SQL concerns (filters,
 * ordering, conditional updates); knows nothing about HTTP.
 */
export class EmployeeRepository {
  constructor(private readonly db: PrismaClient) {}

  async list(query: EmployeeListQuery): Promise<{ items: EmployeeRecord[]; total: number }> {
    const where = buildWhere(query);
    const [items, total] = await this.db.$transaction([
      this.db.employee.findMany({
        where,
        include: employeeInclude,
        orderBy: buildOrderBy(query.sort, query.order),
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.db.employee.count({ where }),
    ]);
    return { items, total };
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

  create(data: EmployeeWriteData & { employeeId: string }): Promise<EmployeeRecord> {
    return this.db.employee.create({ data, include: employeeInclude });
  }

  /**
   * Optimistic locking: the UPDATE only matches if the row still has the version the
   * client loaded. Returns false when someone else saved first (or the row is gone).
   */
  async updateIfVersionMatches(
    id: number,
    version: number,
    data: EmployeeWriteData,
  ): Promise<boolean> {
    const { count } = await this.db.employee.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 } },
    });
    return count === 1;
  }

  /**
   * Conditional state transition: only an ACTIVE row is changed, so concurrent
   * deactivations cannot overwrite the original deactivation timestamp.
   */
  async deactivateIfActive(id: number, at: Date): Promise<boolean> {
    const { count } = await this.db.employee.updateMany({
      where: { id, status: 'ACTIVE' },
      data: { status: 'INACTIVE', deactivatedAt: at, version: { increment: 1 } },
    });
    return count === 1;
  }
}

/**
 * Search: every whitespace-separated term must match first name, last name,
 * email or employee ID (case-insensitive). So "aarav sharma" finds Aarav Sharma
 * even though no single column contains the full name.
 */
function buildWhere(query: EmployeeListQuery): Prisma.EmployeeWhereInput {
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

/** Sort keys come from a whitelist (validated enum); `id` is a final tie-breaker so pages are stable. */
function buildOrderBy(
  sort: EmployeeSortField,
  order: SortOrder,
): Prisma.EmployeeOrderByWithRelationInput[] {
  const byName: Prisma.EmployeeOrderByWithRelationInput[] = [
    { firstName: order },
    { lastName: order },
  ];
  const primary: Record<EmployeeSortField, Prisma.EmployeeOrderByWithRelationInput[]> = {
    employeeId: [{ employeeId: order }],
    name: byName,
    email: [{ email: order }],
    department: [{ department: { name: order } }, { firstName: 'asc' }, { lastName: 'asc' }],
    dateOfJoining: [{ dateOfJoining: order }],
    status: [{ status: order }, { firstName: 'asc' }, { lastName: 'asc' }],
  };
  return [...primary[sort], { id: 'asc' }];
}
