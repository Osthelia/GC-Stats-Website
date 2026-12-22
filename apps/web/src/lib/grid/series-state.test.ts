/**
 * GC-Stats - series-state.test
 *
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import { isGridSeriesId, orderLikeMatch, parseSeriesState, refreshSeconds } from "./series-state";

const raw = {
  started: true,
  finished: false,
  teams: [
    { name: "Beta Team", score: 1, won: false },
    { name: "Alpha", score: 0, won: false },
  ],
  games: [
    { sequenceNumber: 2, started: true, finished: false, map: { name: "bind" }, teams: null },
    {
      sequenceNumber: 1,
      started: true,
      finished: true,
      map: null,
      teams: [
        {
          name: "Beta Team",
          side: "attacker",
          won: true,
          score: 13,
          kills: 90,
          players: [{ name: "p", kills: 20, deaths: 10, killAssistsGiven: 4, character: { name: "jett" } }],
        },
      ],
    },
  ],
};

describe("parseSeriesState", () => {
  it("sorts the games and fills what GRID leaves out", () => {
    const series = parseSeriesState(raw)!;
    expect(series.games.map((g) => g.number)).toEqual([1, 2]);
    expect(series.games[0]!.teams[0]!.players[0]).toEqual({ name: "p", character: "jett", kills: 20, deaths: 10, assists: 4 });
    expect(series.games[1]!.teams).toEqual([]);
  });

  it("refuses an answer of another shape", () => {
    expect(parseSeriesState(null)).toBeNull();
    expect(parseSeriesState({ teams: "no" })).toBeNull();
  });
});

describe("orderLikeMatch", () => {
  const series = parseSeriesState(raw)!;

  it("puts team A first, matched by name or tag", () => {
    expect(orderLikeMatch(series, ["Alpha Esports", "ALPHA"], ["Other", null]).teams[0]!.name).toBe("Alpha");
  });

  it("keeps GRID's order when already right or unknown", () => {
    expect(orderLikeMatch(series, ["Beta Team"], ["Alpha"])).toEqual(series);
    expect(orderLikeMatch(series, ["x"], ["y"])).toEqual(series);
  });

  it("orders each game by its own team names", () => {
    const team = (name: string) => ({ name, side: null, won: false, score: 0, kills: 0, players: [] });
    const mixed = { ...series, games: [{ ...series.games[0]!, teams: [team("Alpha"), team("Beta Team")] }] };
    expect(orderLikeMatch(mixed, ["Beta Team"], ["Alpha"]).games[0]!.teams.map((t) => t.name)).toEqual(["Beta Team", "Alpha"]);
  });
});

describe("isGridSeriesId", () => {
  it("accepts digits only", () => {
    expect(isGridSeriesId("2629390")).toBe(true);
    expect(["", "0", "12a", "-3", "1.5"].some(isGridSeriesId)).toBe(false);
  });
});

describe("refreshSeconds", () => {
  it("shares the budget between the watched matches", () => {
    expect(refreshSeconds(10, 1)).toBe(6);
    expect(refreshSeconds(10, 3)).toBe(18);
    expect(refreshSeconds(600, 2)).toBe(6);
  });
});
