/**
 * GC-Stats - move-match-entrant-data test
 *
 * Which team takes over the recorded data when the teams of a match change.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia License v1.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import { gameTables, leagueTablesOf, valorantTablesOf } from "@gc-stats/db";
import { entrantReplacements, moveMatchEntrantData, type MatchSlots } from "./move-match-entrant-data";

describe("entrantReplacements", () => {
  it("replaces the team of the same slot", () => {
    expect(entrantReplacements([1, 2], [3, 2])).toEqual([{ from: 1, to: 3 }]);
    expect(entrantReplacements([1, 2], [3, 4])).toEqual([
      { from: 1, to: 3 },
      { from: 2, to: 4 },
    ]);
  });

  it("replaces no one when the teams stay or only swap slots", () => {
    expect(entrantReplacements([1, 2], [1, 2], [1, 2])).toEqual([]);
    expect(entrantReplacements([1, 2], [2, 1], [1, 2])).toEqual([]);
  });

  it("finds the replaced team when the remaining one changed slot", () => {
    expect(entrantReplacements([1, 2], [2, 3])).toEqual([{ from: 1, to: 3 }]);
  });

  it("replaces no one when a slot is emptied, and finds that team again in the recorded data", () => {
    expect(entrantReplacements([1, 2], [null, 2], [1, 2])).toEqual([]);
    expect(entrantReplacements([null, 2], [3, 2], [1, 2])).toEqual([{ from: 1, to: 3 }]);
    expect(entrantReplacements([null, 2], [1, 2], [1, 2])).toEqual([]);
  });

  it("leaves the data alone when two recorded teams could be meant", () => {
    expect(entrantReplacements([null, 2], [3, 2], [1, 2, 5])).toEqual([]);
  });
});

/** Answers each select with the entrants the table names and keeps the updates. */
function fakeTx(recorded: Map<unknown, number[]>) {
  const updates: { table: unknown; values: Record<string, unknown> }[] = [];
  const deletes: unknown[] = [];
  const select = () => ({ from: (table: unknown) => ({ where: async () => (recorded.get(table) ?? []).map((id) => ({ id })) }) });
  const tx = {
    select,
    selectDistinct: select,
    update: (table: unknown) => ({ set: (values: Record<string, unknown>) => ({ where: async () => void updates.push({ table, values }) }) }),
    delete: (table: unknown) => ({ where: async () => void deletes.push(table) }),
  } as unknown as Parameters<typeof moveMatchEntrantData>[1];
  return { tx, updates, deletes };
}

describe("moveMatchEntrantData", () => {
  const { maps, mapPlayerStats } = valorantTablesOf("valorant");

  async function move(before: MatchSlots, after: MatchSlots) {
    const { tx, updates } = fakeTx(new Map([[mapPlayerStats, [1, 2]]]));
    const moved = await moveMatchEntrantData("valorant", tx, 1, before, after);
    return { moved, swapsScores: updates.some((u) => u.table === maps), movesPlayersTo: updates.find((u) => u.table === mapPlayerStats)?.values.entrantId };
  }

  it("swaps the map scores whenever a remaining team changes slot", async () => {
    expect(await move([1, 2], [2, 1])).toEqual({ moved: true, swapsScores: true, movesPlayersTo: undefined });
    expect(await move([1, 2], [2, 3])).toEqual({ moved: true, swapsScores: true, movesPlayersTo: 3 });
  });

  it("swaps them once when the team is replaced in two saves", async () => {
    expect(await move([1, 2], [2, null])).toEqual({ moved: true, swapsScores: true, movesPlayersTo: undefined });
    expect(await move([2, null], [2, 3])).toEqual({ moved: true, swapsScores: false, movesPlayersTo: 3 });
  });

  it("finds a team whose slot was emptied in the veto or the draft when no player is recorded", async () => {
    const { matchVetos } = valorantTablesOf("valorant");
    const valorant = fakeTx(new Map([[matchVetos, [1, 2]]]));
    await moveMatchEntrantData("valorant", valorant.tx, 1, [null, 2], [3, 2]);
    expect(valorant.updates.find((u) => u.table === matchVetos)?.values).toEqual({ entrantId: 3 });

    const { gameDraft } = leagueTablesOf("lol");
    const league = fakeTx(new Map([[gameDraft, [1, 2]]]));
    await moveMatchEntrantData("lol", league.tx, 1, [null, 2], [3, 2]);
    expect(league.updates.find((u) => u.table === gameDraft)?.values).toEqual({ entrantId: 3 });
  });

  it("deletes the player streams of a replaced team, and none while no new team comes in", async () => {
    const { matchPlayerPovs } = gameTables("valorant");
    const replaced = fakeTx(new Map());
    await moveMatchEntrantData("valorant", replaced.tx, 1, [null, 2], [3, 2]);
    expect(replaced.deletes).toEqual([matchPlayerPovs]);

    const swapped = fakeTx(new Map());
    await moveMatchEntrantData("valorant", swapped.tx, 1, [1, 2], [2, 1]);
    await moveMatchEntrantData("valorant", swapped.tx, 1, [1, 2], [null, 2]);
    expect(swapped.deletes).toEqual([]);
  });

  it("keeps the scores when the other team stays in its slot, and does nothing when no team changes", async () => {
    expect(await move([1, 2], [3, 2])).toEqual({ moved: true, swapsScores: false, movesPlayersTo: 3 });
    expect(await move([1, 2], [1, 2])).toEqual({ moved: false, swapsScores: false, movesPlayersTo: undefined });
  });
});
