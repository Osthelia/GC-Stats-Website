/**
 * GC-Stats - route
 *
 * Public JSON feed of the association ledger, as served by the Osthelia website.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { NextResponse } from "next/server";
import { getOstheliaFinanceEntries } from "@/lib/osthelia-website";

export async function GET() {
  const entries = await getOstheliaFinanceEntries();
  if (!entries) return NextResponse.json({ error: "Service unavailable" }, { status: 503, headers: { "Access-Control-Allow-Origin": "*" } });
  return NextResponse.json(entries, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=300",
    },
  });
}
