/**
 * GC-Stats - data-explorer guard
 *
 * What every query and question goes through: one at a time per client, a
 * number of requests and a total query time per window, and the low priority
 * gate shared with OpenData, which delays queries when the site is loaded. Every
 * run is logged for /admin/data-explorer. Server only.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { openDataDb } from "@gc-stats/db/client";
import { dataExplorerRequestLog, rateLimitCounters } from "@gc-stats/db";
import { getClientIp } from "@/lib/client-ip";
import { hashClient } from "@/lib/opendata/metrics";
import { acquireSlot, currentPressure, hasQueueRoom } from "@/lib/opendata/pressure";
import { checkRateLimit } from "@/lib/rate-limit";
import { checkRateLimitDb, getRateLimitCount, getRateLimitRetryAfterDb } from "@/lib/rate-limit-db";
import { getExplorerConfig } from "./config";
import type { ExplorerTier } from "./config-shared";
import { logError } from "@/lib/monitoring/log-error";

export type RunKind = "builder" | "question" | "api";
export type Refusal = "concurrent" | "rateLimited" | "durationLimited";
export type RunOutcome = "ok" | "rate_limited" | "duration_limited" | "concurrent" | "shed" | "rejected" | "error";

const HOUR_MS = 60 * 60_000;
// The running query ends long before its lease does.
const CONCURRENT_RETRY_SECONDS = 5;
// Frees the client if the process died mid run. Longer than a model call and a Cube query together.
const LEASE_MS = 3 * 60_000;

const OUTCOMES: Record<Refusal, RunOutcome> = { concurrent: "concurrent", rateLimited: "rate_limited", durationLimited: "duration_limited" };

export type RunTracker = {
  /** To check before paying for a model call. False when the query queue is full, and the run is logged as shed. */
  hasRoom: () => boolean;
  /** The model gave no usable answer: the run is logged as an error. */
  modelFailed: () => void;
  /** Runs a database query in a low priority slot and counts its time. Null when the queue is full. */
  query: <T extends { rows: unknown[] }>(load: () => Promise<T>) => Promise<T | null>;
};

type Result = { status: "ok" } | { status: "invalid" } | { status: "error"; code: string };

const counterKey = (name: "minute" | "hour" | "time", client: string) => `data-explorer:${name}:${client}`;

/** What a client spent of each window, read without consuming anything. */
export async function getRunUsage(client: string): Promise<{ lastMinute: number; lastHour: number; querySecondsLastHour: number }> {
  const [lastMinute, lastHour, queryMs] = await Promise.all([
    getRateLimitCount(counterKey("minute", client), 60_000),
    getRateLimitCount(counterKey("hour", client), HOUR_MS),
    getRateLimitCount(counterKey("time", client), HOUR_MS),
  ]);
  return { lastMinute, lastHour, querySecondsLastHour: Math.round(queryMs / 100) / 10 };
}

export async function withExplorerRun<T extends Result>(
  kind: RunKind,
  { userId, tier, client: clientId }: { userId: string | null; tier: ExplorerTier; client?: string },
  run: (tracker: RunTracker) => Promise<T>,
): Promise<T | { status: "error"; code: Refusal; retryAfter: number }> {
  const startedAt = Date.now();
  const ipHash = hashClient(getClientIp(await headers()));
  // `client` overrides who the limits are counted for, when there is no account.
  const client = userId ?? clientId ?? `ip:${ipHash}`;
  // Logged under the organization or key too, so that its servers are one client in the monitoring.
  const clientHash = clientId?.slice(0, 16) ?? ipHash;
  const stats = { queryMs: 0, queueMs: 0, rowCount: 0, shed: false, modelFailed: false };

  const log = (outcome: RunOutcome) =>
    void openDataDb
      .insert(dataExplorerRequestLog)
      .values({
        kind,
        outcome,
        tier,
        durationMs: Date.now() - startedAt,
        queryMs: stats.queryMs,
        queueMs: stats.queueMs,
        rowCount: stats.rowCount,
        userId,
        clientHash,
        pressure: currentPressure(),
      })
      .catch((error) => logError("[data-explorer] request log write failed: %o", error));

  const refuse = (code: Refusal, retryAfter: number) => {
    log(OUTCOMES[code]);
    return { status: "error" as const, code, retryAfter };
  };

  const lease = `data-explorer:running:${client}`;
  if (!(await checkRateLimit(lease, LEASE_MS, 1, 1, openDataDb))) return refuse("concurrent", CONCURRENT_RETRY_SECONDS);

  const timeKey = counterKey("time", client);
  try {
    const limits = (await getExplorerConfig()).limits[tier];
    for (const [name, windowMs, max] of [
      ["minute", 60_000, limits.perMinute],
      ["hour", HOUR_MS, limits.perHour],
    ] as const) {
      const key = counterKey(name, client);
      if (!(await checkRateLimit(key, windowMs, max, 1, openDataDb))) return refuse("rateLimited", await getRateLimitRetryAfterDb(key, windowMs));
    }
    // A cost of 0 reads the counter: allowed while some of the time budget is left.
    if (!(await checkRateLimit(timeKey, HOUR_MS, limits.secondsPerHour * 1000 - 1, 0, openDataDb)))
      return refuse("durationLimited", await getRateLimitRetryAfterDb(timeKey, HOUR_MS));

    const result = await run({
      hasRoom: () => {
        const room = hasQueueRoom();
        if (!room) stats.shed = true;
        return room;
      },
      modelFailed: () => {
        stats.modelFailed = true;
      },
      query: async (load) => {
        const slot = await acquireSlot();
        if (!slot) {
          stats.shed = true;
          return null;
        }
        stats.queueMs = slot.queueMs;
        const from = Date.now();
        try {
          const data = await load();
          stats.rowCount = data.rows.length;
          return data;
        } finally {
          stats.queryMs = Math.max(Date.now() - from, 1);
          slot.release();
        }
      },
    });

    const failed = stats.modelFailed || ("code" in result && (result.code === "failed" || result.code === "unavailable"));
    log(stats.shed ? "shed" : result.status === "ok" ? "ok" : failed ? "error" : "rejected");
    return result;
  } finally {
    // Failed and timed out queries cost the database too.
    if (stats.queryMs > 0) {
      await checkRateLimitDb(timeKey, HOUR_MS, Number.MAX_SAFE_INTEGER, stats.queryMs, openDataDb).catch((error) =>
        logError("[data-explorer] query time not counted: %o", error),
      );
    }
    await openDataDb
      .delete(rateLimitCounters)
      .where(eq(rateLimitCounters.key, lease))
      .catch((error) => logError("[data-explorer] lease not released: %o", error));
  }
}
