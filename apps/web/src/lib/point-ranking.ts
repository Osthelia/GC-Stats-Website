/**
 * GC-Stats - point-ranking
 *
 * Public ranking of one point type. A team earns points two ways, in every visible tournament bound to the point
 * type: the points of the placement rule it resolved to, and the "match win points" of a stage for each match it won
 * in that stage. Totals are computed on read from those results, so they always follow a corrected score or rule.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { cache } from "react";
import { and, asc, eq, inArray, isNotNull, isNull, gt, or, sql } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { gameTables } from "@gc-stats/db";
import { getCurrentLogoUrlsThemed } from "@/lib/admin-logos";
import type { GameSlug } from "@gc-stats/db/game";

export type PointTypeInfo = {
  id: number;
  name: string;
  startDate: string;
  endDate: string;
  logoUrl: string | null;
  logoUrlLight: string | null;
};

/** A ghost tournament (an uncovered mix) has no page of its own, but its points still count. */
export type PointRankingTournament = { id: number; name: string; isGhost: boolean };

/** One line of a team's points: the result it reached, or the matches it won in a stage. */
export type PointBreakdownEntry =
  | { kind: "placement"; tournamentId: number; placement: number; placementTo: number; points: number }
  | { kind: "matchWins"; tournamentId: number; stageName: string; wins: number; pointsPerWin: number; points: number }
  /** A manual addition or removal: the category is the ranking column it lands in, the reason is shown publicly. */
  | { kind: "adjustment"; category: string; reason: string; awardedAt: string; points: number };

export type PointRankingRow = {
  rank: number;
  teamId: number;
  name: string;
  shortName: string | null;
  logoUrl: string | null;
  logoUrlLight: string | null;
  total: number;
  placementPoints: number;
  matchPoints: number;
  /** Points earned in each tournament, by tournament id. */
  /** Manual points of each category, by category name. */
  byCategory: Record<string, number>;
  byTournament: Record<number, number>;
  breakdown: PointBreakdownEntry[];
};

export type PointRanking = { tournaments: PointRankingTournament[]; categories: string[]; rows: PointRankingRow[] };

export const getPointTypeInfo = cache(async (game: GameSlug, id: number): Promise<PointTypeInfo | null> => {
  const { pointTypes } = gameTables(game);
  const [row] = await db
    .select({ id: pointTypes.id, name: pointTypes.name, startDate: pointTypes.startDate, endDate: pointTypes.endDate })
    .from(pointTypes)
    .where(eq(pointTypes.id, id))
    .limit(1);
  if (!row) return null;
  const logos = await getCurrentLogoUrlsThemed("point-type", [id], game);
  return { ...row, logoUrl: logos.get(id)?.dark ?? null, logoUrlLight: logos.get(id)?.light ?? null };
});

