/**
 * GC-Stats - db-errors
 *
 * Reading Postgres errors that Drizzle wraps.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { DrizzleQueryError } from "drizzle-orm/errors";

/** Drizzle wraps the driver's error, so the Postgres code and constraint can sit on the error or on one of its causes. */
export function isUniqueViolation(err: unknown, constraint: string): boolean {
  for (let current: unknown = err; current; current = (current as { cause?: unknown }).cause) {
    const { code, constraint: name } = current as { code?: string; constraint?: string };
    if (code === "23505" && name === constraint) return true;
  }
  return false;
}

/** True for a failed query (Drizzle wraps it with the query and its cause) or an error raised by Postgres itself. */
export function isDatabaseError(err: unknown): boolean {
  for (let current: unknown = err; current; current = (current as { cause?: unknown }).cause) {
    if (current instanceof DrizzleQueryError) return true;
    const { code, severity } = current as { code?: unknown; severity?: unknown };
    if (typeof severity === "string" && typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) return true;
  }
  return false;
}
