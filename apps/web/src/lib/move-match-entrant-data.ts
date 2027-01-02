/**
 * GC-Stats - move-match-entrant-data
 *
 * When an admin replaces a team of a match, everything recorded in its games
 * (LoL) or maps and veto (Valorant) goes to the new team. Without this the
 * players stay under the old team, which then shows two line-ups on the
 * tournament page.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia License v1.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, inArray, isNotNull, notInArray } from "drizzle-orm";
import type { adminDb } from "@gc-stats/db/client";
import { gameTables, leagueTablesOf, valorantTablesOf } from "@gc-stats/db";
import { gameHasSeriesGames, type GameSlug } from "@gc-stats/db/game";

type Tx = Pick<typeof adminDb, "select" | "selectDistinct" | "update" | "delete">;

/** The entrants of a match, slot A then slot B. */
export type MatchSlots = readonly [number | null, number | null];
export type EntrantReplacement = { from: number; to: number };

/**
 * Which entrant takes over from which. A team replaces the one that was in its slot; when the remaining team changed
 * slot too, the one team that left is replaced by the one that came in. Swapping the two teams replaces no one.
 * `recorded` are the entrants the match's data names: a team whose slot was emptied in an earlier save is only found there.
 */
export function entrantReplacements(before: MatchSlots, after: MatchSlots, recorded: readonly number[] = []): EntrantReplacement[] {
  const replacements: EntrantReplacement[] = [];
  const isNew = (id: number | null): id is number => id !== null && !before.includes(id);
  before.forEach((from, slot) => {
    const to = after[slot]!;
    if (from !== null && !after.includes(from) && isNew(to)) replacements.push({ from, to });
  });

  const earlier = before.includes(null) ? recorded : [];
  const left = [...new Set([...before, ...earlier])].filter(
    (id): id is number => id !== null && !after.includes(id) && !replacements.some((r) => r.from === id),
  );
  const added = after.filter(isNew).filter((id) => !replacements.some((r) => r.to === id));
  if (left.length === 1 && added.length === 1) replacements.push({ from: left[0]!, to: added[0]! });
  return replacements;
}

/** Whether a team that stays in the match went to the other slot. */
function teamChangedSlot(before: MatchSlots, after: MatchSlots): boolean {
  return before.some((id, slot) => id !== null && after[slot] !== id && after.includes(id));
}

/** Moves the match's recorded data to its new teams and slots. Returns whether a team was replaced or changed slot, the result then has to be decided again. */
export async function moveMatchEntrantData(game: GameSlug, tx: Tx, matchId: number, before: MatchSlots, after: MatchSlots): Promise<boolean> {
  const replacements = gameHasSeriesGames(game)
    ? await moveLeagueData(game, tx, matchId, before, after)
    : await moveValorantData(game, tx, matchId, before, after);
  if (after.some((id) => id !== null && !before.includes(id))) await deletePovsOfOtherTeams(game, tx, matchId, after);
  return replacements.length > 0 || teamChangedSlot(before, after);
}

/** The player streams found for a match belong to the players of its teams, so those of a replaced team go. The scheduled job finds the new team's. */
async function deletePovsOfOtherTeams(game: GameSlug, tx: Tx, matchId: number, slots: MatchSlots): Promise<void> {
  const { matchPlayerPovs } = gameTables(game);
  const entrantIds = slots.filter((id): id is number => id !== null);
  await tx.delete(matchPlayerPovs).where(and(eq(matchPlayerPovs.matchId, matchId), notInArray(matchPlayerPovs.entrantId, entrantIds)));
}

