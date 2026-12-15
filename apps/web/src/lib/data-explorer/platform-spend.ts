/**
 * GC-Stats - data-explorer platform-spend
 *
 * What the platform's Infomaniak product cost this month, read from their
 * consumption API (no model is called), against our own budget. Infomaniak's
 * spending limit cannot go under 20, this one can. Server only.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { ModelCredentials } from "./nl-providers";

const DEFAULT_BUDGET = 10;
const CACHE_TTL_MS = 5 * 60_000;
const REQUEST_TIMEOUT_MS = 5000;

/** In the billing currency of the Infomaniak account. */
export function platformBudget(): number {
  const raw = process.env.GCS_DATA_EXPLORER_BUDGET?.trim();
  const budget = raw ? Number(raw) : Number.NaN;
  return Number.isFinite(budget) && budget >= 0 ? budget : DEFAULT_BUDGET;
}

// Infomaniak dates each entry at midnight, Swiss time.
const swissMonth = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit" });

export function monthSpend(entries: unknown, now = new Date()): number {
  if (!Array.isArray(entries)) throw new Error("Unexpected consumption payload");
  const month = swissMonth.format(now);
  return (entries as { date?: unknown; total_cost?: unknown }[]).reduce((total, entry) => {
    const date = Number(entry.date);
    const cost = Number(entry.total_cost);
    return Number.isFinite(date) && Number.isFinite(cost) && swissMonth.format(date * 1000) === month ? total + cost : total;
  }, 0);
}

let cached: { at: number; spend: number | null } | null = null;

export const resetPlatformSpendCache = () => {
  cached = null;
};

/** Null when it was never read. A failed read keeps the last known figure. */
export async function getPlatformSpend({ apiKey, productId }: ModelCredentials): Promise<number | null> {
  if (!productId) return null;
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.spend;
  let spend = cached?.spend ?? null;
  try {
    const response = await fetch(`https://api.infomaniak.com/1/ai/${encodeURIComponent(productId)}/consumptions?order_by=date&order=desc`, {
      headers: { authorization: `Bearer ${apiKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Infomaniak responded ${response.status}`);
    spend = monthSpend(((await response.json()) as { data?: unknown }).data);
  } catch (error) {
    console.warn("[data-explorer] platform consumption unreadable: %o", error);
  }
  cached = { at: Date.now(), spend };
  return spend;
}

/** An unreadable consumption does not block: the monthly number of questions still applies. */
export async function isPlatformBudgetSpent(credentials: ModelCredentials): Promise<boolean> {
  const spend = await getPlatformSpend(credentials);
  return spend !== null && spend >= platformBudget();
}
