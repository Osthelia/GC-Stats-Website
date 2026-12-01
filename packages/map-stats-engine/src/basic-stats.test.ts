import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { computeBasicStats } from "./basic-stats";
import { computeRoundKastPuuids } from "./kast";
import type { RiotMatchDto, RiotTeamId } from "./types";

const fixturePath = fileURLToPath(new URL("./__fixtures__/riot-match-example.json", import.meta.url));
const match: RiotMatchDto = JSON.parse(readFileSync(fixturePath, "utf-8"));
const stats = computeBasicStats(match);

describe("computeBasicStats (real fixture)", () => {
  it("has one row per non observer player", () => {
    expect(stats.size).toBe(match.players.filter((p) => !p.isObserver).length);
  });

  it("copies Riot's kills, deaths and assists", () => {
    for (const player of match.players) {
      expect(stats.get(player.puuid)).toMatchObject({ kills: player.stats.kills, deaths: player.stats.deaths, assists: player.stats.assists });
    }
  });

  it("gives exactly one first kill and one first death per round with a kill", () => {
    const rows = [...stats.values()];
    const roundsWithKills = match.roundResults.filter((r) => r.playerStats.some((p) => p.kills.length > 0)).length;
    expect(rows.reduce((s, r) => s + r.firstKills, 0)).toBe(roundsWithKills);
    expect(rows.reduce((s, r) => s + r.firstDeaths, 0)).toBe(roundsWithKills);
  });

  it("keeps percentages in range and ACS/ADR positive for active players", () => {
    for (const row of stats.values()) {
      expect(row.kastPercentage).toBeGreaterThanOrEqual(0);
      expect(row.kastPercentage).toBeLessThanOrEqual(100);
      expect(row.headshotPercentage).toBeGreaterThanOrEqual(0);
      expect(row.headshotPercentage).toBeLessThanOrEqual(100);
      expect(row.acs).toBeGreaterThan(0);
      expect(row.adr).toBeGreaterThan(0);
    }
  });

  it("matches Riot's per round score for ACS", () => {
    const player = match.players.find((p) => !p.isObserver)!;
    const total = match.roundResults.reduce((s, r) => s + (r.playerStats.find((p) => p.puuid === player.puuid)?.score ?? 0), 0);
    expect(stats.get(player.puuid)!.acs).toBe(Math.round(total / (player.stats.roundsPlayed || match.roundResults.length)));
  });
});

describe("computeRoundKastPuuids", () => {
  const teamByPuuid = new Map(match.players.map((p) => [p.puuid, p.teamId as RiotTeamId]));

  it("only returns players of the match", () => {
    const puuids = new Set(match.players.map((p) => p.puuid));
    for (const round of match.roundResults) {
      for (const puuid of computeRoundKastPuuids(round, match.players, teamByPuuid)) expect(puuids.has(puuid)).toBe(true);
    }
  });

  it("credits every player who killed in the round", () => {
    const round = match.roundResults.find((r) => r.playerStats.some((p) => p.kills.length > 0))!;
    const kast = computeRoundKastPuuids(round, match.players, teamByPuuid);
    for (const p of round.playerStats) if (p.kills.length > 0) expect(kast.has(p.puuid)).toBe(true);
  });
});
