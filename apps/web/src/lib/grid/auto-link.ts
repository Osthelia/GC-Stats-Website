/**
 * GC-Stats - auto-link
 *
 * Links the matches of a tournament to the series of its GRID tournament: when an admin sets it, and again for a match going
 * live without a series (bracket matches get their teams late).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { asc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@gc-stats/db/client";
import { gameTables } from "@gc-stats/db";
import type { GameSlug } from "@gc-stats/db/game";
import { checkRateLimitDb } from "@/lib/rate-limit-db";
import { fetchTournamentSeries, isGridConfigured } from "./client";
import { detectSeries } from "./match-detection";

/** Delay between two automatic searches for one tournament. */
const RETRY_MS = 5 * 60_000;

export type TournamentGridMatch = {
  id: number;
  scheduledAt: Date | null;
  teamA: (string | null)[];
  teamB: (string | null)[];
  /** False when the match was never linked nor unlinked: only those are searched for. */
  decided: boolean;
  seriesId: string | null;
};

export async function getTournamentGridId(game: GameSlug, tournamentId: number): Promise<string | null> {
  const { tournaments } = gameTables(game);
  const [row] = await db.select({ id: tournaments.gridTournamentId }).from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1);
  return row?.id ?? null;
}

export async function listTournamentGridMatches(game: GameSlug, tournamentId: number): Promise<TournamentGridMatch[]> {
  const { matches, matchLiveData, stageContainers, stages, entrants, teams } = gameTables(game);
  const entrantA = alias(entrants, "entrant_a");
  const entrantB = alias(entrants, "entrant_b");
  const teamA = alias(teams, "team_a");
  const teamB = alias(teams, "team_b");

  const rows = await db
    .select({
      id: matches.id,
      scheduledAt: matches.scheduledAt,
      aDisplay: entrantA.displayName,
      aName: teamA.name,
      aTag: teamA.shortName,
      bDisplay: entrantB.displayName,
      bName: teamB.name,
      bTag: teamB.shortName,
      linkedMatchId: matchLiveData.matchId,
      seriesId: matchLiveData.gridSeriesId,
    })
    .from(matches)
    .innerJoin(stageContainers, eq(stageContainers.id, matches.containerId))
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .leftJoin(entrantA, eq(entrantA.id, matches.entrantAId))
    .leftJoin(entrantB, eq(entrantB.id, matches.entrantBId))
    .leftJoin(teamA, eq(teamA.id, entrantA.teamId))
    .leftJoin(teamB, eq(teamB.id, entrantB.teamId))
    .leftJoin(matchLiveData, eq(matchLiveData.matchId, matches.id))
    .where(eq(stages.tournamentId, tournamentId))
    .orderBy(asc(matches.scheduledAt), asc(matches.id));

  return rows.map((row) => ({
    id: row.id,
    scheduledAt: row.scheduledAt,
    teamA: [row.aDisplay, row.aName, row.aTag],
    teamB: [row.bDisplay, row.bName, row.bTag],
    seriesId: row.seriesId,
    decided: row.linkedMatchId !== null,
  }));
}

export type DetectionResult = { ok: true; linked: number } | { ok: false; error: "notFound" | "unavailable" };

/** Links every match still undecided that GRID's schedule identifies. */
export async function detectTournamentSeries(game: GameSlug, tournamentId: number, gridTournamentId: string): Promise<DetectionResult> {
  const { matchLiveData } = gameTables(game);
  const fetched = await fetchTournamentSeries(gridTournamentId);
  if (!fetched.ok) return fetched;

  const all = await listTournamentGridMatches(game, tournamentId);
  const taken = new Set(all.map((match) => match.seriesId));
  const found = detectSeries(
    all.filter((match) => !match.decided),
    fetched.series.filter((series) => !taken.has(series.id)),
  );
  if (found.size === 0) return { ok: true, linked: 0 };

  // A series taken by another tournament's match, or a match linked meanwhile, is skipped.
  const inserted = await db
    .insert(matchLiveData)
    .values([...found].map(([matchId, gridSeriesId]) => ({ matchId, gridSeriesId })))
    .onConflictDoNothing()
    .returning({ matchId: matchLiveData.matchId });
  return { ok: true, linked: inserted.length };
}

/** Whether the match has a GRID series, searching for it first if its tournament is followed on GRID. */
export async function ensureMatchGridSeries(game: GameSlug, matchId: number): Promise<boolean> {
  const { matches, matchLiveData, stageContainers, stages, tournaments } = gameTables(game);
  const readRow = async () =>
    (await db.select({ seriesId: matchLiveData.gridSeriesId }).from(matchLiveData).where(eq(matchLiveData.matchId, matchId)).limit(1))[0];

  const row = await readRow();
  if (row) return row.seriesId !== null;
  if (!isGridConfigured()) return false;

  const [tournament] = await db
    .select({ id: tournaments.id, gridId: tournaments.gridTournamentId })
    .from(matches)
    .innerJoin(stageContainers, eq(stageContainers.id, matches.containerId))
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .innerJoin(tournaments, eq(tournaments.id, stages.tournamentId))
    .where(eq(matches.id, matchId))
    .limit(1);
  if (!tournament?.gridId) return false;
  if (!(await checkRateLimitDb(`grid:detect:${game}:${tournament.id}`, RETRY_MS, 1))) return false;

  await detectTournamentSeries(game, tournament.id, tournament.gridId);
  return !!(await readRow())?.seriesId;
}
