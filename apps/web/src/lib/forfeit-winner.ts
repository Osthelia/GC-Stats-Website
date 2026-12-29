/**
 * GC-Stats - forfeit-winner
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { sql } from "drizzle-orm";
import { gameTables, leagueTablesOf, valorantTablesOf } from "@gc-stats/db";
import { gameHasMaps, type GameSlug } from "@gc-stats/db/game";

/**
 * Column for a select on the matches table: the winner of a completed match whose games (maps) were all forfeited
 * by the other team, null for any other match. Such a match is shown as W - FF, its stored score stays as it is.
 */
export function forfeitWinnerId(game: GameSlug) {
  const { matches } = gameTables(game);
  const games = gameHasMaps(game) ? valorantTablesOf(game).maps : leagueTablesOf(game).games;
  // A Valorant map closed without being played is completed too, but has no score.
  const played = gameHasMaps(game) ? sql`${valorantTablesOf(game).maps.teamAScore} is not null` : sql`true`;
  // Kept in a nested sql: Drizzle drops the table name of columns written directly in a selected expression.
  const onlyForfeits = sql`(
    exists (select 1 from ${games} where ${games.matchId} = ${matches.id} and ${games.isForfeit})
    and not exists (select 1 from ${games} where ${games.matchId} = ${matches.id} and ${games.isCompleted} and not ${games.isForfeit} and ${played})
  )`;
  return sql<
    number | null
  >`case when ${matches.status} = 'completed' and least(${matches.scoreA}, ${matches.scoreB}) <= 0 and ${onlyForfeits} then ${matches.winnerId} end`.mapWith(
    Number,
  );
}
