import {
  EMPLOYEE_SORT_FIELDS,
  EMPLOYEE_STATUSES,
  SORT_ORDERS,
  isValidIsoDate,
  type EmployeeSortField,
  type EmployeeStatus,
  type SortOrder,
} from '@ed/shared';
import { z } from 'zod';
import type { Prisma } from '../../generated/prisma/client';
import { fromDbDate, toDbDate } from '../../lib/db-date';

/*
 * List ordering, and keyset ("seek") pagination on top of it.
 *
 * Every sort is a list of keys that ends with `id`, so the order is total: no two rows tie,
 * and the key values of a page's last row say exactly where the page ended. The next page is
 * then "rows after these values", which an index answers by seeking straight to the spot.
 * OFFSET n instead reads and throws away n rows, so deep pages get slower and slower, and a
 * row inserted meanwhile shifts every later page.
 */

type SortKey =
  | 'employeeId'
  | 'firstName'
  | 'lastName'
  | 'email'
  | 'department'
  | 'dateOfJoining'
  | 'status'
  | 'id';

interface SortTerm {
  key: SortKey;
  direction: SortOrder;
}

/** A row's values for each sort term, in order: where a page ends. */
export type Position = Array<string | number>;

/** Fields a position can be read from (an employee record with its department). */
export interface SortableRecord {
  id: number;
  employeeId: string;
  firstName: string;
  lastName: string;
  email: string;
  dateOfJoining: Date;
  status: EmployeeStatus;
  department: { name: string };
}

/**
 * The sort keys behind each sortable column. Ties on department or status are broken by
 * name A–Z whichever way the column is sorted, which reads naturally. `id` is the final
 * tie-breaker and continues the direction of the key before it, so the name sort maps onto
 * the (first_name, last_name, id) index whether it runs forwards or backwards.
 */
export function sortTerms(sort: EmployeeSortField, order: SortOrder): SortTerm[] {
  const byName: SortTerm[] = [
    { key: 'firstName', direction: 'asc' },
    { key: 'lastName', direction: 'asc' },
  ];
  const primary: Record<EmployeeSortField, SortTerm[]> = {
    employeeId: [{ key: 'employeeId', direction: order }],
    name: [
      { key: 'firstName', direction: order },
      { key: 'lastName', direction: order },
    ],
    email: [{ key: 'email', direction: order }],
    department: [{ key: 'department', direction: order }, ...byName],
    dateOfJoining: [{ key: 'dateOfJoining', direction: order }],
    status: [{ key: 'status', direction: order }, ...byName],
  };
  const terms = primary[sort];
  return [...terms, { key: 'id', direction: terms.at(-1)!.direction }];
}

export function orderByFor(terms: SortTerm[]): Prisma.EmployeeOrderByWithRelationInput[] {
  return terms.map(({ key, direction }) =>
    key === 'department' ? { department: { name: direction } } : { [key]: direction },
  );
}

export function positionOf(record: SortableRecord, terms: SortTerm[]): Position {
  return terms.map(({ key }) => {
    switch (key) {
      case 'department':
        return record.department.name;
      case 'dateOfJoining':
        return fromDbDate(record.dateOfJoining);
      default:
        return record[key];
    }
  });
}

/**
 * Rows strictly after `position` in the order given by `terms`:
 *
 *     k1 > v1  OR  (k1 = v1 AND k2 > v2)  OR  (k1 = v1 AND k2 = v2 AND k3 > v3) ...
 *
 * ("<" for descending keys), plus a redundant `k1 >= v1` in front. PostgreSQL cannot turn
 * the OR chain into an index range, but it can use `k1 >= v1` to start the index scan at the
 * cursor; the chain then only filters out the few rows that share v1.
 */
export function afterPosition(terms: SortTerm[], position: Position): Prisma.EmployeeWhereInput {
  const branches = terms.map((term, index) => ({
    AND: [
      ...terms.slice(0, index).map((earlier, j) => condition(earlier.key, 'equals', position[j]!)),
      condition(term.key, term.direction === 'asc' ? 'gt' : 'lt', position[index]!),
    ],
  }));
  const [first] = terms;
  return {
    AND: [
      condition(first!.key, first!.direction === 'asc' ? 'gte' : 'lte', position[0]!),
      { OR: branches },
    ],
  };
}

type Operator = 'equals' | 'gt' | 'gte' | 'lt' | 'lte';

const filter = <T>(operator: Operator, value: T) =>
  ({ [operator]: value }) as { [K in Operator]?: T };

function condition(
  key: SortKey,
  operator: Operator,
  value: string | number,
): Prisma.EmployeeWhereInput {
  switch (key) {
    case 'id':
      return { id: filter(operator, Number(value)) };
    case 'dateOfJoining':
      return { dateOfJoining: filter(operator, toDbDate(String(value))) };
    case 'department':
      return { department: { name: filter(operator, String(value)) } };
    case 'status':
      // Enums support only equality in Prisma: compare by position in the enum instead.
      return { status: { in: statusesMatching(operator, value as EmployeeStatus) } };
    default:
      return { [key]: filter(operator, String(value)) };
  }
}

/**
 * PostgreSQL orders an enum by declaration order. EMPLOYEE_STATUSES lists the values in the
 * same order as the `employee_status` type (ACTIVE, INACTIVE).
 */
function statusesMatching(operator: Operator, value: EmployeeStatus): EmployeeStatus[] {
  const rank = EMPLOYEE_STATUSES.indexOf(value);
  return EMPLOYEE_STATUSES.filter((_, i) => {
    switch (operator) {
      case 'equals':
        return i === rank;
      case 'gt':
        return i > rank;
      case 'gte':
        return i >= rank;
      case 'lt':
        return i < rank;
      case 'lte':
        return i <= rank;
    }
  });
}

/* ---- Cursors: an opaque token for a position, tied to the sort it was made for ---------- */

const cursorSchema = z.object({
  s: z.enum(EMPLOYEE_SORT_FIELDS),
  o: z.enum(SORT_ORDERS),
  k: z.array(z.union([z.string(), z.number()])),
});

export function encodeCursor(
  record: SortableRecord,
  sort: EmployeeSortField,
  order: SortOrder,
): string {
  const payload = { s: sort, o: order, k: positionOf(record, sortTerms(sort, order)) };
  return Buffer.from(JSON.stringify(payload)).toString('base64url');
}

/**
 * Reads a cursor back. Returns null when it is malformed, was made for a different sort or
 * order, or its values do not fit the sort keys. A cursor is only a position, never trusted
 * for anything else: its values reach SQL as bound parameters like any other input.
 */
export function decodeCursor(
  cursor: string,
  sort: EmployeeSortField,
  order: SortOrder,
): Position | null {
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  const parsed = cursorSchema.safeParse(payload);
  if (!parsed.success || parsed.data.s !== sort || parsed.data.o !== order) return null;

  const terms = sortTerms(sort, order);
  const values = parsed.data.k;
  if (values.length !== terms.length) return null;
  const fits = terms.every(({ key }, i) => {
    const value = values[i];
    switch (key) {
      case 'id':
        return Number.isSafeInteger(value) && (value as number) > 0;
      case 'dateOfJoining':
        return typeof value === 'string' && isValidIsoDate(value);
      case 'status':
        return EMPLOYEE_STATUSES.includes(value as EmployeeStatus);
      default:
        return typeof value === 'string';
    }
  });
  return fits ? values : null;
}
