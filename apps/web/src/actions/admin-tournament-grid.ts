/**
 * GC-Stats - admin-tournament-grid
 *
 * Admin server actions linking a tournament to its GRID tournament, whose series are then matched to the matches.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { eq, inArray } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { PERMISSIONS, gameTables } from "@gc-stats/db";
import type { GameSlug } from "@gc-stats/db/game";
import { logActivity } from "@/lib/activity-log";
import { detectTournamentSeries, listTournamentGridMatches } from "@/lib/grid/auto-link";
import { fetchTournamentSeries, isGridConfigured } from "@/lib/grid/client";
import { isGridId } from "@/lib/grid/series-state";
import { requireActorPermission } from "@/lib/rbac";

export type TournamentGridError = "required" | "invalid" | "notConfigured" | "notFound" | "unavailable" | "tournamentMissing";
export type TournamentGridResult = { ok: true; linked: number } | { ok: false; error: TournamentGridError };

/** Saves the GRID tournament and links the matches. Saving the same id again searches for the matches still without series. */
export async function setTournamentGrid(game: GameSlug, tournamentId: number, input: string): Promise<TournamentGridResult> {
  const { tournaments, matchLiveData } = gameTables(game);
  const { userId } = await requireActorPermission(PERMISSIONS.tournamentsManage, game);

  const gridId = typeof input === "string" ? input.trim() : "";
  if (!gridId) return { ok: false, error: "required" };
  if (!isGridId(gridId)) return { ok: false, error: "invalid" };
  if (!isGridConfigured()) return { ok: false, error: "notConfigured" };

  const [tournament] = await db.select({ gridId: tournaments.gridTournamentId }).from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1);
  if (!tournament) return { ok: false, error: "tournamentMissing" };

  if (tournament.gridId !== gridId) {
    // Checked before saving: an unknown id must not replace a working one.
    const checked = await fetchTournamentSeries(gridId);
    if (!checked.ok) return checked;
    // The links found for the previous GRID tournament are wrong for this one.
    const previous = tournament.gridId ? (await listTournamentGridMatches(game, tournamentId)).map((match) => match.id) : [];
    await db.transaction(async (tx) => {
      await tx.update(tournaments).set({ gridTournamentId: gridId }).where(eq(tournaments.id, tournamentId));
      if (previous.length > 0) await tx.delete(matchLiveData).where(inArray(matchLiveData.matchId, previous));
      await logActivity(
        {
          game,
          subject: "tournament",
          subjectId: tournamentId,
          event: "updated",
          description: `Linked tournament #${tournamentId} to GRID tournament ${gridId}`,
          actorUserId: userId,
        },
        tx,
      );
    });
  }

  return detectTournamentSeries(game, tournamentId, gridId);
}

/** Stops following the GRID tournament and unlinks every match of the tournament. */
export async function removeTournamentGrid(game: GameSlug, tournamentId: number): Promise<void> {
  const { tournaments, matchLiveData } = gameTables(game);
  const { userId } = await requireActorPermission(PERMISSIONS.tournamentsManage, game);
  const ids = (await listTournamentGridMatches(game, tournamentId)).map((match) => match.id);

  await db.transaction(async (tx) => {
    await tx.update(tournaments).set({ gridTournamentId: null }).where(eq(tournaments.id, tournamentId));
    if (ids.length > 0) await tx.delete(matchLiveData).where(inArray(matchLiveData.matchId, ids));
    await logActivity(
      {
        game,
        subject: "tournament",
        subjectId: tournamentId,
        event: "updated",
        description: `Unlinked tournament #${tournamentId} from GRID`,
        actorUserId: userId,
      },
      tx,
    );
  });
}
