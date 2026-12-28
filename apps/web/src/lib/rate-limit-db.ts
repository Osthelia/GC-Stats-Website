/**
 * GC-Stats - rate-limit-db
 *
 * Postgres-backed fixed-window rate limit, shared by every replica (a per-pod
 * in-memory counter would be trivially bypassed). One atomic UPSERT does the
 * reset-or-increment, safe under concurrent requests.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { sql } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { rateLimitCounters } from "@gc-stats/db";

/**
 * Fixed-window rate limit backed by Postgres. The replicas share no memory, so
 * the counter lives in the database (lib/auth-throttle.ts,
 * lib/api/v1/rate-limit.ts); a pooled round-trip makes a real row cheap enough
 * to be the source of truth.
 *
 * Single atomic UPSERT: resets the counter if the window has expired,
 * otherwise increments it — no separate read-then-write, safe under
 * concurrent requests. Rows are pruned by the
 * prune-rate-limit-counters scheduled job. `client` picks the pool the
 * counter write runs on.
 */
export async function checkRateLimitDb(key: string, windowMs: number, max: number, cost = 1, client: typeof db = db): Promise<boolean> {
  const rows = await client
    .insert(rateLimitCounters)
    .values({ key, count: cost, windowStart: sql`now()` })
    .onConflictDoUpdate({
      target: rateLimitCounters.key,
      set: {
        count: sql`case when ${rateLimitCounters.windowStart} <= now() - (${windowMs}::text || ' milliseconds')::interval
          then ${cost} else ${rateLimitCounters.count} + ${cost} end`,
        windowStart: sql`case when ${rateLimitCounters.windowStart} <= now() - (${windowMs}::text || ' milliseconds')::interval
          then now() else ${rateLimitCounters.windowStart} end`,
      },
    })
    .returning({ count: rateLimitCounters.count });

  return (rows[0]?.count ?? 0) <= max;
}

/** Count of the current window of `key`, 0 once it expired. Reads only. */
export async function getRateLimitCount(key: string, windowMs: number): Promise<number> {
  const [row] = await db
    .select({ count: rateLimitCounters.count })
    .from(rateLimitCounters)
    .where(sql`${rateLimitCounters.key} = ${key} and ${rateLimitCounters.windowStart} > now() - (${windowMs}::text || ' milliseconds')::interval`)
    .limit(1);
  return row?.count ?? 0;
}

/** True when the current window has no room left. Reads only, nothing is consumed. */
export async function isRateLimitSpentDb(key: string, windowMs: number, max: number): Promise<boolean> {
  return (await getRateLimitCount(key, windowMs)) >= max;
}

/** Seconds left before the current window of `key` resets, at least 1. */
export async function getRateLimitRetryAfterDb(key: string, windowMs: number): Promise<number> {
  const [row] = await db
    .select({
      seconds: sql<number>`ceil(extract(epoch from ${rateLimitCounters.windowStart} + (${windowMs}::text || ' milliseconds')::interval - now()))::int`,
    })
    .from(rateLimitCounters)
    .where(sql`${rateLimitCounters.key} = ${key}`)
    .limit(1);
  return Math.max(1, Number(row?.seconds ?? 1));
}
