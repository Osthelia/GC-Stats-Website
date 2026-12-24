/**
 * GC-Stats - visit-count
 *
 * Counts daily visitors on the server, without anything in their browser, for
 * the carbon report of Osthelia. Real visitors and bots are counted apart, only
 * totals are sent. Off unless OSTHELIA_API_URL and OSTHELIA_CARBON_TOKEN are set.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { createHmac } from "node:crypto";
import * as Sentry from "@sentry/nextjs";
import { inArray, lt, sql } from "drizzle-orm";
import { isbot } from "isbot";
import { db } from "@gc-stats/db/client";
import { visitHashes } from "@gc-stats/db";
import { getClientIp } from "./client-ip";

const SERVICE = "gc-stats";
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_SEEN = 100_000;

// Spares a database write for the visitors this process already saved.
const seen = new Set<string>();

const toDay = (date: Date) => date.toISOString().slice(0, 10);

function config() {
  const url = process.env.OSTHELIA_API_URL;
  const token = process.env.OSTHELIA_CARBON_TOKEN;
  return url && token ? { url, token } : null;
}

export function toVisitHash(headers: Headers, day: string, key: string) {
  const agent = headers.get("user-agent") ?? "";
  const hash = createHmac("sha256", key)
    .update(`${day}\n${getClientIp(headers)}\n${agent}`)
    .digest("hex");
  return { day, hash, bot: !agent || isbot(agent) };
}

/** Never throws, a page must not fail because of its count. */
export async function recordVisit(headers: Headers, now = new Date()): Promise<void> {
  const settings = config();
  if (!settings) return;
  const visit = toVisitHash(headers, toDay(now), settings.token);
  if (seen.has(visit.hash)) return;
  try {
    await db.insert(visitHashes).values(visit).onConflictDoNothing();
    if (seen.size >= MAX_SEEN) seen.clear();
    seen.add(visit.hash);
  } catch (error) {
    console.error("[visit-count] visit not recorded", error);
    Sentry.captureException(error);
  }
}

/** Sends the two last full days (a day sent again replaces itself), then forgets the older hashes. */
export async function sendVisitCounts(now = new Date()): Promise<string> {
  const daysAgo = (count: number) => toDay(new Date(now.getTime() - count * DAY_MS));
  // Pruned first, so a failing send never keeps hashes longer.
  await db.delete(visitHashes).where(lt(visitHashes.day, daysAgo(2)));
  const settings = config();
  if (!settings) return "skipped, Osthelia is not configured";

  const totals = await db
    .select({
      day: visitHashes.day,
      visits: sql`count(*) filter (where not ${visitHashes.bot})`.mapWith(Number),
      bots: sql`count(*) filter (where ${visitHashes.bot})`.mapWith(Number),
    })
    .from(visitHashes)
    .where(inArray(visitHashes.day, [daysAgo(2), daysAgo(1)]))
    .groupBy(visitHashes.day);

  for (const total of totals) {
    const response = await fetch(new URL("/api/carbon/visits", settings.url), {
      method: "POST",
      headers: { Authorization: `Bearer ${settings.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ service: SERVICE, ...total }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`Osthelia answered ${response.status}`);
  }
  return `sent ${totals.length} day(s) of visit counts`;
}
