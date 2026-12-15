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
import { parseTournamentsListFilter } from "@/lib/api/v2/params";
import { listTournamentsV2 } from "@/lib/api/v2/queries/tournaments";
import { API_GAME } from "@/lib/api/lol-game";

export async function GET(request: Request) {
  return withApiV1(request, "/lol/v1/tournaments", async () => {
    const filter = parseTournamentsListFilter(new URL(request.url).searchParams);
    return listTournamentsV2(API_GAME, filter);
  });
}
