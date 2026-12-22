/**
 * GC-Stats - auto-complete-match test
 *
 * A completed match that is left as is keeps its maps as they are.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  match: {} as Record<string, unknown>,
  maps: [] as unknown[],
  updates: [] as Record<string, unknown>[],
  reopen: vi.fn(),
  resolve: vi.fn(),
}));

vi.mock("@gc-stats/db/client", () => ({
  adminDb: {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [mocks.match] }) }) }),
    update: () => ({ set: (values: Record<string, unknown>) => ({ where: async () => void mocks.updates.push(values) }) }),
  },
}));
vi.mock("./repository", () => ({ listMatchMapResults: async () => mocks.maps }));
vi.mock("./reopen-match-result", () => ({ reopenMatchResult: mocks.reopen }));
vi.mock("./match-resolution-service", () => ({ resolveMatch: mocks.resolve }));

import { maybeAutoCompleteMatchFromMaps } from "./auto-complete-match";

const unscored = (id: number) => ({ id, winner: null, isCompleted: true, roundsA: null, roundsB: null });
const won = (id: number, winner: "a" | "b") => ({ id, winner, isCompleted: true, roundsA: winner === "a" ? 13 : 5, roundsB: winner === "a" ? 5 : 13 });

beforeEach(() => {
  mocks.match = { id: 1, entrantAId: 10, entrantBId: 20, bestOf: 3, status: "completed", isForfeit: false, winnerId: 10, scoreA: 2, scoreB: 0 };
  mocks.updates = [];
  mocks.reopen.mockReset().mockResolvedValue(true);
  mocks.resolve.mockReset();
});

describe("maybeAutoCompleteMatchFromMaps", () => {
  it("leaves the unscored maps of a partly filled in match completed", async () => {
    mocks.maps = [won(1, "a"), unscored(2)];
    expect(await maybeAutoCompleteMatchFromMaps("valorant", 1)).toBe("resultKept");
    expect(mocks.updates).toEqual([]);
    expect(mocks.reopen).not.toHaveBeenCalled();
  });

  it("leaves the maps of a locked result alone", async () => {
    mocks.maps = [won(1, "b"), won(2, "b"), { ...unscored(3), isCompleted: false }];
    mocks.reopen.mockResolvedValue(false);
    expect(await maybeAutoCompleteMatchFromMaps("valorant", 1)).toBe("resultLocked");
    expect(mocks.updates).toEqual([]);
  });

  it("reopens the unplayed maps of a series that is no longer decided", async () => {
    mocks.maps = [won(1, "a"), won(2, "b"), unscored(3)];
    await maybeAutoCompleteMatchFromMaps("valorant", 1);
    expect(mocks.reopen).toHaveBeenCalled();
    expect(mocks.updates).toContainEqual({ isCompleted: false });
  });
});
