/**
 * GC-Stats - hub signature
 *
 * Check of the calls made by Osthelia Hub: HMAC SHA-256 of the timestamp,
 * method, path and body, with a shared secret.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import crypto from "node:crypto";

const MAX_CLOCK_SKEW_SECONDS = 300;

export type SignedRequest = { method: string; path: string; body: string; timestamp: string | null; signature: string | null };

export function isValidHubSignature(secret: string, request: SignedRequest, nowSeconds: number = Date.now() / 1000): boolean {
  const { method, path, body, timestamp, signature } = request;
  if (!timestamp || !signature || !/^\d{1,12}$/.test(timestamp)) return false;
  if (Math.abs(nowSeconds - Number(timestamp)) > MAX_CLOCK_SKEW_SECONDS) return false;

  const expected = Buffer.from(`v1=${crypto.createHmac("sha256", secret).update(`${timestamp}\n${method}\n${path}\n`).update(body).digest("hex")}`);
  const presented = Buffer.from(signature);
  return presented.length === expected.length && crypto.timingSafeEqual(presented, expected);
}
