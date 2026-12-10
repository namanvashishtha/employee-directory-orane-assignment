import type { Employee } from '@ed/shared';

/*
 * CSV export format (RFC 4180): comma-separated, CRLF line endings, fields quoted when they
 * contain a comma, quote or line break.
 */

const COLUMNS: ReadonlyArray<readonly [header: string, value: (employee: Employee) => string]> = [
  ['Employee ID', (e) => e.employeeId],
  ['First name', (e) => e.firstName],
  ['Last name', (e) => e.lastName],
  ['Email', (e) => e.email],
  ['Department', (e) => e.department.name],
  ['Date of joining', (e) => e.dateOfJoining],
  ['Status', (e) => (e.status === 'ACTIVE' ? 'Active' : 'Inactive')],
  ['Deactivated at', (e) => e.deactivatedAt ?? ''],
  ['Created at', (e) => e.createdAt],
  ['Updated at', (e) => e.updatedAt],
];

/** Byte order mark: without it, Excel opens UTF-8 as a legacy code page and mangles "Zoë". */
export const CSV_BOM = '﻿';

export function csvHeader(): string {
  return toCsvLine(COLUMNS.map(([header]) => header));
}

export function toCsvRow(employee: Employee): string {
  return toCsvLine(COLUMNS.map(([, value]) => value(employee)));
}

/**
 * Escapes one cell. Spreadsheet apps treat a cell starting with = + - @ (or tab / carriage
 * return) as a formula, so a name like `=HYPERLINK(...)` would run when the file is opened
 * ("CSV injection", OWASP). Such cells are prefixed with an apostrophe so they stay text.
 */
export function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

function toCsvLine(cells: string[]): string {
  return `${cells.map(escapeCsvCell).join(',')}\r\n`;
}
