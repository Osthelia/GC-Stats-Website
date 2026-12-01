import { describe, expect, it } from "vitest";
import { WIDGETS_URL, buildHeadToHeadWidgetUrl, buildHeatmapWidgetUrl, parseHeadToHeadWidgetParams, parseHeatmapWidgetParams } from "./widget-params";

describe("parseHeatmapWidgetParams", () => {
  it("returns neutral defaults for an empty query", () => {
    expect(parseHeatmapWidgetParams({})).toEqual({
      map: null,
      tournamentId: null,
      startDate: null,
      endDate: null,
      side: null,
      teamId: null,
      playerId: null,
      eventTypes: [],
      agent: null,
      color: null,
      timeStart: null,
      timeEnd: null,
      timeReference: "round",
      rotation: "atk",
      credit: false,
    });
  });

  it("lower cases a known map and drops an unknown one", () => {
    expect(parseHeatmapWidgetParams({ map: "Ascent" }).map).toBe("ascent");
    expect(parseHeatmapWidgetParams({ map: "nowhere" }).map).toBeNull();
  });

  it("only keeps valid sides", () => {
    expect(parseHeatmapWidgetParams({ side: "def" }).side).toBe("def");
    expect(parseHeatmapWidgetParams({ side: "mid" }).side).toBeNull();
  });

  it("filters the event types", () => {
    expect(parseHeatmapWidgetParams({ event_type: "kill, plant,foo" }).eventTypes).toEqual(["kill", "plant"]);
  });

  it("only keeps a known agent", () => {
    expect(parseHeatmapWidgetParams({ agent: "Jett" }).agent).toBe("Jett");
    expect(parseHeatmapWidgetParams({ agent: "Nobody" }).agent).toBeNull();
  });

  it("accepts a 6 digit hex color with or without #", () => {
    expect(parseHeatmapWidgetParams({ color: "#FF00aa" }).color).toBe("FF00aa");
    expect(parseHeatmapWidgetParams({ color: "ff00aa" }).color).toBe("ff00aa");
    expect(parseHeatmapWidgetParams({ color: "red" }).color).toBeNull();
  });

  it("drops a negative time start and an end before the start", () => {
    expect(parseHeatmapWidgetParams({ time_start: "-5" }).timeStart).toBeNull();
    expect(parseHeatmapWidgetParams({ time_start: "30", time_end: "10" })).toMatchObject({ timeStart: 30, timeEnd: null });
    expect(parseHeatmapWidgetParams({ time_start: "10", time_end: "30" })).toMatchObject({ timeStart: 10, timeEnd: 30 });
  });

  it("reads the first value of a repeated param", () => {
    expect(parseHeatmapWidgetParams({ team_id: ["4", "5"] }).teamId).toBe(4);
  });

  it("ignores non numeric ids", () => {
    expect(parseHeatmapWidgetParams({ team_id: "abc" }).teamId).toBeNull();
  });

  it("reads reference, rotation and credit", () => {
    expect(parseHeatmapWidgetParams({ time_reference: "plant", rotation: "def", credit: "1" })).toMatchObject({
      timeReference: "plant",
      rotation: "def",
      credit: true,
    });
    expect(parseHeatmapWidgetParams({ credit: "true" }).credit).toBe(false);
  });
});

describe("buildHeatmapWidgetUrl", () => {
  it("needs a map", () => {
    expect(buildHeatmapWidgetUrl({})).toBeNull();
  });

  it("builds a minimal URL", () => {
    expect(buildHeatmapWidgetUrl({ map: "ascent" })).toBe(`${WIDGETS_URL}/heatmap?map=ascent`);
  });

  it("omits default values and keeps explicit ones", () => {
    const url = buildHeatmapWidgetUrl({ map: "ascent", timeReference: "round", rotation: "def", credit: true, eventTypes: ["kill", "plant"], teamId: 3 })!;
    const query = new URL(url).searchParams;
    expect(query.get("rotation")).toBe("def");
    expect(query.get("credit")).toBe("1");
    expect(query.get("event_type")).toBe("kill,plant");
    expect(query.get("team_id")).toBe("3");
    expect(query.has("time_reference")).toBe(false);
  });

  it("round trips through the parser", () => {
    const parsed = parseHeatmapWidgetParams({ map: "bind", side: "atk", team_id: "2", time_start: "5", time_end: "20", color: "00ff00" });
    const query = new URL(buildHeatmapWidgetUrl(parsed)!).searchParams;
    expect(parseHeatmapWidgetParams(Object.fromEntries(query))).toEqual(parsed);
  });
});

describe("head to head widget", () => {
  it("parses a bracketed map pool", () => {
    expect(parseHeadToHeadWidgetParams({ mappool: "[Ascent, Bind]" }).mapPool).toEqual(["Ascent", "Bind"]);
  });

  it("parses a plain map pool and an empty one", () => {
    expect(parseHeadToHeadWidgetParams({ mappool: "Ascent,,Bind" }).mapPool).toEqual(["Ascent", "Bind"]);
    expect(parseHeadToHeadWidgetParams({ mappool: "[]" }).mapPool).toEqual([]);
    expect(parseHeadToHeadWidgetParams({}).mapPool).toEqual([]);
  });

  it("reads both teams and the patch", () => {
    expect(parseHeadToHeadWidgetParams({ team_a: "1", team_b: "2", patch: "9.04" })).toMatchObject({ teamA: 1, teamB: 2, patch: "9.04" });
  });

  it("needs both teams to build a URL", () => {
    expect(buildHeadToHeadWidgetUrl({ teamA: 1 })).toBeNull();
    expect(buildHeadToHeadWidgetUrl({ teamA: 1, teamB: 2, mapPool: ["Ascent", "Bind"], credit: true })).toBe(
      `${WIDGETS_URL}/head-to-head?team_a=1&team_b=2&mappool=Ascent%2CBind&credit=1`,
    );
  });
});
