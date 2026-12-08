/**
 * Calendar-date helpers.
 *
 * Date of joining is a *calendar date*, not an instant in time. We keep it as an
 * ISO `YYYY-MM-DD` string everywhere (API, UI, validation) and only build `Date`
 * objects in UTC, so a user's or server's local timezone can never shift the day.
 */

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** True when `value` is `YYYY-MM-DD` and names a real calendar day (rejects 2025-02-30). */
export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/** Today's date in UTC as `YYYY-MM-DD`. */
export function todayIsoDate(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Adds whole years to an ISO date (UTC), clamping Feb 29 to Feb 28 when needed. */
export function addYearsIsoDate(isoDate: string, years: number): string {
  const [year, month, day] = isoDate.split('-').map(Number) as [number, number, number];
  const target = new Date(Date.UTC(year + years, month - 1, day));
  if (target.getUTCMonth() !== month - 1) target.setUTCDate(0); // rolled over (Feb 29 -> Mar 1)
  return target.toISOString().slice(0, 10);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Formats an ISO date for display, e.g. `2025-04-15` -> `15 Apr 2025`. Pure string
 * work: no Date object, so no timezone can shift the day, and output is identical
 * in every browser and locale.
 */
export function formatIsoDate(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) return isoDate;
  const [year, month, day] = isoDate.split('-') as [string, string, string];
  return `${day} ${MONTHS[Number(month) - 1]} ${year}`;
}
