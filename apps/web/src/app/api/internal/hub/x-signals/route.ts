/**
 * GC-Stats - route
 *
 * One tweet fetched and classified by Osthelia Hub: a team tweet is queued for the admin review, a player
 * tweet is stored for audit and for GC Scouting.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { NextResponse } from "next/server";
import { hubSignalSchema } from "@/lib/hub/payloads";
import { parseHubRequest } from "@/lib/hub/request";
import { savePlayerSignal, saveSignal } from "@/lib/hub/store";

export async function POST(request: Request) {
  const parsed = await parseHubRequest(request, hubSignalSchema);
  if (!parsed.ok) return parsed.response;
  // An unknown handle will not appear later (accounts are never deleted alone, a player link only changes): nothing to retry.
  const saved = parsed.data.kind === "player" ? await savePlayerSignal(parsed.data) : await saveSignal(parsed.data);
  if (!saved) console.warn("[hub] signal of an unknown %s ignored (@%s)", parsed.data.kind, parsed.data.tweet.handle);
  return new NextResponse(null, { status: 204 });
}
