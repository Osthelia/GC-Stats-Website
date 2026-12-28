/**
 * GC-Stats - rate-limit
 *
 * Rate limit of the API, on top of lib/rate-limit.ts.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { checkRateLimit as checkKeyedRateLimit, getRateLimitRetryAfter, isRateLimitSpent } from "@/lib/rate-limit";
import { PARTNER_WINDOW_MS } from "@/lib/partner-api/validation";
import type { ResolvedApiKey } from "./auth";

/** `account`: the budget shared by every key of the owner. `key`: the limit set on this key only. */
export type RateLimitScope = "account" | "key";
export type RateLimitVerdict = { ok: true } | { ok: false; scope: RateLimitScope; limit: number; windowSeconds: number; retryAfter: number };

async function refused(scope: RateLimitScope, counter: string, windowMs: number, limit: number): Promise<RateLimitVerdict> {
  return { ok: false, scope, limit, windowSeconds: windowMs / 1000, retryAfter: await getRateLimitRetryAfter(counter, windowMs) };
}

/**
 * Partner keys: the per minute budget of their owner, shared by all its keys, plus the key's own limit (`null` =
 * no limit, on either). Public keys: the per minute limit of /admin/api-keys/public, shared by every public key of
 * the same account. `cost` lets a heavier endpoint (teams/players = 10) consume more of the window per call.
 */
export async function checkRateLimit(
  key: Pick<ResolvedApiKey, "id" | "kind" | "rateLimit" | "userId" | "account">,
  publicRatePerMinute: number,
  cost = 1,
): Promise<RateLimitVerdict> {
  if (key.kind === "public") {
    const counter = `apikey:public:user:${key.userId ?? `key${key.id}`}`;
    if (await checkKeyedRateLimit(counter, PARTNER_WINDOW_MS, publicRatePerMinute, cost)) return { ok: true };
    return refused("account", counter, PARTNER_WINDOW_MS, publicRatePerMinute);
  }

  const accountLimit = key.account?.rateLimit ?? null;
  const accountCounter = `apikey:account:${key.account?.id}`;
  // Checked first without consuming, so calls refused for the account don't also eat the key's own window.
  // "Spent" from the first count that leaves no room for this cost.
  if (accountLimit !== null && (await isRateLimitSpent(accountCounter, PARTNER_WINDOW_MS, accountLimit - Math.min(cost, accountLimit) + 1))) {
    return refused("account", accountCounter, PARTNER_WINDOW_MS, accountLimit);
  }
  // The key goes before the account: a key over its own limit must not eat the budget of the other keys.
  const keyCounter = `apikey:${key.id}`;
  if (key.rateLimit !== null && !(await checkKeyedRateLimit(keyCounter, PARTNER_WINDOW_MS, key.rateLimit, cost))) {
    return refused("key", keyCounter, PARTNER_WINDOW_MS, key.rateLimit);
  }
  if (accountLimit !== null && !(await checkKeyedRateLimit(accountCounter, PARTNER_WINDOW_MS, accountLimit, cost))) {
    return refused("account", accountCounter, PARTNER_WINDOW_MS, accountLimit);
  }
  return { ok: true };
}
