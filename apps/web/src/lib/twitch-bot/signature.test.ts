/**
 * GC-Stats - signature tests
 *
 *
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { isValidEventSubRequest } from "./signature";

const now = Date.parse("2026-12-17T12:00:00Z");

function signed(secret: string, timestamp = new Date(now).toISOString()) {
  const signature = `sha256=${crypto.createHmac("sha256", secret).update(`id1${timestamp}{}`).digest("hex")}`;
  return new Headers({ "twitch-eventsub-message-id": "id1", "twitch-eventsub-message-timestamp": timestamp, "twitch-eventsub-message-signature": signature });
}

describe("isValidEventSubRequest", () => {
  it("accepts a signed recent request", () => {
    expect(isValidEventSubRequest(signed("s"), "{}", "s", now)).toBe(true);
  });
  it("rejects a wrong secret, a changed body, an old request and missing headers", () => {
    expect(isValidEventSubRequest(signed("other"), "{}", "s", now)).toBe(false);
    expect(isValidEventSubRequest(signed("s"), "{ }", "s", now)).toBe(false);
    expect(isValidEventSubRequest(signed("s", "2026-12-17T11:00:00Z"), "{}", "s", now)).toBe(false);
    expect(isValidEventSubRequest(new Headers(), "{}", "s", now)).toBe(false);
  });
});
