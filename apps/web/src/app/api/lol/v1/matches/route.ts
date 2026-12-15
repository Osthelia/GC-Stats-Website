/**
 * GC-Stats - route
 *
 * League of Legends public API endpoint.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { withApiV1 } from "@/lib/api/v1/handler";
import { parseMatchesFilter } from "@/lib/api/v2/params";
import { getMatchesV3 } from "@/lib/api/v3/queries/matches";
import { API_GAME } from "@/lib/api/lol-game";

export async function GET(request: Request) {
  return withApiV1(request, "/lol/v1/matches", async () => getMatchesV3(API_GAME, parseMatchesFilter(new URL(request.url).searchParams)));
}
