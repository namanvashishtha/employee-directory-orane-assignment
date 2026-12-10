import { describe, expect, it } from 'vitest';
import { toDbDate } from '../../src/lib/db-date';
import {
  afterPosition,
  decodeCursor,
  encodeCursor,
  orderByFor,
  sortTerms,
  type SortableRecord,
} from '../../src/modules/employees/employee-order';

const record: SortableRecord = {
  id: 42,
  employeeId: 'EMP042',
  firstName: 'Aarav',
  lastName: 'Sharma',
  email: 'aarav@example.com',
  dateOfJoining: toDbDate('2025-04-15'),
  status: 'ACTIVE',
  department: { name: 'Engineering' },
};

const encode = (payload: unknown) => Buffer.from(JSON.stringify(payload)).toString('base64url');

describe('sortTerms / orderByFor', () => {
  it('always ends with id, continuing the direction of the key before it', () => {
    expect(orderByFor(sortTerms('name', 'desc'))).toEqual([
      { firstName: 'desc' },
      { lastName: 'desc' },
      { id: 'desc' },
    ]);
    expect(orderByFor(sortTerms('department', 'desc'))).toEqual([
      { department: { name: 'desc' } },
      { firstName: 'asc' },
      { lastName: 'asc' },
      { id: 'asc' },
    ]);
  });
});

describe('cursors', () => {
  it('round-trip a position for the sort they were made for', () => {
    const cursor = encodeCursor(record, 'department', 'asc');
    expect(decodeCursor(cursor, 'department', 'asc')).toEqual([
      'Engineering',
      'Aarav',
      'Sharma',
      42,
    ]);
    expect(
      decodeCursor(encodeCursor(record, 'dateOfJoining', 'desc'), 'dateOfJoining', 'desc'),
    ).toEqual(['2025-04-15', 42]);
  });

  it('are rejected for another sort or order', () => {
    const cursor = encodeCursor(record, 'name', 'asc');
    expect(decodeCursor(cursor, 'email', 'asc')).toBeNull();
    expect(decodeCursor(cursor, 'name', 'desc')).toBeNull();
  });

  it.each([
    ['not base64 JSON', 'name', 'not-a-cursor'],
    ['wrong shape', 'name', encode({ hello: 'world' })],
    ['too few values', 'name', encode({ s: 'name', o: 'asc', k: ['Aarav', 42] })],
    ['a bad id', 'email', encode({ s: 'email', o: 'asc', k: ['a@b.c', -1] })],
    [
      'an invalid date',
      'dateOfJoining',
      encode({ s: 'dateOfJoining', o: 'asc', k: ['2025-02-30', 1] }),
    ],
    ['an unknown status', 'status', encode({ s: 'status', o: 'asc', k: ['DELETED', 'A', 'B', 1] })],
  ] as const)('reject a cursor with %s', (_label, sort, cursor) => {
    expect(decodeCursor(cursor, sort, 'asc')).toBeNull();
  });
});

describe('afterPosition', () => {
  it('builds "after these values" with a leading range bound for the index', () => {
    expect(afterPosition(sortTerms('email', 'desc'), ['m@example.com', 7])).toEqual({
      AND: [
        { email: { lte: 'm@example.com' } },
        {
          OR: [
            { AND: [{ email: { lt: 'm@example.com' } }] },
            { AND: [{ email: { equals: 'm@example.com' } }, { id: { lt: 7 } }] },
          ],
        },
      ],
    });
  });

  it('compares enum values by their declared order', () => {
    const where = afterPosition(sortTerms('status', 'asc'), ['ACTIVE', 'Aarav', 'Sharma', 1]);
    expect(where.AND).toContainEqual({ status: { in: ['ACTIVE', 'INACTIVE'] } }); // >= ACTIVE
    expect(JSON.stringify(where)).toContain('{"status":{"in":["INACTIVE"]}}'); // > ACTIVE
  });
});
