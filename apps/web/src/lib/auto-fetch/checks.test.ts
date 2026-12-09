/**
 * GC-Stats - checks.test
 *
 * The conditions of the match auto fetch and the outcome they lead to.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import { areRoundsLogical, decideOutcome, isCoherentScore, isOnTime, isSaneRoster, matchPlayers, type CheckResult } from "./checks";
import type { RiotMatchDto } from "@gc-stats/map-stats-engine";

const at = (minutes: number) => minutes * 60_000;
const ids = (...list: number[]) => new Set(list);
const reference = (recent: number[], saneRoster: number[] | null = null) => ({ recent: ids(...recent), saneRoster: saneRoster && ids(...saneRoster) });

describe("isCoherentScore", () => {
  it("accepts a regulation win and an overtime lead of two", () => {
    expect(isCoherentScore(13, 11)).toBe(true);
    expect(isCoherentScore(3, 13)).toBe(true);
    expect(isCoherentScore(16, 14)).toBe(true);
  });

  it("refuses unfinished or impossible scores", () => {
    expect(isCoherentScore(12, 8)).toBe(false);
    expect(isCoherentScore(13, 12)).toBe(false);
    expect(isCoherentScore(15, 9)).toBe(false);
  });
});

describe("areRoundsLogical", () => {
  const round = (roundNum: number, kills: number) => ({
    roundNum,
    winningTeam: "Red",
    roundResultCode: "Elimination",
    playerStats: [
      {
        puuid: "a",
        kills: Array.from({ length: kills }, () => ({
          killer: "a",
          victim: "b",
          finishingDamage: { damageType: "Weapon" },
          assistants: [],
          timeSinceRoundStartMillis: 1,
        })),
      },
    ],
  });
  const match = (rounds: object[], won: number) => ({ roundResults: rounds, teams: [{ teamId: "Red", roundsWon: won }] }) as unknown as RiotMatchDto;

  it("needs every round of the score, each with kills", () => {
    expect(areRoundsLogical(match([round(0, 1), round(1, 2)], 2))).toBe(true);
    expect(areRoundsLogical(match([round(0, 1), round(1, 0)], 2))).toBe(false);
    expect(areRoundsLogical(match([round(0, 1), round(2, 1)], 2))).toBe(false);
    expect(areRoundsLogical(match([round(0, 1)], 2))).toBe(false);
  });
});

describe("isOnTime", () => {
  it("opens from 5 minutes before to 20 after the schedule for a first game", () => {
    expect(isOnTime(at(95), at(100), [])).toBe(true);
    expect(isOnTime(at(94), at(100), [])).toBe(false);
    expect(isOnTime(at(121), at(100), [])).toBe(false);
  });

  it("follows the end of a previous game when there is one", () => {
    expect(isOnTime(at(210), at(100), [at(100), at(195)])).toBe(true);
    expect(isOnTime(at(100), at(100), [at(195)])).toBe(false);
  });
});

describe("matchPlayers", () => {
  const participants = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

  it("needs three players on each side", () => {
    expect(matchPlayers(participants, reference([1, 2, 3]), reference([6, 7, 8])).passed).toBe(true);
    expect(matchPlayers(participants, reference([1, 2, 3, 4, 5]), reference([6, 7])).passed).toBe(false);
  });

  it("falls back to sane rosters when a team has no recent game", () => {
    expect(matchPlayers(participants, reference([1], [1, 2, 3]), reference([], [6, 7, 8])).passed).toBe(true);
    expect(matchPlayers(participants, reference([1], null), reference([], [6, 7])).hasReference).toBe(false);
  });
});

describe("isSaneRoster", () => {
  const now = new Date("2026-06-01");
  const dates = (count: number, date = "2026-01-01") => Array.from({ length: count }, () => new Date(date));

  it("takes five or six recent players", () => {
    expect(isSaneRoster(dates(5), now)).toBe(true);
    expect(isSaneRoster(dates(7), now)).toBe(false);
    expect(isSaneRoster([...dates(4), new Date("2016-01-01")], now)).toBe(false);
  });
});

describe("decideOutcome", () => {
  const checks = (...failed: CheckResult["id"][]) =>
    (["mapName", "score", "timing", "players", "knownPlayers"] as const).map((id) => ({ id, passed: !failed.includes(id) }));
  const players = { passed: true, a: 5, b: 5, hasReference: true };

  it("imports a game passing everything", () => {
    expect(decideOutcome(checks(), players)).toBe("auto");
  });

  it("asks an admin on a doubt", () => {
    expect(decideOutcome(checks("timing"), players)).toBe("review");
    expect(decideOutcome(checks("knownPlayers"), players)).toBe("review");
  });

  it("drops another map, strangers and unrelated games", () => {
    expect(decideOutcome(checks("mapName"), players)).toBe("ignore");
    expect(decideOutcome(checks("players"), { passed: false, a: 1, b: 1, hasReference: true })).toBe("ignore");
    expect(decideOutcome(checks("timing", "players"), { passed: false, a: 4, b: 0, hasReference: true })).toBe("ignore");
  });
});
