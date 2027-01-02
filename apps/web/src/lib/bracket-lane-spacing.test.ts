/**
 * GC-Stats - bracket-lane-spacing.test
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { layoutBracket } from "@osthelia/bracket-engine";
import { describe, expect, it } from "vitest";
import { spaceOutLanes } from "@/lib/bracket-lane-spacing";

const OPTS = { rowHeight: 100, laneGap: 50 };
const BOX = 50;

/** Two separate brackets of four quarterfinals, two semifinals and a final: a1-a7 and b1-b7. */
function twoBrackets() {
  const matches = ["a", "b"].flatMap((c) =>
    [1, 2, 3, 4, 5, 6, 7].map((n) => ({
      id: `${c}${n}`,
      containerId: c,
      round: n <= 4 ? 1 : n <= 6 ? 2 : 3,
      displayOrder: n <= 4 ? n - 1 : n <= 6 ? n - 5 : 0,
    })),
  );
  const edges = ["a", "b"].flatMap((c) =>
    [
      [1, 5],
      [2, 5],
      [3, 6],
      [4, 6],
      [5, 7],
      [6, 7],
    ].map(([from, to]) => ({ fromMatchId: `${c}${from}`, toMatchId: `${c}${to}`, fromResult: "winner" as const })),
  );
  const layout = layoutBracket(matches, edges, ["a", "b"], { columnWidth: 260, ...OPTS });
  const matchLane = new Map(matches.map((m) => [m.id, layout.laneIndexByContainer.get(m.containerId)]));
  const space = (extraBelow: Map<string, number>) => spaceOutLanes(layout, matchLane, extraBelow, OPTS);
  return { layout, space };
}

describe("spaceOutLanes", () => {
  it("keeps the layout as it is when nothing hangs below a match", () => {
    const { layout, space } = twoBrackets();
    const result = space(new Map());
    expect(result.positions).toEqual(layout.positions);
    expect(result.laneOffsetY).toEqual(layout.laneOffsetY);
    expect(result.totalHeight).toBe(layout.totalHeight);
  });

  it("does not stretch any round when the semifinals already have enough space", () => {
    const { layout, space } = twoBrackets();
    const result = space(
      new Map([
        ["a5", BOX],
        ["a6", BOX],
      ]),
    );
    expect(result.positions).toEqual(layout.positions);
  });

  it("only stretches the lane that needs room, and keeps its matches centered", () => {
    const { space } = twoBrackets();
    const { positions, laneOffsetY } = space(new Map([["a1", BOX]]));
    const y = (id: string) => positions.get(id)!.y;
    expect(y("a2") - y("a1")).toBe(150);
    expect(y("a5")).toBe((y("a1") + y("a2")) / 2);
    expect(y("b2") - y("b1")).toBe(100);
    expect(y("b1")).toBe(laneOffsetY.get(1));
    expect(laneOffsetY.get(1)).toBe(y("a4") + 100 + 50);
  });

  it("leaves room between two lanes for a box below the last match", () => {
    const { layout, space } = twoBrackets();
    const { positions, laneOffsetY } = space(new Map([["a4", BOX]]));
    expect(positions.get("a4")).toEqual(layout.positions.get("a4"));
    expect(laneOffsetY.get(1)).toBe(layout.laneOffsetY.get(1)! + BOX);
  });
});
