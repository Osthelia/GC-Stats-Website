import { afterEach, describe, expect, it, vi } from "vitest";
import { leagueRoleOptions, parseLeagueStatsFilters, parseStatsFilters, parseStatsGroupBy, resolveDateBounds } from "./stats-filters";

afterEach(() => vi.useRealTimers());

describe("parseStatsFilters", () => {
  it("returns neutral defaults", () => {
    expect(parseStatsFilters({})).toEqual({ agent: "", map: "", days: "0", startDate: "", endDate: "" });
  });

  it("keeps valid values and takes the first of a repeated param", () => {
    expect(parseStatsFilters({ agent: ["Jett", "Sova"], map: "Ascent", days: "30", startDate: "2026-01-01", endDate: "2026-02-01" })).toEqual({
      agent: "Jett",
      map: "Ascent",
      days: "30",
      startDate: "2026-01-01",
      endDate: "2026-02-01",
    });
  });

  it("drops an invalid days value and malformed dates", () => {
    expect(parseStatsFilters({ days: "45", startDate: "01/01/2026", endDate: "tomorrow" })).toMatchObject({ days: "0", startDate: "", endDate: "" });
  });
});

describe("parseLeagueStatsFilters", () => {
  it("reads champion, role and patch", () => {
    expect(parseLeagueStatsFilters({ champion: "Ahri", role: "MIDDLE", patch: "15.18" })).toEqual({ champion: "Ahri", role: "MIDDLE", patch: "15.18" });
    expect(parseLeagueStatsFilters({})).toEqual({ champion: "", role: "", patch: "" });
  });
});

describe("parseStatsGroupBy", () => {
  it("accepts known values only", () => {
    expect(parseStatsGroupBy({ groupBy: "agent" })).toBe("agent");
    expect(parseStatsGroupBy({ groupBy: "nationality" })).toBe("nationality");
    expect(parseStatsGroupBy({ groupBy: "bogus" })).toBe("none");
    expect(parseStatsGroupBy({})).toBe("none");
  });
});

describe("leagueRoleOptions", () => {
  it("lists the lanes in order with their label", () => {
    const options = leagueRoleOptions((lane) => lane.toLowerCase());
    expect(options.map((o) => o.value)).toEqual(["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"]);
    expect(options[0]).toEqual({ value: "TOP", label: "top" });
  });
});

describe("resolveDateBounds", () => {
  it("has no bound without a filter", () => {
    expect(resolveDateBounds({ days: "0", startDate: "", endDate: "" })).toEqual({ from: null, to: null });
  });

  it("uses the explicit dates, inclusive of the whole end day", () => {
    const { from, to } = resolveDateBounds({ days: "30", startDate: "2026-01-01", endDate: "2026-01-31" });
    expect(from?.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(to?.toISOString()).toBe("2026-01-31T23:59:59.999Z");
  });

  it("supports a single bound", () => {
    expect(resolveDateBounds({ days: "0", startDate: "", endDate: "2026-01-31" }).from).toBeNull();
    expect(resolveDateBounds({ days: "0", startDate: "2026-01-01", endDate: "" }).to).toBeNull();
  });

  it("goes back N days from now", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-31T12:00:00Z"));
    const { from, to } = resolveDateBounds({ days: "30", startDate: "", endDate: "" });
    expect(from?.toISOString()).toBe("2026-03-01T12:00:00.000Z");
    expect(to).toBeNull();
  });
});
