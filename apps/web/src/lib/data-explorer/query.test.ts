/**
 * GC-Stats - data-explorer query tests
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import { buildCubeQuery, validateQuery } from "./query";
import type { ExplorerQuery, ExplorerSchema } from "./types";

const schema: ExplorerSchema = [
  {
    name: "player_stats",
    measures: [{ name: "avg_acs", type: "number" }],
    dimensions: [
      { name: "player_id", type: "number" },
      { name: "player_handle", type: "string" },
      { name: "player_country_code", type: "string" },
      { name: "played_at", type: "time" },
    ],
  },
];

const base: ExplorerQuery = {
  view: "player_stats",
  measures: ["avg_acs"],
  dimensions: ["player_handle"],
  granularity: "month",
  filters: [{ member: "player_id", operator: "equals", values: ["12"] }],
  order: [{ member: "avg_acs", direction: "desc" }],
  limit: 100,
};

const errorsOf = (query: unknown) => {
  const result = validateQuery(query, schema);
  return result.ok ? [] : result.errors.map((e) => `${e.field}:${e.code}`);
};

describe("validateQuery", () => {
  it("accepts a scoped query", () => {
    expect(errorsOf(base)).toEqual([]);
  });

  it("rejects something that is not a query", () => {
    expect(errorsOf(null)).toEqual(["view:invalid"]);
    expect(errorsOf({ ...base, view: "users" })).toEqual(["view:invalid"]);
  });

  it("rejects unknown and hidden members", () => {
    expect(errorsOf({ ...base, measures: ["password"], order: [] })).toContain("measures:unknownMember");
    expect(errorsOf({ ...base, dimensions: ["player_id"] })).toContain("dimensions:unknownMember");
  });

  it("requires at least one column", () => {
    expect(errorsOf({ ...base, measures: [], dimensions: [], order: [] })).toEqual(["measures:required"]);
  });

  it("reports each filter problem on its own field", () => {
    const filters = [
      { member: "avg_acs", operator: "gt", values: ["high"] },
      { member: "player_handle", operator: "gt", values: ["a"] },
      { member: "played_at", operator: "inDateRange", values: ["2026-02-31", "2026-03-01"] },
      { member: "played_at", operator: "inDateRange", values: ["2026-03-01", "2026-01-01"] },
      { member: "player_handle", operator: "equals", values: [" "] },
    ];
    expect(errorsOf({ ...base, filters })).toEqual([
      "filters.0.values:number",
      "filters.1.operator:operator",
      "filters.2.values:date",
      "filters.3.values:dateOrder",
      "filters.4.values:valueRequired",
    ]);
  });

  it("requires a narrow scope", () => {
    const range = (to: string) => [{ member: "played_at", operator: "inDateRange", values: ["2025-01-01", to] }];
    expect(errorsOf({ ...base, filters: [] })).toEqual(["filters:scope"]);
    expect(errorsOf({ ...base, filters: range("2026-01-02") })).toEqual([]);
    expect(errorsOf({ ...base, filters: range("2026-01-03") })).toEqual(["filters:scope"]);
  });

  it("bounds the limit and the order", () => {
    expect(errorsOf({ ...base, limit: 5001 })).toEqual(["limit:limit"]);
    expect(errorsOf({ ...base, limit: 1.5 })).toEqual(["limit:limit"]);
    expect(errorsOf({ ...base, order: [{ member: "played_at", direction: "desc" }] })).toEqual(["order:invalid"]);
  });
});

describe("sorting", () => {
  it("sorts on several columns and on a sub field of a grouping", () => {
    const order = [
      { member: "player_country_code", direction: "asc" },
      { member: "avg_acs", direction: "desc" },
      { member: "player_handle", direction: "asc" },
    ];
    expect(errorsOf({ ...base, order })).toEqual([]);
  });

  it("rejects a sub field of a grouping that is not selected, a repeat and too many sorts", () => {
    expect(errorsOf({ ...base, dimensions: ["played_at"], order: [{ member: "player_country_code", direction: "asc" }] })).toEqual(["order:invalid"]);
    expect(
      errorsOf({
        ...base,
        order: [
          { member: "avg_acs", direction: "asc" },
          { member: "avg_acs", direction: "desc" },
        ],
      }),
    ).toEqual(["order:duplicate"]);
    const four = ["avg_acs", "player_handle", "player_country_code", "avg_acs"].map((member) => ({ member, direction: "asc" }));
    expect(errorsOf({ ...base, order: four })).toEqual(["order:tooMany"]);
    expect(errorsOf({ ...base, order: { member: "avg_acs", direction: "asc" } })).toEqual(["order:invalid"]);
  });

  it("adds the sub field as a column without splitting the groups", () => {
    const { cubeQuery, columns } = buildCubeQuery(
      {
        ...base,
        order: [
          { member: "player_country_code", direction: "asc" },
          { member: "avg_acs", direction: "desc" },
        ],
      },
      schema,
    );
    expect(cubeQuery.dimensions).toEqual(["player_stats.player_handle", "player_stats.player_country_code", "player_stats.player_id"]);
    expect(cubeQuery.order).toEqual([
      ["player_stats.player_country_code", "asc"],
      ["player_stats.avg_acs", "desc"],
    ]);
    expect(columns.map((c) => c.member)).toEqual(["player_handle", "player_country_code", "avg_acs"]);
  });
});

describe("unscoped views", () => {
  it("needs neither a named entity nor a period on the small views only", () => {
    const rosters: ExplorerSchema = [{ name: "rosters", measures: [{ name: "total_players", type: "number" }], dimensions: [] }];
    const query = { view: "rosters", measures: ["total_players"], dimensions: [], granularity: "month", filters: [], order: [], limit: 100 };
    expect(validateQuery(query, rosters).ok).toBe(true);
    expect(errorsOf({ ...base, filters: [] })).toEqual(["filters:scope"]);
  });
});

describe("buildCubeQuery", () => {
  it("groups by the id next to a name, and by granularity for a date", () => {
    const { cubeQuery, columns } = buildCubeQuery(
      { ...base, dimensions: ["player_handle", "played_at"], order: [{ member: "played_at", direction: "asc" }] },
      schema,
    );
    expect(cubeQuery.dimensions).toEqual(["player_stats.player_handle", "player_stats.player_id"]);
    expect(cubeQuery.timeDimensions).toEqual([{ dimension: "player_stats.played_at", granularity: "month" }]);
    expect(cubeQuery.order).toEqual([["player_stats.played_at.month", "asc"]]);
    expect(columns.map((c) => c.key)).toEqual(["player_stats.player_handle", "player_stats.played_at.month", "player_stats.avg_acs"]);
  });
});
