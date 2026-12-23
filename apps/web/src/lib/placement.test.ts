/**
 * GC-Stats - placement.test
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import { englishPlacementLabel } from "./placement-en";

describe("englishPlacementLabel", () => {
  it("spells out the podium and numbers the rest", () => {
    expect([1, 2, 3, 4, 11, 22].map((n) => englishPlacementLabel(n, n))).toEqual([
      "First place",
      "Second place",
      "Third place",
      "4th place",
      "11th place",
      "22nd place",
    ]);
  });

  it("names a shared place by its two ends", () => {
    expect([englishPlacementLabel(5, 6), englishPlacementLabel(25, 32)]).toEqual(["5-6th place", "25-32nd place"]);
  });
});
