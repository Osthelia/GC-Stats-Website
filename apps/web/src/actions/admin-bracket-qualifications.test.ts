import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableColumns, getTableName } from "drizzle-orm";
import { valorantTables } from "@gc-stats/db";

const mocks = vi.hoisted(() => ({
  rows: {} as Record<string, Record<string, unknown>>,
  deletes: [] as { sql: string; params: unknown[] }[],
  resolveRanks: vi.fn(),
}));

vi.mock("@/lib/rbac", () => ({ requireActorPermission: async () => ({ userId: "u" }) }));
vi.mock("@/lib/admin-bracket-qualifications", () => ({}));
vi.mock("@/lib/admin-tournament-detail", () => ({}));
vi.mock("@/lib/bracket/qualification-resolution", () => ({
  resolveContainerRankQualifications: mocks.resolveRanks,
  resolveContainerMatchQualifications: vi.fn(),
}));
vi.mock("@gc-stats/db/client", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  const db = drizzle(async (sql, params) => {
    if (sql.startsWith("delete")) mocks.deletes.push({ sql, params });
    const table = /from "(\w+)"/.exec(sql)?.[1] ?? "";
    const row = sql.startsWith("select") ? mocks.rows[table] : undefined;
    return { rows: row ? [Object.values(row)] : [] };
  });
  return { adminDb: Object.assign(db, { transaction: (run: (tx: unknown) => unknown) => run(db) }) };
});

import { updateQualificationRule, type QualificationRuleInput } from "./admin-bracket-qualifications";

const { stageQualifications, stageContainers } = valorantTables;
/** A full row, in the column order Drizzle selects. */
const row = (table: typeof stageQualifications | typeof stageContainers, values: Record<string, unknown>) =>
  Object.fromEntries(Object.keys(getTableColumns(table)).map((key) => [key, values[key] ?? null]));

const input: QualificationRuleInput = {
  sourceKind: "rank",
  sourceContainerId: 5,
  rankFrom: "1",
  rankTo: "2",
  sourceMatchId: null,
  outcome: null,
  color: "blue",
  destinationKind: "placement",
  destinationTournamentId: null,
  destinationContainerId: null,
  placement: "1",
  placementTo: "2",
  points: "",
  cashPrizeAmount: "",
  cashPrizeCurrency: "",
};

function setUp(status: string, sourceContainerId = 5) {
  mocks.rows = {
    [getTableName(stageQualifications)]: row(stageQualifications, { id: 1, sourceContainerId, rankFrom: 1, rankTo: 4 }),
    [getTableName(stageContainers)]: row(stageContainers, { id: 5, containerType: "group", status }),
  };
}

beforeEach(() => {
  mocks.deletes = [];
  mocks.resolveRanks.mockReset();
});

describe("updateQualificationRule", () => {
  it("only removes the ranks the rule no longer covers when its group is not completed", async () => {
    setUp("active");
    expect(await updateQualificationRule("valorant", 1, input)).toEqual({ ok: true, id: 1 });
    expect(mocks.deletes).toHaveLength(1);
    expect(mocks.deletes[0]!.sql).toMatch(/"rank" < \$2 or .*"rank" > \$3/);
    expect(mocks.deletes[0]!.params).toEqual([1, 1, 2]);
    expect(mocks.resolveRanks).not.toHaveBeenCalled();
  });

  it("removes every result when the source changes", async () => {
    setUp("active", 6);
    await updateQualificationRule("valorant", 1, input);
    expect(mocks.deletes.map((d) => d.params)).toEqual([[1]]);
  });

  it("works the result out again when the group is completed", async () => {
    setUp("completed");
    await updateQualificationRule("valorant", 1, input);
    expect(mocks.resolveRanks).toHaveBeenCalledOnce();
  });
});
