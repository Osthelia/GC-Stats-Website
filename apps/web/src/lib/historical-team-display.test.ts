/**
 * GC-Stats - historical-team-display test
 *
 * Which name and logo a team gets for a past tournament or match.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ results: [] as unknown[][] }));

// Each query resolves to the next prepared result, in the order the resolver sends them: names, teams, logos.
vi.mock("@gc-stats/db/client", () => {
  const db = {
    select: () => {
      const rows = state.results.shift() ?? [];
      const where = Object.assign(Promise.resolve(rows), { orderBy: () => Promise.resolve(rows) });
      return { from: () => ({ where: () => where }) };
    },
  };
  return { db, adminDb: db };
});

vi.mock("@gc-stats/storage", () => ({ logoUrl: (type: string, id: string) => `/${type}/${id}` }));

import { buildTeamDisplayResolver, entrantDisplayAt, tournamentDisplayDate } from "./historical-team-display";

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

describe("tournamentDisplayDate", () => {
  it("uses the end date, else the start date, else nothing", () => {
    expect(tournamentDisplayDate("2025-01-01", "2025-02-01")).toEqual(day("2025-02-01"));
    expect(tournamentDisplayDate("2025-01-01", null)).toEqual(day("2025-01-01"));
    expect(tournamentDisplayDate(null, null)).toBeNull();
  });
});

describe("entrantDisplayAt", () => {
  beforeEach(() => {
    state.results = [
      [
        { teamId: 1, name: "Old", period: "[2024-01-01,2025-06-01)", isVisible: true },
        { teamId: 1, name: "New", period: "[2025-06-01,)", isVisible: true },
      ],
      [{ id: 1, name: "New", shortName: "NEW" }],
      [
        { id: "new-logo", entityId: 1, period: '["2025-06-01 00:00:00+00",)', theme: null, isVisible: true },
        { id: "old-logo", entityId: 1, period: '["2024-01-01 00:00:00+00","2025-06-01 00:00:00+00")', theme: null, isVisible: true },
      ],
    ];
  });

  it("shows the former name and logo before the rebrand, even when registered under the new name", async () => {
    const display = entrantDisplayAt(await buildTeamDisplayResolver("valorant", [1]), 1, "New", day("2025-05-31"));
    expect(display.name).toBe("Old");
    expect(display.logoUrl).toContain("old-logo");
    expect(display.logoUrlLight).toContain("old-logo");
  });

  it("shows the new ones from the day of the rebrand", async () => {
    const display = entrantDisplayAt(await buildTeamDisplayResolver("valorant", [1]), 1, "Old", day("2025-06-01"));
    expect(display.name).toBe("New");
    expect(display.logoUrl).toContain("new-logo");
  });

  it("keeps the registered name and the current logo without a date", async () => {
    const display = entrantDisplayAt(await buildTeamDisplayResolver("valorant", [1]), 1, "Registered", null);
    expect(display.name).toBe("Registered");
    expect(display.logoUrl).toContain("new-logo");
  });

  it("has no logo without a team", async () => {
    expect(entrantDisplayAt(await buildTeamDisplayResolver("valorant", [1]), null, "TBD", day("2025-05-31"))).toEqual({
      name: "TBD",
      logoUrl: null,
      logoUrlLight: null,
    });
  });
});
