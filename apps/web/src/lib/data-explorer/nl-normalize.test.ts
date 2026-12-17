/**
 * GC-Stats - data-explorer nl-normalize tests
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import { normalizeModelQuery } from "./nl-normalize";
import { buildSystemPrompt } from "./nl-prompt";
import type { ExplorerSchema } from "./types";

const schema: ExplorerSchema = [
  {
    name: "player_stats",
    measures: [
      { name: "total_kills", type: "number" },
      { name: "avg_acs", type: "number" },
    ],
    dimensions: [
      { name: "player_handle", type: "string" },
      { name: "player_id", type: "number" },
      { name: "map_id", type: "number" },
      { name: "played_at", type: "time" },
    ],
  },
];
const now = new Date("2026-12-14T12:00:00Z");
const base = { answerable: true, view: "player_stats", measures: ["total_kills"], dimensions: ["player_handle"], filters: [] };

describe("normalizeModelQuery", () => {
  it("gives nothing for a question the model cannot answer", () => {
    expect(normalizeModelQuery({ ...base, answerable: false }, schema, now)).toBeNull();
    expect(normalizeModelQuery({ ...base, view: "kill_stats" }, schema, now)).toBeNull();
    expect(normalizeModelQuery("text", schema, now)).toBeNull();
  });

  it("scopes an unscoped question to the last 90 days", () => {
    expect(normalizeModelQuery(base, schema, now)?.filters).toEqual([{ member: "played_at", operator: "inDateRange", values: ["2026-09-15", "2026-12-14"] }]);
  });

  it("adds no period to a question that names an entity", () => {
    const filters = [{ member: "player_stats.player_handle", operator: "equals", values: ["cabbit"] }];
    expect(normalizeModelQuery({ ...base, filters }, schema, now)?.filters).toEqual([{ member: "player_handle", operator: "equals", values: ["cabbit"] }]);
  });

  it("reads a set filter with values as an equals filter", () => {
    const filters = [{ member: "player_handle", operator: "set", values: ["cabbit", "Addi"] }];
    expect(normalizeModelQuery({ ...base, filters }, schema, now)?.filters).toEqual([
      { member: "player_handle", operator: "equals", values: ["cabbit", "Addi"] },
    ]);
  });

  it("moves members to their own list and drops hidden ids", () => {
    const query = normalizeModelQuery({ ...base, measures: ["player_stats.player_handle"], dimensions: ["total_kills", "map_id"] }, schema, now);
    expect(query).toMatchObject({ measures: ["total_kills"], dimensions: ["player_handle"] });
  });

  it("drops the type marks of the prompt from member names", () => {
    const filters = [{ member: "player_handle?", operator: "equals", values: ["cabbit"] }];
    const query = normalizeModelQuery({ ...base, dimensions: ["player_handle#"], filters }, schema, now);
    expect(query).toMatchObject({ dimensions: ["player_handle"], filters: [{ member: "player_handle" }] });
  });

  it("groups by date when a step and a sort by date are asked", () => {
    const order = [{ member: "played_at", direction: "asc" }];
    const query = normalizeModelQuery({ ...base, granularity: "week", order }, schema, now);
    expect(query).toMatchObject({ dimensions: ["player_handle", "played_at"], granularity: "week", order });
  });

  it("does not group by date for a step alone", () => {
    expect(normalizeModelQuery({ ...base, granularity: "month" }, schema, now)?.dimensions).toEqual(["player_handle"]);
  });

  it("selects the measure the rows are ordered by", () => {
    const query = normalizeModelQuery({ ...base, order: { member: "avg_acs", direction: "desc" }, limit: 10 }, schema, now);
    expect(query).toMatchObject({ measures: ["total_kills", "avg_acs"], order: [{ member: "avg_acs", direction: "desc" }], limit: 10 });
  });
});

describe("order of the model", () => {
  it("keeps a list of sorts, a sub field of a grouping and drops what cannot be sorted", () => {
    const withCountry: ExplorerSchema = [{ ...schema[0]!, dimensions: [...schema[0]!.dimensions, { name: "player_country_code", type: "string" }] }];
    const order = [
      { member: "player_country_code", direction: "asc" },
      { member: "avg_acs", direction: "desc" },
      { member: "nothing", direction: "asc" },
      { member: "avg_acs", direction: "asc" },
    ];
    const query = normalizeModelQuery({ ...base, order }, withCountry, now);
    expect(query?.order).toEqual([
      { member: "player_country_code", direction: "asc" },
      { member: "avg_acs", direction: "desc" },
    ]);
  });

  it("sorts on the first measure when nothing valid is asked", () => {
    expect(normalizeModelQuery({ ...base, order: [{ member: "nothing", direction: "asc" }] }, schema, now)?.order).toEqual([
      { member: "total_kills", direction: "desc" },
    ]);
  });
});

describe("buildSystemPrompt", () => {
  it("lists a field shared by two views once", () => {
    const view = (name: "player_stats" | "map_results") => ({
      name,
      measures: [{ name: "maps_played", type: "number" as const }],
      dimensions: [{ name: "map_name", type: "string" as const }],
    });
    const prompt = buildSystemPrompt([view("player_stats"), view("map_results")], "2026-12-14");
    expect(prompt.split("## All views")[1]!.match(/map_name/g)).toHaveLength(1);
    expect(prompt).toContain("## All views");
  });

  it("lists the fields of the schema and no hidden id", () => {
    const prompt = buildSystemPrompt(schema, "2026-12-14");
    expect(prompt).toContain("total_kills");
    expect(prompt).toContain("Today is 2026-12-14.");
    expect(prompt).not.toContain("map_id");
  });
});
