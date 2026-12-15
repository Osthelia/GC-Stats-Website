/**
 * GC-Stats - params
 *
 * Query parameter parsing of the League of Legends stats endpoints.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { parseDateParam, parsePositiveIntParam } from "../v1/params";
import { ApiV1Error } from "../v1/handler";

export const LOL_ROLES = ["top", "jungle", "mid", "adc", "support"] as const;

export type LolStatsFilter = { from?: string; to?: string; tournamentId?: number; champion?: string; role?: string; patch?: string };

export function parseLolStatsFilter(searchParams: URLSearchParams): LolStatsFilter {
  const role = searchParams.get("role")?.trim().toLowerCase() || undefined;
  if (role && !(LOL_ROLES as readonly string[]).includes(role)) throw new ApiV1Error(400, `Invalid "role": expected one of ${LOL_ROLES.join(", ")}`);

  return {
    from: parseDateParam(searchParams, "from"),
    to: parseDateParam(searchParams, "to"),
    tournamentId: parsePositiveIntParam(searchParams, "tournament_id"),
    champion: searchParams.get("champion")?.trim() || undefined,
    role,
    patch: searchParams.get("patch")?.trim() || undefined,
  };
}
