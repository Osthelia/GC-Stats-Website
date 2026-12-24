/**
 * GC-Stats - passkey-reset-notice.test
 *
 * Tests for passkey-reset-notice.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import { passkeyNoticeApplies, snoozedUntil } from "./passkey-reset-notice";

const now = new Date("2027-01-01T00:00:00Z");

describe("passkey reset notice", () => {
  it("applies only to users flagged by the import", () => {
    expect(passkeyNoticeApplies({}, now)).toBe(false);
    expect(passkeyNoticeApplies(null, now)).toBe(false);
    expect(passkeyNoticeApplies({ passkeyReset: { hadPasskey: true } }, now)).toBe(true);
  });

  it("hides for 30 days after Not now", () => {
    const hidden = { passkeyReset: { hadPasskey: true, dismissedUntil: snoozedUntil(now) } };
    expect(snoozedUntil(now)).toBe("2027-01-31T00:00:00.000Z");
    expect(passkeyNoticeApplies(hidden, new Date("2027-01-30T00:00:00Z"))).toBe(false);
    expect(passkeyNoticeApplies(hidden, new Date("2027-01-31T00:00:01Z"))).toBe(true);
  });

  it("ignores a broken date", () => {
    expect(passkeyNoticeApplies({ passkeyReset: { hadPasskey: true, dismissedUntil: "x" } }, now)).toBe(true);
  });
});
