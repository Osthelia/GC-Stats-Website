/**
 * GC-Stats - admin-match-live-data
 *
 * Admin server actions linking a match to its GRID series (live data).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { and, eq, isNotNull, ne } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { PERMISSIONS, gameTables } from "@gc-stats/db";
import type { GameSlug } from "@gc-stats/db/game";
import { logActivity } from "@/lib/activity-log";
import { isUniqueViolation } from "@/lib/db-errors";
import { isGridId } from "@/lib/grid/series-state";
import { requireActorPermission } from "@/lib/rbac";

export type GridSeriesError = "required" | "invalid" | "alreadyLinked" | "matchNotFound";
export type GridSeriesResult = { ok: true } | { ok: false; error: GridSeriesError };

export async function setMatchGridSeries(game: GameSlug, matchId: number, input: string): Promise<GridSeriesResult> {
  const { matches, matchLiveData } = gameTables(game);
  const { userId } = await requireActorPermission(PERMISSIONS.tournamentsManage, game);

  const seriesId = typeof input === "string" ? input.trim() : "";
  if (!seriesId) return { ok: false, error: "required" };
  if (!isGridId(seriesId)) return { ok: false, error: "invalid" };

  const [match] = await db.select({ id: matches.id }).from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!match) return { ok: false, error: "matchNotFound" };
  const [current] = await db.select({ gridSeriesId: matchLiveData.gridSeriesId }).from(matchLiveData).where(eq(matchLiveData.matchId, matchId)).limit(1);
  // Saving the same series again must keep the stored state.
  if (current?.gridSeriesId === seriesId) return { ok: true };
  const [other] = await db
    .select({ matchId: matchLiveData.matchId })
    .from(matchLiveData)
    .where(and(eq(matchLiveData.gridSeriesId, seriesId), ne(matchLiveData.matchId, matchId)))
    .limit(1);
  if (other) return { ok: false, error: "alreadyLinked" };

  try {
    await db.transaction(async (tx) => {
      await tx
        .insert(matchLiveData)
        .values({ matchId, gridSeriesId: seriesId })
        // The stored state belongs to the previous series.
        .onConflictDoUpdate({ target: matchLiveData.matchId, set: { gridSeriesId: seriesId, snapshot: null, attemptedAt: null, fetchedAt: null } });
      await logActivity(
        {
          game,
          subject: "match",
          subjectId: matchId,
          event: "updated",
          description: `Linked match #${matchId} to GRID series ${seriesId}`,
          actorUserId: userId,
        },
        tx,
      );
    });
  } catch (error) {
    // Another match took the series since the check above.
    if (isUniqueViolation(error, `${game === "lol" ? "lol" : "val"}_match_live_data_series_unique`)) return { ok: false, error: "alreadyLinked" };
    throw error;
  }
  return { ok: true };
}

export async function unlinkMatchGridSeries(game: GameSlug, matchId: number): Promise<GridSeriesResult> {
  const { matchLiveData } = gameTables(game);
  const { userId } = await requireActorPermission(PERMISSIONS.tournamentsManage, game);

  await db.transaction(async (tx) => {
    // The row stays, without series: the automatic detection must not link the match again.
    const [removed] = await tx
      .update(matchLiveData)
      .set({ gridSeriesId: null, snapshot: null, attemptedAt: null, fetchedAt: null })
      .where(and(eq(matchLiveData.matchId, matchId), isNotNull(matchLiveData.gridSeriesId)))
      .returning({ matchId: matchLiveData.matchId });
    if (!removed) return;
    await logActivity(
      { game, subject: "match", subjectId: matchId, event: "updated", description: `Unlinked match #${matchId} from GRID`, actorUserId: userId },
      tx,
    );
  });
  return { ok: true };
}
