/**
 * GC-Stats - birthday
 *
 * Age and birthday of a person from their birth date (`YYYY-MM-DD`), both read on the UTC calendar of `now`.
 * Pass `todayIn(timeZone)` as `now` to count on the calendar of a viewer.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

export const MIN_BIRTH_DATE = "1900-01-01";

export type BirthDateError = "invalidDate" | "birthDateFuture" | "birthDateTooOld";

/** Today in `timeZone`, as an instant whose UTC calendar day is that date. */
export function todayIn(timeZone: string, now = new Date()): Date {
  // en-CA writes dates as YYYY-MM-DD.
  const date = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return new Date(`${date}T12:00:00Z`);
}

/** Server-side check of a typed birth date, an empty value is accepted by the callers. */
export function birthDateError(value: string, now = new Date()): BirthDateError | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "invalidDate";
  const date = new Date(`${value}T00:00:00Z`);
  // Rejects rolled over days such as 2001-02-30.
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return "invalidDate";
  if (value > now.toISOString().slice(0, 10)) return "birthDateFuture";
  if (value < MIN_BIRTH_DATE) return "birthDateTooOld";
  return null;
}

/** Month and day the birthday falls on in `year`, February 29th is celebrated on the 28th outside leap years. */
function anniversaryOf(birthDate: string, year: number): string {
  const monthDay = birthDate.slice(5);
  const isLeap = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;
  return monthDay === "02-29" && !isLeap ? "02-28" : monthDay;
}

export function isBirthday(birthDate: string, now = new Date()): boolean {
  return now.toISOString().slice(5, 10) === anniversaryOf(birthDate, now.getUTCFullYear());
}

export function ageOn(birthDate: string, now = new Date()): number {
  const year = now.getUTCFullYear();
  const reached = now.toISOString().slice(5, 10) >= anniversaryOf(birthDate, year);
  return year - Number(birthDate.slice(0, 4)) - (reached ? 0 : 1);
}