export async function getPointRanking(game: GameSlug, pointTypeId: number): Promise<PointRanking> {
  const { pointEntries, tournaments, entrants, stageQualifications, qualificationResults, matches, stageContainers, stages, teams } = gameTables(game);

  const tournamentRows = await db
    .select({ id: tournaments.id, name: tournaments.name, isGhost: tournaments.isGhost })
    .from(tournaments)
    // Ghost tournaments are never "active" (they have no page), but they can still award points.
    .where(and(eq(tournaments.pointTypeId, pointTypeId), or(eq(tournaments.active, true), eq(tournaments.isGhost, true))))
    .orderBy(asc(tournaments.startDate), asc(tournaments.id));
  const tournamentIds = tournamentRows.map((t) => t.id);

  const [adjustmentRows, placementRows, matchRows] = await Promise.all([
    db
      .select({
        teamId: pointEntries.teamId,
        amount: pointEntries.amount,
        reason: pointEntries.reason,
        category: pointEntries.category,
        awardedAt: pointEntries.awardedAt,
      })
      .from(pointEntries)
      .where(and(eq(pointEntries.pointTypeId, pointTypeId), isNull(pointEntries.qualificationResultId)))
      .orderBy(asc(pointEntries.awardedAt), asc(pointEntries.id)),
    db
      .select({
        teamId: entrants.teamId,
        tournamentId: entrants.tournamentId,
        points: stageQualifications.points,
        placementTo: stageQualifications.placementTo,
        placement: stageQualifications.placement,
      })
      .from(qualificationResults)
      .innerJoin(stageQualifications, eq(stageQualifications.id, qualificationResults.qualificationId))
      .innerJoin(entrants, eq(entrants.id, qualificationResults.entrantId))
      .where(
        and(
          inArray(entrants.tournamentId, tournamentIds),
          isNotNull(entrants.teamId),
          eq(stageQualifications.destinationType, "placement"),
          isNotNull(stageQualifications.points),
        ),
      ),
    // A match won against nobody (a BYE) earns nothing: both slots must hold an entrant.
    db
      .select({
        teamId: entrants.teamId,
        tournamentId: entrants.tournamentId,
        wins: sql<number>`count(*)`,
        pointsPerWin: stages.matchWinPoints,
        stageName: stages.name,
        stageOrder: stages.sequenceOrder,
      })
      .from(matches)
      .innerJoin(stageContainers, eq(stageContainers.id, matches.containerId))
      .innerJoin(stages, eq(stages.id, stageContainers.stageId))
      .innerJoin(entrants, eq(entrants.id, matches.winnerId))
      .where(
        and(
          inArray(stages.tournamentId, tournamentIds),
          gt(stages.matchWinPoints, 0),
          eq(matches.status, "completed"),
          eq(matches.isForfeit, false),
          isNotNull(matches.winnerId),
          isNotNull(matches.entrantAId),
          isNotNull(matches.entrantBId),
          isNotNull(entrants.teamId),
        ),
      )
      .groupBy(entrants.teamId, entrants.tournamentId, stages.id, stages.name, stages.sequenceOrder, stages.matchWinPoints)
      .orderBy(asc(stages.sequenceOrder)),
  ]);

  type Acc = {
    placementPoints: number;
    matchPoints: number;
    adjustmentPoints: number;
    byCategory: Record<string, number>;
    byTournament: Record<number, number>;
    breakdown: PointBreakdownEntry[];
  };
  const byTeam = new Map<number, Acc>();
  const getAcc = (teamId: number): Acc =>
    byTeam.get(teamId) ?? { placementPoints: 0, matchPoints: 0, adjustmentPoints: 0, byCategory: {}, byTournament: {}, breakdown: [] };
  const add = (teamId: number, tournamentId: number, amount: number, kind: "placementPoints" | "matchPoints", entry: PointBreakdownEntry) => {
    const acc = getAcc(teamId);
    acc[kind] += amount;
    acc.breakdown.push(entry);
    acc.byTournament[tournamentId] = (acc.byTournament[tournamentId] ?? 0) + amount;
    byTeam.set(teamId, acc);
  };
  // A team earns one placement result per tournament: keep the best one when several stages award points.
  const bestPlacement = new Map<string, (typeof placementRows)[number]>();
  for (const r of placementRows) {
    const key = `${r.teamId}:${r.tournamentId}`;
    const current = bestPlacement.get(key);
    if (!current || (r.points ?? 0) > (current.points ?? 0)) bestPlacement.set(key, r);
  }
  for (const r of bestPlacement.values()) {
    const points = r.points ?? 0;
    add(r.teamId!, r.tournamentId, points, "placementPoints", {
      kind: "placement",
      tournamentId: r.tournamentId,
      placement: r.placement!,
      placementTo: r.placementTo ?? r.placement!,
      points,
    });
  }
  for (const r of matchRows) {
    const wins = Number(r.wins);
    const points = wins * r.pointsPerWin;
    add(r.teamId!, r.tournamentId, points, "matchPoints", {
      kind: "matchWins",
      tournamentId: r.tournamentId,
      stageName: r.stageName,
      wins,
      pointsPerWin: r.pointsPerWin,
      points,
    });
  }

  const categories: string[] = [];
  for (const r of adjustmentRows) {
    if (r.amount === 0) continue;
    if (!categories.includes(r.category)) categories.push(r.category);
    const acc = getAcc(r.teamId);
    acc.adjustmentPoints += r.amount;
    acc.byCategory[r.category] = (acc.byCategory[r.category] ?? 0) + r.amount;
    acc.breakdown.push({ kind: "adjustment", category: r.category, reason: r.reason ?? "", awardedAt: r.awardedAt, points: r.amount });
    byTeam.set(r.teamId, acc);
  }

  const teamIds = [...byTeam.keys()];
  if (teamIds.length === 0) return { tournaments: tournamentRows, categories, rows: [] };

  const [teamRows, logos] = await Promise.all([
    // A ghost team has no public page, so it stays out of the ranking.
    db
      .select({ id: teams.id, name: teams.name, shortName: teams.shortName })
      .from(teams)
      .where(and(inArray(teams.id, teamIds), eq(teams.isGhost, false))),
    getCurrentLogoUrlsThemed("team", teamIds, game),
  ]);
  const teamById = new Map(teamRows.map((t) => [t.id, t]));

  const sorted = teamIds
    .filter((teamId) => teamById.has(teamId))
    .map((teamId) => {
      const acc = byTeam.get(teamId)!;
      const team = teamById.get(teamId);
      return {
        teamId,
        name: team!.name,
        shortName: team!.shortName,
        logoUrl: logos.get(teamId)?.dark ?? null,
        logoUrlLight: logos.get(teamId)?.light ?? null,
        total: acc.placementPoints + acc.matchPoints + acc.adjustmentPoints,
        byCategory: acc.byCategory,
        placementPoints: acc.placementPoints,
        matchPoints: acc.matchPoints,
        byTournament: acc.byTournament,
        breakdown: acc.breakdown,
      };
    })
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  // Standard competition ranking: teams with the same total share the rank.
  const rows: PointRankingRow[] = sorted.map((r, i) => ({ ...r, rank: i > 0 && sorted[i - 1]!.total === r.total ? 0 : i + 1 }));
  for (let i = 0; i < rows.length; i++) if (rows[i]!.rank === 0) rows[i]!.rank = rows[i - 1]!.rank;

  return { tournaments: tournamentRows, categories, rows };
}
