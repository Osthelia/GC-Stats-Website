/**
 * GC-Stats - route
 *
 * State of the followed accounts after a pass of Osthelia Hub.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { NextResponse } from "next/server";
import { accountStatusSchema } from "@/lib/hub/payloads";
import { parseHubRequest } from "@/lib/hub/request";
import { saveAccountStatuses } from "@/lib/hub/store";

export async function POST(request: Request) {
  const parsed = await parseHubRequest(request, accountStatusSchema);
  if (!parsed.ok) return parsed.response;
  await saveAccountStatuses(parsed.data);
  return new NextResponse(null, { status: 204 });
}
