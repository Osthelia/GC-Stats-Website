/**
 * GC-Stats - hub signature test
 *
 * Reference signature shared with the tests of the Hub.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import { isValidHubSignature } from "./signature";

const request = {
  method: "POST",
  path: "/x-signals",
  body: "{}",
  timestamp: "1700000000",
  signature: "v1=8168221bb991046892104a7f982dd665cb0e760cb4573e2b27d01ff8ad611496",
};

describe("isValidHubSignature", () => {
  it("accepts the reference signature of the Hub", () => {
    expect(isValidHubSignature("secret", request, 1_700_000_000)).toBe(true);
  });

  it("refuses an old, altered or unsigned call", () => {
    expect(isValidHubSignature("secret", request, 1_700_000_301)).toBe(false);
    expect(isValidHubSignature("other", request, 1_700_000_000)).toBe(false);
    expect(isValidHubSignature("secret", { ...request, body: "{ }" }, 1_700_000_000)).toBe(false);
    expect(isValidHubSignature("secret", { ...request, path: "/x-accounts" }, 1_700_000_000)).toBe(false);
    expect(isValidHubSignature("secret", { ...request, signature: null }, 1_700_000_000)).toBe(false);
  });
});
