/**
 * GC-Stats - Caught error logging
 *
 * Uncaught errors reach Sentry on their own (see instrumentation.ts). An error the code catches only
 * reaches the server log, so the database ones are sent from here.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */
import { captureException } from "@sentry/nextjs";
import { isDatabaseError } from "@/lib/db-errors";

export function captureDatabaseError(error: unknown) {
  if (isDatabaseError(error)) captureException(error);
}

/** `console.error` for a caught error, which also sends it to Sentry when it comes from the database. */
export function logError(message: string, ...args: unknown[]) {
  console.error(message, ...args);
  captureDatabaseError(args.at(-1));
}
