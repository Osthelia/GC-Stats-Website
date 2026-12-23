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
import { parsePathId } from "@/lib/api/v1/params";
import { parseLolStatsFilter } from "@/lib/api/lol/params";
import { getLolTournamentStats } from "@/lib/api/lol/queries";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApiV1(request, "/lol/v1/tournaments/:id/stats", async () => {
    const { id } = await params;
    const filter = parseLolStatsFilter(new URL(request.url).searchParams);
    return getLolTournamentStats(parsePathId(id), filter);
  });
}
