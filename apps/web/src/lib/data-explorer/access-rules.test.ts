/**
 * GC-Stats - data-explorer access-rules.test
 *
 * Access modes and tiers.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import { accessDenial, explorerTier } from "./access-rules";
import { type ACCESS_MODES, RATE_TIERS } from "./config-shared";

describe("explorerTier", () => {
  it("ranks staff over invited over signed in", () => {
    expect(explorerTier({ signedIn: false, staff: false, invited: false })).toBe("anonymous");
    expect(explorerTier({ signedIn: true, staff: false, invited: false })).toBe("user");
    expect(explorerTier({ signedIn: true, staff: false, invited: true })).toBe("api");
    expect(explorerTier({ signedIn: true, staff: true, invited: true })).toBe("staff");
  });
});

describe("accessDenial", () => {
  const table = (mode: (typeof ACCESS_MODES)[number]) => RATE_TIERS.map((tier) => accessDenial(mode, tier));

  it("opens each mode to its tiers", () => {
    expect(table("public")).toEqual([null, null, null, null]);
    expect(table("signedIn")).toEqual(["signedOut", null, null, null]);
    expect(table("invite")).toEqual(["signedOut", "notEnabled", null, null]);
    expect(table("closed")).toEqual(["closed", "closed", "closed", null]);
  });
});
