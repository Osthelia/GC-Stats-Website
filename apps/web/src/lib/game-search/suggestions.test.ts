/**
 * GC-Stats - suggestions.test
 *
 * Order and size of the suggested players, order of the found games.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import { historyReach, orderGames, orderSuggestions } from "./suggestions";

const member = (personId: number, role = "player", isStarter = true) => ({ personId, role, isStarter });

describe("orderGames", () => {
  const hour = 60 * 60 * 1000;
  const games = [-48, -2, 3, 30].map((offset) => ({ startedAt: (100 + offset) * hour }));
  const offsets = (list: { startedAt: number }[]) => list.map((game) => game.startedAt / hour - 100);

  it("puts the games of the match day first, newest first in each part", () => {
    const ordered = orderGames(games, 100 * hour);
    expect(offsets(ordered)).toEqual([3, -2, 30, -48]);
    expect(ordered.map((game) => game.onMatchDay)).toEqual([true, true, false, false]);
  });

  it("only sorts by date without a scheduled time", () => {
    expect(offsets(orderGames(games, null))).toEqual([30, 3, -2, -48]);
  });
});

describe("historyReach", () => {
  const accounts = [
    { player: 1, oldestAt: 50 },
    { player: 1, oldestAt: 200 },
    { player: 2, oldestAt: 80 },
    { player: 3, oldestAt: null },
  ];

  it("counts the players with a history starting after the match", () => {
    expect(historyReach(accounts, 100)).toEqual({ players: 3, limited: 1, since: 200 });
  });

  it("limits nothing without a scheduled time", () => {
    expect(historyReach(accounts, null)).toEqual({ players: 3, limited: 0, since: null });
  });
});

describe("orderSuggestions", () => {
  it("puts the last game first, then players before substitutes, without staff", () => {
    const roster = [member(1, "sub"), member(2, "coach"), member(3, "player", false), member(4), member(5, "player-igl")];
    expect(orderSuggestions([9, 4], roster)).toEqual([9, 4, 5, 1, 3]);
  });

  it("stops at seven players", () => {
    expect(
      orderSuggestions(
        [],
        Array.from({ length: 10 }, (_, i) => member(i + 1)),
      ),
    ).toHaveLength(7);
  });
});
