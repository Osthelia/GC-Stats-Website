/**
 * GC-Stats - route
 *
 * Serves the generated OpenAPI document (`npm run generate:openapi`) for the
 * public API, so clients and doc tools can fetch it at /api/openapi.json.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { NextResponse } from "next/server";
import openapi from "../../../../openapi.json";
import { publicGames } from "@/lib/public-games";

/** Public OpenAPI 3.1 document for the read-only stats API. */
export async function GET() {
  const games: readonly string[] = publicGames();
  const paths = Object.fromEntries(Object.entries(openapi.paths).filter(([path]) => games.includes(path.split("/")[1]!)));
  return NextResponse.json(
    { ...openapi, paths },
    {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "public, max-age=300",
      },
    },
  );
}
