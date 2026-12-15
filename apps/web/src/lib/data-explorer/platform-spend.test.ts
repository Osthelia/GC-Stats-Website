import { afterEach, describe, expect, it, vi } from "vitest";
import { getPlatformSpend, isPlatformBudgetSpent, monthSpend, platformBudget, resetPlatformSpendCache } from "./platform-spend";

const credentials = { provider: "infomaniak" as const, apiKey: "key", productId: "1" };
const entry = (date: string, total_cost: number) => ({ date: Date.parse(date) / 1000, total_cost });
const answer = (data: unknown) => new Response(JSON.stringify({ result: "success", data }));

afterEach(() => {
  resetPlatformSpendCache();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("platform spend", () => {
  it("adds up the Swiss calendar month only", () => {
    const entries = [entry("2026-11-29T23:00:00Z", 4), entry("2026-11-30T23:00:00Z", 2), entry("2026-12-13T23:00:00Z", 1.5)];
    expect(monthSpend(entries, new Date("2026-12-15T12:00:00Z"))).toBe(3.5);
    expect(() => monthSpend(undefined)).toThrow();
  });

  it("defaults the budget to 10", () => {
    vi.stubEnv("GCS_DATA_EXPLORER_BUDGET", "");
    expect(platformBudget()).toBe(10);
    vi.stubEnv("GCS_DATA_EXPLORER_BUDGET", "abc");
    expect(platformBudget()).toBe(10);
    vi.stubEnv("GCS_DATA_EXPLORER_BUDGET", "2.5");
    expect(platformBudget()).toBe(2.5);
  });

  it("blocks once the budget is reached", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T12:00:00Z") });
    vi.stubEnv("GCS_DATA_EXPLORER_BUDGET", "5");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(answer([entry("2026-12-13T23:00:00Z", 5)])));
    expect(await isPlatformBudgetSpent(credentials)).toBe(true);
  });

  it("does not block when the consumption cannot be read, and keeps the last figure", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T12:00:00Z") });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetch = vi.fn().mockResolvedValueOnce(new Response("", { status: 500 }));
    vi.stubGlobal("fetch", fetch);
    expect(await isPlatformBudgetSpent(credentials)).toBe(false);

    vi.advanceTimersByTime(6 * 60_000);
    fetch.mockResolvedValueOnce(answer([entry("2026-12-13T23:00:00Z", 3)]));
    expect(await getPlatformSpend(credentials)).toBe(3);

    vi.advanceTimersByTime(6 * 60_000);
    fetch.mockRejectedValueOnce(new Error("offline"));
    expect(await getPlatformSpend(credentials)).toBe(3);
  });
});
