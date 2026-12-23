/**
 * GC-Stats - match-detection.test
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import { detectSeries } from "./match-detection";
import { teamNameScore } from "./series-state";

const at = (iso: string) => new Date(iso);
const series = (id: string, startTime: string, a: string, b: string) => ({ id, startTime, teams: [a, b] });
const match = (id: number, scheduledAt: string | null, a: string, b: string) => ({
  id,
  scheduledAt: scheduledAt ? at(scheduledAt) : null,
  teamA: [a],
  teamB: [b],
});

describe("teamNameScore", () => {
  it("accepts sponsors and suffixes, not generic words", () => {
    expect(teamNameScore("VISA KRÜ Blaze", ["KRÜ BLAZE"])).toBe(1);
    expect(teamNameScore("Gentle Mates (2)", ["Gentle Mates GC"])).toBe(1);
    expect(teamNameScore("Gen.G GC", ["Gen.G Black"])).toBe(1);
    expect(teamNameScore("SK Nebula", ["SK Nebula"])).toBe(2);
    expect(teamNameScore("Team Liquid Visa", ["VISA KRÜ Blaze"])).toBe(0);
    expect(teamNameScore("Made In Brazil", ["Team Liquid Brazil"])).toBe(0);
  });
});

describe("detectSeries", () => {
  it("pairs on both names, or on one name when the start times agree", () => {
    const found = detectSeries(
      [match(1, "2026-10-22T18:00:00Z", "FENNEL GC", "MIBR GC"), match(2, "2026-10-24T18:00:00Z", "G2 Gozen", "MIBR GC")],
      [series("20", "2026-10-24T18:00:00Z", "Made In Brazil", "G2 Gozen"), series("10", "2026-10-22T18:00:00Z", "FENNEL HOTELAVA", "Made In Brazil")],
    );
    expect([...found].sort()).toEqual([
      [1, "10"],
      [2, "20"],
    ]);
  });

  it("separates rematches by start time and ignores a lone name far away", () => {
    const found = detectSeries(
      [match(1, "2026-10-27T20:00:00Z", "Alpha", "Bravo"), match(2, "2026-10-31T18:00:00Z", "Alpha", "Bravo")],
      [series("10", "2026-10-31T18:00:00Z", "Bravo", "Alpha"), series("20", "2026-10-25T18:00:00Z", "Alpha", "Other")],
    );
    expect([...found]).toEqual([[2, "10"]]);
  });

  it("leaves out what it cannot tell apart", () => {
    const two = [series("10", "2026-10-22T18:00:00Z", "Alpha", "Bravo"), series("20", "2026-10-23T18:00:00Z", "Alpha", "Bravo")];
    expect(detectSeries([match(1, null, "Alpha", "Bravo")], two).size).toBe(0);
  });
});
