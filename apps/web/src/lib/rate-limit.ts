/**
 * GC-Stats - rate-limit
 *
 * Shared rate limit entry point: Postgres fixed window (see rate-limit-db.ts),
 * shared by every replica. An in-memory counter would be per pod and multiply
 * the limit by the replica count.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { checkRateLimitDb, getRateLimitRetryAfterDb, isRateLimitSpentDb } from "@/lib/rate-limit-db";

/** Returns true when the call is allowed. `cost` lets heavier calls consume more of the window, at most all of it. */
export async function checkRateLimit(key: string, windowMs: number, max: number, cost = 1, client?: Parameters<typeof checkRateLimitDb>[4]): Promise<boolean> {
  return checkRateLimitDb(key, windowMs, max, Math.min(cost, Math.max(max, 1)), client);
}

/** True when a call would be refused, without consuming anything. */
export async function isRateLimitSpent(key: string, windowMs: number, max: number): Promise<boolean> {
  return isRateLimitSpentDb(key, windowMs, max);
}

/** Seconds left before the current window of `key` resets. */
export async function getRateLimitRetryAfter(key: string, windowMs: number): Promise<number> {
  return getRateLimitRetryAfterDb(key, windowMs);
}