async function moveLeagueData(game: GameSlug, tx: Tx, matchId: number, before: MatchSlots, after: MatchSlots): Promise<EntrantReplacement[]> {
  const { games, gamePlayerStats, gameTeamStats, gameDraft } = leagueTablesOf(game);
  const gameIds = tx.select({ id: games.id }).from(games).where(eq(games.matchId, matchId));
  const players = await tx.selectDistinct({ id: gamePlayerStats.entrantId }).from(gamePlayerStats).where(inArray(gamePlayerStats.gameId, gameIds));
  // A game entered by hand can have a draft or a winner without any player.
  const draft = await tx.selectDistinct({ id: gameDraft.entrantId }).from(gameDraft).where(inArray(gameDraft.gameId, gameIds));
  const winners = await tx
    .selectDistinct({ id: games.winnerEntrantId })
    .from(games)
    .where(and(eq(games.matchId, matchId), isNotNull(games.winnerEntrantId)));

  const replacements = entrantReplacements(
    before,
    after,
    [...players, ...draft, ...winners].flatMap((r) => r.id ?? []),
  );
  for (const { from, to } of replacements) {
    for (const table of [gamePlayerStats, gameTeamStats, gameDraft]) {
      await tx
        .update(table)
        .set({ entrantId: to })
        .where(and(inArray(table.gameId, gameIds), eq(table.entrantId, from)));
    }
    await tx
      .update(games)
      .set({ winnerEntrantId: to })
      .where(and(eq(games.matchId, matchId), eq(games.winnerEntrantId, from)));
    await tx
      .update(games)
      .set({ draftBlueEntrantId: to })
      .where(and(eq(games.matchId, matchId), eq(games.draftBlueEntrantId, from)));
  }
  return replacements;
}

async function moveValorantData(game: GameSlug, tx: Tx, matchId: number, before: MatchSlots, after: MatchSlots): Promise<EntrantReplacement[]> {
  const { maps, mapPlayerStats, mapTeamRoundSummary, mapRoundsRaw, mapRoundPlayerLoadoutsRaw, matchVetos } = valorantTablesOf(game);
  const mapIds = tx.select({ id: maps.id }).from(maps).where(eq(maps.matchId, matchId));
  const roundIds = tx.select({ id: mapRoundsRaw.id }).from(mapRoundsRaw).where(inArray(mapRoundsRaw.mapId, mapIds));
  const players = await tx.selectDistinct({ id: mapPlayerStats.entrantId }).from(mapPlayerStats).where(inArray(mapPlayerStats.mapId, mapIds));
  // The veto is often saved before any map is played.
  const veto = await tx.selectDistinct({ id: matchVetos.entrantId }).from(matchVetos).where(eq(matchVetos.matchId, matchId));

  const replacements = entrantReplacements(
    before,
    after,
    [...players, ...veto].map((r) => r.id),
  );
  for (const { from, to } of replacements) {
    for (const table of [mapPlayerStats, mapTeamRoundSummary]) {
      await tx
        .update(table)
        .set({ entrantId: to })
        .where(and(inArray(table.mapId, mapIds), eq(table.entrantId, from)));
    }
    await tx
      .update(mapRoundPlayerLoadoutsRaw)
      .set({ entrantId: to })
      .where(and(inArray(mapRoundPlayerLoadoutsRaw.mapRoundId, roundIds), eq(mapRoundPlayerLoadoutsRaw.entrantId, from)));
    for (const key of ["winningEntrantId", "atkEntrantId", "defEntrantId"] as const) {
      await tx
        .update(mapRoundsRaw)
        .set({ [key]: to })
        .where(and(inArray(mapRoundsRaw.mapId, mapIds), eq(mapRoundsRaw[key], from)));
    }
    for (const key of ["entrantId", "sidePickedByEntrantId"] as const) {
      await tx
        .update(matchVetos)
        .set({ [key]: to })
        .where(and(eq(matchVetos.matchId, matchId), eq(matchVetos[key], from)));
    }
  }

  // The scores of a map are stored by slot, not by team.
  if (teamChangedSlot(before, after)) {
    await tx.update(maps).set({ teamAScore: maps.teamBScore, teamBScore: maps.teamAScore }).where(eq(maps.matchId, matchId));
  }
  return replacements;
}
