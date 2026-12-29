import { beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/pg-proxy";

vi.mock("@gc-stats/db/client", () => ({ db: {}, adminDb: {} }));
vi.mock("./repository", () => ({ findGroupRankSeeds: async () => [], findQualificationSeeds: async () => [], fillMatchSlotFromSeed: vi.fn() }));
const standings = vi.hoisted(() => ({ rows: [] as { id: string; position: number }[] }));
vi.mock("./standings", () => ({ computeContainerStandings: async () => standings.rows }));

import { valorantTables } from "@gc-stats/db";
import { getTableColumns } from "drizzle-orm";
import { resolveContainerRankQualifications } from "./qualification-resolution";

const writes: { sql: string; params: unknown[] }[] = [];
let rules: Record<string, unknown>[] = [];
const ruleColumns = Object.keys(getTableColumns(valorantTables.stageQualifications));
const tx = drizzle(async (sql, params) => {
  if (sql.startsWith("select")) return { rows: rules.map((rule) => ruleColumns.map((column) => rule[column] ?? null)) };
  writes.push({ sql, params });
  return { rows: [] };
});

beforeEach(() => {
  writes.length = 0;
});

describe("resolveContainerRankQualifications", () => {
  it("replaces the team recorded at a rank, for every rule of the group", async () => {
    rules = [
      { id: 1, sourceContainerId: 5, rankFrom: 1, rankTo: 1, destinationType: "placement" },
      { id: 2, sourceContainerId: 5, rankFrom: 2, rankTo: 2, destinationType: "placement" },
    ];
    standings.rows = [
      { id: "20", position: 1 },
      { id: "10", position: 2 },
    ];
    await resolveContainerRankQualifications("valorant", tx as never, { id: 5, config: {} } as never);

    const deletes = writes.filter((w) => w.sql.startsWith("delete"));
    // Rule, the entrant to keep, rank.
    expect(deletes.map((w) => w.params)).toEqual([
      [1, 20, 1],
      [2, 10, 2],
    ]);
    expect(deletes[0]!.sql).toContain('"entrant_id" <> $2');
    const inserts = writes.filter((w) => w.sql.startsWith("insert"));
    expect(inserts).toHaveLength(2);
    expect(inserts[0]!.sql).toContain('on conflict ("qualification_id","entrant_id") do update set "rank"');
  });
});
