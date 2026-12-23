/**
 * GC-Stats - appearances
 *
 * Who played which match, for which entrant, whatever the game stores it in (map or game scoreboards).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { eq } from "drizzle-orm";
import { readDb as db } from "@gc-stats/db/client";
import { leagueTablesOf, valorantTablesOf } from "@gc-stats/db";
import { gameHasSeriesGames, type GameSlug } from "@gc-stats/db/game";

/** Subquery with one row per player and map (or game): `personId`, `entrantId`, `matchId`. Join or filter it like a table. */
export function appearances(game: GameSlug) {
  if (gameHasSeriesGames(game)) {
    const { games, gamePlayerStats } = leagueTablesOf(game);
    return db
      .select({ personId: gamePlayerStats.personId, entrantId: gamePlayerStats.entrantId, matchId: games.matchId })
      .from(gamePlayerStats)
      .innerJoin(games, eq(games.id, gamePlayerStats.gameId))
      .as("appearances");
  }
  const { maps, mapPlayerStats } = valorantTablesOf(game);
  return db
    .select({ personId: mapPlayerStats.personId, entrantId: mapPlayerStats.entrantId, matchId: maps.matchId })
    .from(mapPlayerStats)
    .innerJoin(maps, eq(maps.id, mapPlayerStats.mapId))
    .as("appearances");
}
