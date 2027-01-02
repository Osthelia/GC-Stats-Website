/**
 * GC-Stats - admin-matches test
 *
 * What happens to the next matches when a team of a reopened bracket match is replaced.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia License v1.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ match: {} as Record<string, unknown>, calls: [] as string[], reopen: vi.fn(), sync: vi.fn() }));

vi.mock("@gc-stats/db/client", async () => {
  const { gameTables } = await import("@gc-stats/db");
  const { matches, stageContainers, entrants } = gameTables("valorant");
  const rowsOf = (table: unknown) =>
    table === matches
      ? [mocks.match]
      : table === stageContainers
        ? [{ tournamentId: 1, containerType: "bracket", config: {} }]
        : table === entrants
          ? [{ id: 1 }]
          : [];
  const select = () => ({
    from: (table: unknown) => {
      const result = () => Object.assign(Promise.resolve(rowsOf(table)), { limit: async () => rowsOf(table) });
      return { where: result, innerJoin: () => ({ where: result }) };
    },
  });
  const client = {
    select,
    update: () => ({ set: () => ({ where: async () => void mocks.calls.push("update") }) }),
    transaction: (run: (tx: unknown) => unknown) => run(client),
  };
  return { db: client, adminDb: client };
});
vi.mock("next/cache", () => ({ updateTag: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/rbac", () => ({ requireActorPermission: async () => ({ userId: "admin" }) }));
vi.mock("@/lib/activity-log", () => ({ logActivity: vi.fn(), diffChanges: () => ({}) }));
vi.mock("@/lib/map-fetch/fetch-map-data", () => ({ fetchMapData: vi.fn() }));
vi.mock("@/lib/move-match-entrant-data", () => ({ moveMatchEntrantData: async () => true }));
vi.mock("@/lib/bracket/reopen-match-result", () => ({ reopenMatchResult: mocks.reopen }));
vi.mock("@/lib/bracket/auto-complete-match", () => ({ maybeAutoCompleteMatchFromMaps: mocks.sync }));

import { updateMatchDetails } from "./admin-matches";

const save = (entrantAId: number | null, entrantBId: number | null) =>
  updateMatchDetails("valorant", 1, { entrantAId, entrantBId, status: "pending", scheduledAt: null, bestOf: "3", patch: "", label: "" });

beforeEach(() => {
  // Reopened through the status field: still has its result, which has already moved on.
  mocks.match = { id: 1, containerId: 1, entrantAId: 1, entrantBId: 2, status: "pending", winnerId: 1, scoreA: 2, scoreB: 0 };
  mocks.calls = [];
  mocks.reopen.mockReset().mockImplementation(async () => (mocks.calls.push("reopen"), true));
  mocks.sync.mockReset().mockImplementation(async () => void mocks.calls.push("sync"));
});

describe("updateMatchDetails with a replaced team", () => {
  it("takes the old result back from the next matches before the new one is worked out", async () => {
    expect(await save(3, 2)).toMatchObject({ ok: true, nextMatchStarted: false });
    expect(mocks.calls).toEqual(["reopen", "update", "sync"]);
  });

  it("still saves the change and warns when a next match has started", async () => {
    mocks.reopen.mockResolvedValue(false);
    expect(await save(3, 2)).toMatchObject({ ok: true, nextMatchStarted: true });
    expect(mocks.calls).toEqual(["update", "sync"]);
  });

  it("leaves the next matches alone when the teams only swap slots or there was no result", async () => {
    await save(2, 1);
    mocks.match.winnerId = null;
    await save(3, 2);
    expect(mocks.reopen).not.toHaveBeenCalled();
  });

  it("reports a failed score update", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mocks.sync.mockRejectedValue(new Error("down"));
    expect(await save(3, 2)).toMatchObject({ ok: true, syncFailed: true });
  });
});
