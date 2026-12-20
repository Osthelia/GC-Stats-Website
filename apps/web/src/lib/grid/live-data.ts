/**
 * GC-Stats - live-data
 *
 * The live data of a match. Visitors read the snapshot stored in the database; the first one to find it old refreshes it.
 * The refresh is claimed by a single UPDATE, so only one replica asks GRID, and all requests share one budget per minute
 * (GRID_REQUESTS_PER_MINUTE), whatever the number of visitors.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, count, eq, gt, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { gameTables } from "@gc-stats/db";
import { GAMES, type GameSlug } from "@gc-stats/db/game";
import { checkRateLimitDb } from "@/lib/rate-limit-db";
import { fetchSeriesState, isGridConfigured } from "./client";
import { refreshSeconds, type LiveSeries } from "./series-state";

/** A match asked for within this delay is being watched. */
const WATCHED_SECONDS = 120;
const DEFAULT_REQUESTS_PER_MINUTE = 10;

export type StoredLiveData = { series: LiveSeries | null; ageMs: number | null };

/** The other matches, of every game, asked for recently. They share the GRID budget with this one. */
async function countOtherWatched(game: GameSlug, matchId: number): Promise<number> {
  const counts = await Promise.all(
    GAMES.map(async (slug) => {
      const { matchLiveData } = gameTables(slug);
      const [row] = await db
        .select({ value: count() })
        .from(matchLiveData)
        .where(
          and(
            gt(matchLiveData.attemptedAt, sql`now() - make_interval(secs => ${WATCHED_SECONDS})`),
            slug === game ? ne(matchLiveData.matchId, matchId) : undefined,
          ),
        );
      return row?.value ?? 0;
    }),
  );
  return counts.reduce((sum, value) => sum + value, 0);
}

async function refresh(game: GameSlug, matchId: number): Promise<void> {
  const { matchLiveData } = gameTables(game);
  const budget = Number(process.env.GRID_REQUESTS_PER_MINUTE) || DEFAULT_REQUESTS_PER_MINUTE;
  const interval = refreshSeconds(budget, (await countOtherWatched(game, matchId)) + 1);
  const [claimed] = await db
    .update(matchLiveData)
    .set({ attemptedAt: sql`now()` })
    .where(
      and(
        eq(matchLiveData.matchId, matchId),
        or(isNull(matchLiveData.attemptedAt), lt(matchLiveData.attemptedAt, sql`now() - make_interval(secs => ${interval})`)),
      ),
    )
    .returning({ seriesId: matchLiveData.gridSeriesId });
  if (!claimed) return;

  if (!(await checkRateLimitDb("grid:series-state", 60_000, budget))) return;

  const series = await fetchSeriesState(claimed.seriesId);
  if (!series) return;
  await db
    .update(matchLiveData)
    .set({ snapshot: series, fetchedAt: sql`now()` })
    // The match may have been linked to another series while GRID answered.
    .where(and(eq(matchLiveData.matchId, matchId), eq(matchLiveData.gridSeriesId, claimed.seriesId)));
}

/** The live data of a match, refreshed when old. Null when the match is not linked to a GRID series. */
export async function getMatchLiveData(game: GameSlug, matchId: number): Promise<StoredLiveData | null> {
  if (isGridConfigured()) await refresh(game, matchId);
  const { matchLiveData } = gameTables(game);
  const [row] = await db
    .select({
      snapshot: matchLiveData.snapshot,
      // Measured by the database, which wrote fetched_at: the visitor's clock plays no part.
      ageMs: sql<number | null>`(extract(epoch from now() - ${matchLiveData.fetchedAt}) * 1000)::float8`,
    })
    .from(matchLiveData)
    .where(eq(matchLiveData.matchId, matchId))
    .limit(1);
  return row ? { series: row.snapshot as LiveSeries | null, ageMs: row.ageMs } : null;
}

export async function isMatchLinkedToGrid(game: GameSlug, matchId: number): Promise<boolean> {
  return (await getMatchGridSeriesId(game, matchId)) !== null;
}

export async function getMatchGridSeriesId(game: GameSlug, matchId: number): Promise<string | null> {
  const { matchLiveData } = gameTables(game);
  const [row] = await db.select({ seriesId: matchLiveData.gridSeriesId }).from(matchLiveData).where(eq(matchLiveData.matchId, matchId)).limit(1);
  return row?.seriesId ?? null;
}
