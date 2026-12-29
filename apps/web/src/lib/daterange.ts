/**
 * GC-Stats - daterange
 *
 * Postgres daterange values round-trip through drizzle as their literal
 * string form (e.g. "[2024-01-01,2024-06-01)" or "[2024-01-01,)" for an
 * open-ended/still-current period), see packages/db/src/schema/custom-types.ts.
 * These helpers parse and build that string form.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

// V1 migration sentinel for "date unknown" (never a real membership start).
const UNKNOWN_DATE_SENTINEL = "1900-01-01";

// Timestamp bounds come back quoted (`["2024-01-01 00:00:00+00",)`), date bounds do not.
function unquote(bound: string | undefined): string | null {
  return bound?.replace(/^"|"$/g, "") || null;
}

// Postgres stores `[1900-01-01,1900-01-01)` (start and end both unknown) as `empty`.
const EMPTY_RANGE = "empty";

export function rangeLower(range: string): string | null {
  if (range === EMPTY_RANGE) return UNKNOWN_DATE_SENTINEL;
  const match = range.match(/^[[(]([^,]*),/);
  return unquote(match?.[1]);
}

export function rangeUpper(range: string): string | null {
  if (range === EMPTY_RANGE) return UNKNOWN_DATE_SENTINEL;
  const match = range.match(/,([^\])]*)[\])]$/);
  return unquote(match?.[1]);
}

export function rangeIsOpen(range: string): boolean {
  return rangeUpper(range) === null;
}

/** `[from,)` — a period starting today with no end, i.e. "current". */
export function openRangeFrom(date: string): string {
  return `[${date},)`;
}

/** A calendar date as a `tstzrange` bound: midnight UTC, whatever the database session's timezone. Empty stays unbounded. */
export function utcDayBound(date: string | null): string {
  return date ? `${date} 00:00:00+00` : "";
}

/** `tstzrange` literal between two calendar dates, an empty one leaving that side unbounded. */
export function utcDayPeriod(from: string | null, until: string | null): string {
  return `[${utcDayBound(from)},${utcDayBound(until)})`;
}

/** Closes an open range at `until` (exclusive upper bound), keeping the original lower bound. */
export function closeRange(range: string, until: string): string {
  const lower = rangeLower(range);
  const effectiveUntil = lower && lower > until ? lower : until;
  return `[${lower ?? ""},${effectiveUntil})`;
}

export function isUnknownDate(date: string | null): boolean {
  return date === UNKNOWN_DATE_SENTINEL;
}

/** Last day covered by a period ending at `date` (exclusive upper bound). */
export function dayBefore(date: string): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** True when `until` is not after `from`. Both bounds at the "unknown" sentinel is a valid entry. */
export function isRangeOrderInvalid(from: string, until: string | null): boolean {
  if (!until) return false;
  if (from === UNKNOWN_DATE_SENTINEL && until === UNKNOWN_DATE_SENTINEL) return false;
  return until <= from;
}

/** "2024-01-01" -> "01/2024" — the compact month/year format roster listings show (mirrors V1's PivotDate::format(..., 'm/Y')). */
export function monthYear(date: string | null): string | null {
  if (!date) return null;
  const [y, m] = date.split("-");
  return y && m ? `${m}/${y}` : null;
}

/** Month/year display for roster listings, surfacing the "1900" sentinel as `unknownLabel` instead of a fake date and any true absence as "-". */
export function displayMonthYear(date: string | null, unknownLabel: string): string {
  if (isUnknownDate(date)) return unknownLabel;
  return monthYear(date) ?? "-";
}
