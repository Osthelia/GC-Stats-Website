/**
 * GC-Stats - route
 *
 * Accounts followed by the roster watch, read by Osthelia Hub before each pass.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { NextResponse } from "next/server";
import { readHubRequest } from "@/lib/hub/request";
import { listFollowedAccounts } from "@/lib/hub/store";

export async function GET(request: Request) {
  const signed = await readHubRequest(request);
  if (!signed.ok) return signed.response;
  return NextResponse.json({ accounts: await listFollowedAccounts() }, { headers: { "Cache-Control": "no-store" } });
}
