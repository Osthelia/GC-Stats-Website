import { beforeEach, describe, expect, it, vi } from "vitest";

const counters = new Map<string, number>();

vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: async (key: string, _windowMs: number, max: number, cost = 1) => {
    const next = (counters.get(key) ?? 0) + Math.min(cost, max);
    counters.set(key, next);
    return next <= max;
  },
  isRateLimitSpent: async (key: string, _windowMs: number, max: number) => (counters.get(key) ?? 0) >= max,
  getRateLimitRetryAfter: async () => 42,
}));

import { checkRateLimit } from "./rate-limit";

const partnerKey = (id: number, rateLimit: number | null, accountLimit: number | null) => ({
  id,
  kind: "partner" as const,
  userId: "u1",
  rateLimit,
  account: { id: 1, rateLimit: accountLimit },
});

async function call(key: ReturnType<typeof partnerKey>, times: number) {
  let last = await checkRateLimit(key, 0);
  for (let i = 1; i < times; i++) last = await checkRateLimit(key, 0);
  return last;
}

describe("partner rate limit", () => {
  beforeEach(() => counters.clear());

  it("cuts on the account limit when the keys together exceed it", async () => {
    expect(await call(partnerKey(1, 60, 120), 60)).toEqual({ ok: true });
    expect(await call(partnerKey(2, 60, 120), 60)).toEqual({ ok: true });
    expect(await call(partnerKey(3, 60, 120), 1)).toEqual({ ok: false, scope: "account", limit: 120, windowSeconds: 60, retryAfter: 42 });
    // The refused call did not eat the key's own window.
    expect(counters.get("apikey:3")).toBeUndefined();
  });

  it("charges nothing for a call too heavy for what is left of the account", async () => {
    expect(await checkRateLimit(partnerKey(1, 60, 12), 0, 7)).toEqual({ ok: true });
    expect(await checkRateLimit(partnerKey(2, 60, 12), 0, 10)).toMatchObject({ ok: false, scope: "account" });
    expect(counters.get("apikey:2")).toBeUndefined();
    expect(await checkRateLimit(partnerKey(2, 60, 12), 0, 5)).toEqual({ ok: true });
  });

  it("cuts on the key limit without consuming the account budget", async () => {
    expect(await call(partnerKey(1, 2, 120), 5)).toMatchObject({ ok: false, scope: "key", limit: 2 });
    expect(counters.get("apikey:account:1")).toBe(2);
  });

  it("applies only the account limit to a key without its own", async () => {
    expect(await call(partnerKey(1, null, 3), 4)).toMatchObject({ ok: false, scope: "account" });
  });

  it("applies only the key limit on an unlimited account", async () => {
    expect(await call(partnerKey(1, 3, null), 3)).toEqual({ ok: true });
    expect(await call(partnerKey(1, 3, null), 1)).toMatchObject({ ok: false, scope: "key" });
  });
});
