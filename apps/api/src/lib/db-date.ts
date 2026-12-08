/*
 * Conversions for PostgreSQL `DATE` columns.
 *
 * Prisma represents a DATE as a JS Date at UTC midnight. Always converting in UTC
 * means the server's timezone can never turn 2025-04-15 into 2025-04-14.
 */

/** `2025-04-15` -> Date(2025-04-15T00:00:00.000Z) */
export function toDbDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

/** Date(2025-04-15T00:00:00.000Z) -> `2025-04-15` */
export function fromDbDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}
