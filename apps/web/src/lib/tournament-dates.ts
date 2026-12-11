/**
 * GC-Stats - tournament-dates
 *
 * Display of a tournament's dates. Both dates empty means the dates are unknown, a start date
 * alone shows its month, otherwise the full range.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

function parseCalendarDate(value: string): Date {
  return new Date(`${value.slice(0, 10)}T00:00:00Z`);
}

/**
 * Calendar dates carry no time of day, so they are formatted in UTC to never shift the day.
 * `unknownLabel` is the translated text shown when no date is set.
 */
export function formatTournamentDates(
  locale: string,
  startDate: string | null,
  endDate: string | null,
  options: { unknownLabel: string; dayFormat: Intl.DateTimeFormatOptions; separator?: string },
): string {
  if (!startDate && !endDate) return options.unknownLabel;
  const day = new Intl.DateTimeFormat(locale, { ...options.dayFormat, timeZone: "UTC" });
  if (startDate && endDate) return `${day.format(parseCalendarDate(startDate))}${options.separator ?? " → "}${day.format(parseCalendarDate(endDate))}`;
  const month = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
  return month.format(parseCalendarDate((startDate ?? endDate)!));
}

/** Year of a tournament's end (or start) date, null when the dates are unknown. */
export function tournamentYear(startDate: string | null, endDate: string | null): string | null {
  const value = endDate ?? startDate;
  return value ? value.slice(0, 4) : null;
}
