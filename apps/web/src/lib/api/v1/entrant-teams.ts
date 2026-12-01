/**
 * GC-Stats - entrant-teams
 *
 * Resolves entrant ids to their team id, shared by the matches/map v1
 * endpoints that expose team_id at player or round granularity.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { inArray } from "drizzle-orm";
import { readDb as db } from "@gc-stats/db/client";
import { gameTables } from "@gc-stats/db";
import type { GameSlug } from "@gc-stats/db/game";

/** Resolves entrant ids to their team id (a bye/TBD entrant has none) — shared by the matches/map endpoints that expose team_id at player/round granularity. */
export async function resolveEntrantTeamIds(game: GameSlug, entrantIds: number[]): Promise<Map<number, number | null>> {
  const { entrants } = gameTables(game);
  if (entrantIds.length === 0) return new Map();
  const rows = await db
    .select({ id: entrants.id, teamId: entrants.teamId })
    .from(entrants)
    .where(inArray(entrants.id, entrantIds));
  return new Map(rows.map((r) => [r.id, r.teamId]));
}
