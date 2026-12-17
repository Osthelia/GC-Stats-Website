/**
 * GC-Stats - signature
 *
 * Checks that a webhook request really comes from Twitch EventSub and is recent.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import crypto from "node:crypto";

const MAX_AGE_MS = 10 * 60 * 1000;

export function isValidEventSubRequest(headers: Headers, body: string, secret: string, now = Date.now()): boolean {
  const id = headers.get("twitch-eventsub-message-id");
  const timestamp = headers.get("twitch-eventsub-message-timestamp");
  const signature = headers.get("twitch-eventsub-message-signature");
  if (!id || !timestamp || !signature) return false;
  if (!(Math.abs(now - Date.parse(timestamp)) <= MAX_AGE_MS)) return false;
  const expected = Buffer.from(
    `sha256=${crypto
      .createHmac("sha256", secret)
      .update(id + timestamp + body)
      .digest("hex")}`,
  );
  const presented = Buffer.from(signature);
  return presented.length === expected.length && crypto.timingSafeEqual(presented, expected);
}
