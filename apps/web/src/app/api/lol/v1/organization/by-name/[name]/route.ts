/**
 * GC-Stats - route
 *
 * League of Legends public API endpoint.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { API_GAME } from "@/lib/api/lol-game";
import { withApiV1 } from "@/lib/api/v1/handler";
import { searchOrganizationsByNameV2 } from "@/lib/api/v2/queries/organizations";
import { TEAM_PLAYER_ENTITY_COST } from "@/lib/api/v2/rate-limit-costs";

export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  return withApiV1(
    request,
    "/lol/v1/organization/by-name/:name",
    async () => {
      const { name } = await params;
      return searchOrganizationsByNameV2(API_GAME, name);
    },
    TEAM_PLAYER_ENTITY_COST,
  );
}
