/**
 * GC-Stats - matchlist-store
 *
 * Reads the matchlist of a Riot account and keeps its custom games (`val_riot_matchlist_entries`), as Riot
 * drops them from the list once enough newer games are played.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq } from "drizzle-orm";
// adminDb: these reads must see writes made moments earlier.
import { adminDb as db } from "@gc-stats/db/client";
import { valRiotMatchlistEntries as entries } from "@gc-stats/db";
import { getMatchlist, type RiotRelayError, type RiotRelayRegion } from "@/lib/riot-relay-client";

export type KnownGame = { matchId: string; startedAt: number };
/** `oldestAt` and `error` describe Riot's answer, `games` also holds the stored ones. */
export type AccountGames = { games: KnownGame[]; oldestAt: number | null; error: RiotRelayError | null };

export async function readStoredGames(region: RiotRelayRegion, puuid: string): Promise<KnownGame[]> {
  const rows = await db
    .select({ matchId: entries.apiMatchId, startedAt: entries.startedAt })
    .from(entries)
    .where(and(eq(entries.region, region), eq(entries.puuid, puuid)));
  return rows.map((row) => ({ matchId: row.matchId, startedAt: row.startedAt.getTime() }));
}

export async function readAccountGames(region: RiotRelayRegion, puuid: string): Promise<AccountGames> {
  const result = await getMatchlist(region, puuid);
  if (result.ok && result.data.games.length > 0) {
    await db
      .insert(entries)
      .values(result.data.games.map((game) => ({ region, puuid, apiMatchId: game.matchId, startedAt: new Date(game.gameStartTimeMillis) })))
      .onConflictDoNothing();
  }
  // The stored games include the ones just read.
  const games = await readStoredGames(region, puuid);
  return result.ok ? { games, oldestAt: result.data.oldestAt, error: null } : { games, oldestAt: null, error: result.error };
}
