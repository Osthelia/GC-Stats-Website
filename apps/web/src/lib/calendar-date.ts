/**
 * GC-Stats - calendar-date
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}/;

/**
 * Formats a calendar date (no time, no timezone) such as "2026-08-26", or "2026-08-26 00:00:00+00" (date part kept).
 * Anything else (empty, "infinity", an open range bound) gives the fallback instead of throwing.
 */
export function formatCalendarDate(format: Intl.DateTimeFormat, value: string | null | undefined, fallback = "-"): string {
  if (!value || !CALENDAR_DATE.test(value)) return fallback;
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isFinite(date.getTime()) ? format.format(date) : fallback;
}
