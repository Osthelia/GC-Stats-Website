/**
 * GC-Stats - hub request
 *
 * Common entry of the Hub endpoints: configuration, bounded body, signature
 * and validation.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { NextResponse } from "next/server";
import type { z } from "zod";
import { readBody } from "@/lib/read-body";
import { isValidHubSignature } from "./signature";

const MIN_SECRET_LENGTH = 32;
const MAX_BODY_BYTES = 1024 * 1024;

export function hubError(status: number, error: string, field?: string): NextResponse {
  return NextResponse.json({ ok: false, error, ...(field ? { field } : {}) }, { status });
}

/** Raw body of a call signed by the Hub, or the response refusing it. */
export async function readHubRequest(request: Request): Promise<{ ok: true; body: string } | { ok: false; response: NextResponse }> {
  const secret = process.env.OSTHELIA_HUB_WEBHOOK_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) return { ok: false, response: hubError(503, "not_configured") };

  const body = await readBody(request, MAX_BODY_BYTES);
  if (body === null) return { ok: false, response: hubError(413, "body_too_large") };

  const valid = isValidHubSignature(secret, {
    method: request.method,
    path: new URL(request.url).pathname,
    body,
    timestamp: request.headers.get("x-osthelia-timestamp"),
    signature: request.headers.get("x-osthelia-signature"),
  });
  return valid ? { ok: true, body } : { ok: false, response: hubError(401, "unauthorized") };
}

/** Signed call whose body matches the schema, or the response refusing it. */
export async function parseHubRequest<T>(request: Request, schema: z.ZodType<T>): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  const signed = await readHubRequest(request);
  if (!signed.ok) return signed;

  let json: unknown;
  try {
    json = JSON.parse(signed.body);
  } catch {
    return { ok: false, response: hubError(400, "invalid_json") };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) return { ok: false, response: hubError(422, "invalid_payload", parsed.error.issues[0]?.path.join(".")) };
  return { ok: true, data: parsed.data };
}
