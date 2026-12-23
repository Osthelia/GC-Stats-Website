import { describe, expect, it } from "vitest";
import type { Match, Snapshot } from "@osthelia/open-coverage";
import {
  entrantRole,
  groupConfig,
  mapName,
  mapValues,
  matchOutcome,
  participantsByRiotId,
  snapshotHash,
  snapshotTeams,
  socialLinks,
  tournamentDates,
  vetoRows,
} from "./convert";

const match = (patch: Partial<Match> = {}): Match => ({
  id: "m1",
  stageId: "s1",
  groupId: "g1",
  round: 1,
  position: 1,
  ifNecessary: false,
  label: "Round 1",
  bestOf: 3,
  status: "completed",
  scheduledAt: null,
  teamA: { entrantId: "ea", teamId: "ta", name: "A", score: 2 },
  teamB: { entrantId: "eb", teamId: "tb", name: "B", score: 1 },
  winnerEntrantId: "ea",
  forfeit: null,
  ...patch,
});

const game = { number: 1, status: "completed" as const, map: "Ascent", startedAt: null, scoreA: 13, scoreB: 9, winner: "a" as const, refs: {}, players: [] };

describe("matchOutcome", () => {
  it("keeps the series score", () => {
    expect(matchOutcome(match(), [])).toEqual({ scoreA: 2, scoreB: 1, winner: "a", isForfeit: false });
  });

  it("takes the score of the game for a BO1", () => {
    expect(matchOutcome(match({ bestOf: 1 }), [game])).toMatchObject({ scoreA: 13, scoreB: 9 });
  });

  it("stores a forfeit as -1 on the losing side", () => {
    const forfeit = match({ forfeit: "no_show", teamA: { entrantId: "ea", teamId: "ta", name: "A", score: null } });
    expect(matchOutcome(forfeit, [])).toEqual({ scoreA: 2, scoreB: -1, winner: "a", isForfeit: true });
  });

  it("gives no winner to an open match", () => {
    expect(matchOutcome(match({ status: "live" }), [])).toMatchObject({ winner: null, isForfeit: false });
  });
});

describe("vetoRows", () => {
  it("puts the side on the picked map and the decider on the side chooser", () => {
    const rows = vetoRows({
      status: "done",
      history: [
        { seq: 1, kind: "ban", team: "a", map: "Bind", side: null },
        { seq: 2, kind: "pick", team: "b", map: "Ascent", side: null },
        { seq: 3, kind: "side", team: "a", map: "Ascent", side: "attack" },
        { seq: 4, kind: "decider", team: null, map: "Haven", side: null },
        { seq: 5, kind: "side", team: "b", map: "Haven", side: "defense" },
      ],
    });
    expect(rows).toEqual([
      { team: "a", mapName: "Bind", type: "ban", side: null, sidePickedBy: null },
      { team: "b", mapName: "Ascent", type: "pick", side: "atk", sidePickedBy: "a" },
      { team: "b", mapName: "Haven", type: "decider", side: "def", sidePickedBy: "b" },
    ]);
  });
});

describe("groupConfig", () => {
  const group = {
    id: "g1",
    parentId: null,
    name: "Swiss",
    type: "group" as const,
    format: "swiss" as const,
    section: null,
    status: "active" as const,
    standings: [],
    settings: { rounds: 5, winsToQualify: 3, lossesToEliminate: 3, points: null, tiebreakers: ["record", "buchholz", "unknown"], tiebreakerReset: false },
  };

  it("drops the record and the tiebreakers GC Stats lacks, keeps local settings", () => {
    expect(groupConfig(group, { byeWeight: 0.5 })).toMatchObject({
      type: "swiss",
      tiebreakers: ["buchholz"],
      maxRounds: 5,
      qualifyAtWins: 3,
      tiebreakerReset: false,
      byeWeight: 0.5,
    });
  });
});

describe("small conversions", () => {
  it("maps roles, maps and socials", () => {
    expect(entrantRole({ role: "Sub", plays: true })).toBe("sub");
    expect(entrantRole({ role: "duelist", plays: true })).toBe("player");
    expect(entrantRole({ role: "staff", plays: false })).toBe("coach");
    expect(mapName("ascent")).toBe("Ascent");
    expect(mapName("Nowhere")).toBe("Unknown");
    expect(socialLinks({ x: "https://x.com/a", website: "https://a.gg", twitch: "javascript:alert(1)" }, "person")).toEqual({
      twitter: "https://x.com/a",
    });
  });

  it("reads tournament days in its timezone and drops an end before the start", () => {
    const tournament = { startsAt: "2026-12-05T23:30:00.000Z", endsAt: "2026-12-01T10:00:00.000Z", timezone: "Europe/Paris" };
    expect(tournamentDates(tournament as Snapshot["tournament"])).toEqual({ startDate: "2026-12-06", endDate: null });
  });

  it("hashes the data without the generation time", () => {
    const base = { version: 1, generatedAt: "2026-12-01T00:00:00.000Z" } as unknown as Snapshot;
    expect(snapshotHash(base)).toBe(snapshotHash({ ...base, generatedAt: "2026-12-02T00:00:00.000Z" }));
  });
});

describe("teams and participants", () => {
  const snapshot = {
    tournament: { game: "valorant" },
    teams: [{ team: { id: "ta", name: "A" }, roster: [{ playerId: "p1", handle: "One", inGameName: "One#EUW" }] }],
    bracket: { matches: [match()] },
    results: [{ match: match(), players: [{ playerId: "p2", teamId: "tb", handle: "Two", inGameName: "Two#EUW" }], games: [] }],
  } as unknown as Snapshot;

  it("adds the teams only the matches name", () => {
    expect(snapshotTeams(snapshot).map((t) => [t.team.id, t.team.name])).toEqual([
      ["ta", "A"],
      ["tb", "B"],
    ]);
  });

  it("finds rosters and listed players by Riot ID", () => {
    const found = participantsByRiotId(snapshot, "m1");
    expect(found.get("one#euw")).toEqual({ playerId: "p1", teamId: "ta", handle: "One" });
    expect(found.get("two#euw")).toEqual({ playerId: "p2", teamId: "tb", handle: "Two" });
  });
});

describe("mapValues", () => {
  const local = { mapName: "Bind", teamAScore: 13, teamBScore: 7, isCompleted: true, startedAt: null };
  const empty = { ...game, status: "pending" as const, map: null, scoreA: null, scoreB: null, winner: null };

  it("keeps what was entered here when the site has nothing", () => {
    expect(mapValues(empty as never, local, false)).toEqual(local);
  });

  it("takes the values of the site", () => {
    expect(mapValues(game, local, false)).toMatchObject({ mapName: "Ascent", teamAScore: 13, teamBScore: 9 });
  });

  it("clears the scores of a corrected result", () => {
    expect(mapValues(empty as never, local, true)).toMatchObject({ teamAScore: null, teamBScore: null, isCompleted: false });
  });
});
