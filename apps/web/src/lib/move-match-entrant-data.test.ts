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
import { entrantReplacements } from "./move-match-entrant-data";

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
