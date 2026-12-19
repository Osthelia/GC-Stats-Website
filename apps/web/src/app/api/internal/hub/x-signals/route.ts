/**
 * GC-Stats - route
 *
 * One tweet fetched and classified by Osthelia Hub, queued for the admin review.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { NextResponse } from "next/server";
import { signalSchema } from "@/lib/hub/payloads";
import { parseHubRequest } from "@/lib/hub/request";
import { saveSignal } from "@/lib/hub/store";

export async function POST(request: Request) {
  const parsed = await parseHubRequest(request, signalSchema);
  if (!parsed.ok) return parsed.response;
  // Accounts are never deleted alone, an unknown handle will not appear later: nothing to retry.
  if (!(await saveSignal(parsed.data))) console.warn("[hub] signal of an unknown account ignored (@%s)", parsed.data.tweet.handle);
  return new NextResponse(null, { status: 204 });
}
