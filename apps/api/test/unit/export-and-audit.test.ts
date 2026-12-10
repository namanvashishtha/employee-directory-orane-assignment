import { describe, expect, it } from 'vitest';
import {
  creationChanges,
  diffChanges,
  updateEventType,
  type AuditSnapshot,
} from '../../src/modules/employees/employee-audit';
import { escapeCsvCell } from '../../src/modules/employees/employee-csv';

describe('escapeCsvCell', () => {
  it.each([
    ['Aarav', 'Aarav'],
    ['Doe, Jr', '"Doe, Jr"'],
    ['say "hi"', '"say ""hi"""'],
    ['two\nlines', '"two\nlines"'],
    ['=1+2', "'=1+2"],
    ['+44 20', "'+44 20"],
    ['-5', "'-5"],
    ['@SUM(A1)', "'@SUM(A1)"],
    ['=HYPERLINK("x")', `"'=HYPERLINK(""x"")"`],
    ['', ''],
  ])('%j -> %s', (input, expected) => {
    expect(escapeCsvCell(input)).toBe(expected);
  });
});

const before: AuditSnapshot = {
  employeeId: 'EMP001',
  firstName: 'Aarav',
  lastName: 'Sharma',
  email: 'aarav@example.com',
  department: 'Engineering',
  dateOfJoining: '2025-04-15',
  status: 'ACTIVE',
};

describe('audit changes', () => {
  it('lists every initial value for a new employee', () => {
    expect(creationChanges(before)).toEqual({
      employeeId: { from: null, to: 'EMP001' },
      firstName: { from: null, to: 'Aarav' },
      lastName: { from: null, to: 'Sharma' },
      email: { from: null, to: 'aarav@example.com' },
      department: { from: null, to: 'Engineering' },
      dateOfJoining: { from: null, to: '2025-04-15' },
      status: { from: null, to: 'ACTIVE' },
    });
  });

  it('keeps only the fields that changed (none for an unchanged form)', () => {
    expect(diffChanges(before, { ...before, department: 'Sales', status: 'INACTIVE' })).toEqual({
      department: { from: 'Engineering', to: 'Sales' },
      status: { from: 'ACTIVE', to: 'INACTIVE' },
    });
    expect(diffChanges(before, { ...before })).toEqual({});
  });

  it('names status transitions', () => {
    expect(updateEventType('ACTIVE', 'INACTIVE')).toBe('DEACTIVATED');
    expect(updateEventType('INACTIVE', 'ACTIVE')).toBe('REACTIVATED');
    expect(updateEventType('ACTIVE', 'ACTIVE')).toBe('UPDATED');
  });
});
