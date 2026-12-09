import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { computeAliveTimeline } from "./alive-timeline";
import { computeRoundSides } from "./sides";
import type { RiotMatchDto } from "./types";

const fixturePath = fileURLToPath(new URL("./__fixtures__/riot-match-example.json", import.meta.url));
const match: RiotMatchDto = JSON.parse(readFileSync(fixturePath, "utf-8"));
const sides = computeRoundSides(match.roundResults, match.players);
const rows = computeAliveTimeline(match, sides);

describe("computeAliveTimeline (real fixture)", () => {
  it("starts every round at 5 v 5 with sequence 0", () => {
    const starts = rows.filter((r) => r.sequence === 0);
    expect(starts).toHaveLength(match.roundResults.length);
    for (const row of starts) expect(row).toMatchObject({ atkAlive: 5, defAlive: 5, timeMs: 0 });
  });

  it("has one extra row per kill", () => {
    const kills = match.roundResults.reduce((sum, r) => sum + r.playerStats.reduce((s, p) => s + p.kills.length, 0), 0);
    expect(rows).toHaveLength(match.roundResults.length + kills);
  });

  it("never revives a player and stays within 0 to 5", () => {
    let previous = rows[0]!;
    for (const row of rows.slice(1)) {
      if (row.roundNum === previous.roundNum) {
        expect(row.atkAlive).toBeLessThanOrEqual(previous.atkAlive);
        expect(row.defAlive).toBeLessThanOrEqual(previous.defAlive);
        expect(row.sequence).toBe(previous.sequence + 1);
        expect(row.timeMs).toBeGreaterThanOrEqual(previous.timeMs);
      }
      expect(row.atkAlive).toBeGreaterThanOrEqual(0);
      expect(row.defAlive).toBeGreaterThanOrEqual(0);
      previous = row;
    }
  });

  it("repeats the same winner on every row of a round", () => {
    for (const round of match.roundResults) {
      const winners = new Set(rows.filter((r) => r.roundNum === round.roundNum).map((r) => r.winnerSide));
      expect(winners.size).toBe(1);
    }
  });

  it("skips rounds without known sides", () => {
    expect(computeAliveTimeline(match, new Map())).toEqual([]);
  });
});
