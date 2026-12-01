import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HomeMatch } from "./home-data";
import { compareDayOrder, groupHomeDays, sortDayMatches } from "./home-day-order";

const NOW = new Date("2026-06-15T12:00:00Z");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

const match = (id: number, scheduledAt: string, status = "pending") => ({ id, status, scheduledAt: new Date(scheduledAt) }) as unknown as HomeMatch;
const opts = { timeZone: "UTC", locale: "en", todayText: "Today", tomorrowText: "Tomorrow" };

describe("compareDayOrder", () => {
  it("puts future days first, nearest first, then past days, most recent first", () => {
    const sorted = [{ dayOffset: -2 }, { dayOffset: 3 }, { dayOffset: 0 }, { dayOffset: -1 }, { dayOffset: 1 }].sort(compareDayOrder).map((d) => d.dayOffset);
    expect(sorted).toEqual([0, 1, 3, -1, -2]);
  });
});

describe("sortDayMatches", () => {
  it("is chronological on any day but today", () => {
    const matches = [match(2, "2026-06-16T18:00:00Z"), match(1, "2026-06-16T09:00:00Z")];
    expect(sortDayMatches(matches, 1).map((m) => (m as unknown as { id: number }).id)).toEqual([1, 2]);
  });

  it("puts live matches first today then orders by proximity to now", () => {
    const matches = [
      match(1, "2026-06-15T20:00:00Z"),
      match(2, "2026-06-15T11:00:00Z"),
      match(3, "2026-06-15T08:00:00Z", "live"),
      match(4, "2026-06-15T13:00:00Z"),
    ];
    expect(sortDayMatches(matches, 0).map((m) => (m as unknown as { id: number }).id)).toEqual([3, 2, 4, 1]);
  });

  it("does not mutate the input", () => {
    const matches = [match(2, "2026-06-16T18:00:00Z"), match(1, "2026-06-16T09:00:00Z")];
    sortDayMatches(matches, 1);
    expect((matches[0] as unknown as { id: number }).id).toBe(2);
  });
});

describe("groupHomeDays", () => {
  it("groups by calendar day and labels today and tomorrow", () => {
    const days = groupHomeDays(
      [match(1, "2026-06-15T18:00:00Z"), match(2, "2026-06-16T10:00:00Z"), match(3, "2026-06-15T20:00:00Z"), match(4, "2026-06-18T10:00:00Z")],
      opts,
    );
    expect(days.map((d) => [d.dayKey, d.dayOffset, d.label])).toEqual([
      ["2026-06-15", 0, "Today"],
      ["2026-06-16", 1, "Tomorrow"],
      ["2026-06-18", 3, "Thursday"],
    ]);
    expect(days[0]!.matches).toHaveLength(2);
  });

  it("uses the viewer time zone for the day boundary", () => {
    const days = groupHomeDays([match(1, "2026-06-15T23:30:00Z")], { ...opts, timeZone: "Asia/Tokyo" });
    expect(days[0]).toMatchObject({ dayKey: "2026-06-16", dayOffset: 1 });
  });

  it("files a live match under today whatever its start", () => {
    const days = groupHomeDays([match(1, "2026-06-13T10:00:00Z", "live")], opts);
    expect(days[0]).toMatchObject({ dayKey: "2026-06-15", dayOffset: 0 });
  });

  it("places past days after upcoming ones", () => {
    const days = groupHomeDays([match(1, "2026-06-10T10:00:00Z"), match(2, "2026-06-17T10:00:00Z")], opts);
    expect(days.map((d) => d.dayOffset)).toEqual([2, -5]);
  });
});
