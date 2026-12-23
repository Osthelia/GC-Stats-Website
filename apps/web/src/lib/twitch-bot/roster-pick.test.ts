/**
 * GC-Stats - roster-pick tests
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import { pickCurrentTeam } from "./roster-pick";

const entry = (id: number, role: string, since: string | null, inactiveSince: string | null = null) => ({ id, role, since, inactiveSince });

describe("pickCurrentTeam", () => {
  it("prefers an active entry, then a playing one, then the latest", () => {
    expect(pickCurrentTeam([entry(1, "player", "2026-01-01", "2026-06-01"), entry(2, "coach", "2025-01-01")])?.id).toBe(2);
    expect(pickCurrentTeam([entry(1, "coach", "2026-01-01"), entry(2, "sub", "2024-01-01")])?.id).toBe(2);
    expect(pickCurrentTeam([entry(1, "player", null), entry(2, "player", "2025-03-01")])?.id).toBe(2);
  });
  it("returns null without entry", () => {
    expect(pickCurrentTeam([])).toBeNull();
  });
});
