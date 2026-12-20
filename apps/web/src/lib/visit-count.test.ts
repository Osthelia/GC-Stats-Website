/**
 * GC-Stats - visit-count tests
 *
 * Hashing and bot detection of the visit count.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import { toVisitHash } from "./visit-count";

const BROWSER = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";
const request = (agent: string) => new Headers({ "user-agent": agent, "x-forwarded-for": "203.0.113.7" });

describe("toVisitHash", () => {
  it("tells bots from people", () => {
    expect(toVisitHash(request(BROWSER), "2026-03-09", "key").bot).toBe(false);
    expect(toVisitHash(request("Mozilla/5.0 (compatible; Googlebot/2.1)"), "2026-03-09", "key").bot).toBe(true);
    expect(toVisitHash(request(""), "2026-03-09", "key").bot).toBe(true);
  });

  it("changes every day", () => {
    expect(toVisitHash(request(BROWSER), "2026-03-09", "key").hash).not.toBe(toVisitHash(request(BROWSER), "2026-03-10", "key").hash);
  });
});
