/**
 * GC-Stats - team-side.test
 *
 * The side vote: priority of the sources, wrongly rostered players and thin data.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import { decideTeamAColor, type TeamColor } from "./team-side";

// Persons 1 to 5 play Red, 6 to 10 play Blue.
const players = Array.from({ length: 10 }, (_, i) => ({ puuid: String(i + 1), teamId: (i < 5 ? "Red" : "Blue") as TeamColor }));
const known = new Map(players.map((p) => [p.puuid, Number(p.puuid)]));
const source = (a: number[], b: number[]) => ({ a: new Set(a), b: new Set(b) });
const empty = source([], []);

describe("decideTeamAColor", () => {
  it("is not skewed by a player rostered on the wrong team", () => {
    expect(decideTeamAColor([source([6, 1, 2, 3, 4], [7, 8])], players, known)).toEqual({ color: "Red", certain: true });
  });

  it("only suggests with two matching players or fewer", () => {
    expect(decideTeamAColor([source([1], [6])], players, known)).toEqual({ color: "Red", certain: false });
  });

  it("follows the latest matches before the roster", () => {
    expect(decideTeamAColor([source([6, 7, 8], []), source([1, 2, 3], [])], players, known)).toEqual({ color: "Blue", certain: true });
  });

  it("lets a certain roster override a thin history", () => {
    expect(decideTeamAColor([source([6], []), source([1, 2, 3], [])], players, known)).toEqual({ color: "Red", certain: true });
  });

  it("ignores players listed on both sides and gives up on a tie", () => {
    expect(decideTeamAColor([source([1, 2], [1, 2])], players, known)).toBeNull();
    expect(decideTeamAColor([source([1, 6], []), empty], players, known)).toBeNull();
  });
});
