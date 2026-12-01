/**
 * GC-Stats - admin-player-merge
 *
 * Admin server actions for merging duplicate player records: search for a
 * merge target, then selectively move history/stats/logos/account link
 * from the source person into it.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { logoGameClause } from "@/lib/admin-logos";
import {
  ensureGameProfile,
  setPersonUser,
  removePersonFromGame,
  listRemainingPersonData,
  movePersonHiddenData,
  type PersonRemainingData,
  riotAccountsTableOf,
} from "@/lib/person-service";
import { managesAGameOfPerson } from "@/lib/person-identity-access";
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { updateTag } from "next/cache";
import { adminDb as db } from "@gc-stats/db/client";
import { logos, activityLog, sharedPeople, PERMISSIONS, gameTables, leagueTablesOf, valorantTablesOf } from "@gc-stats/db";
import { requireActorPermission } from "@/lib/rbac";
import { MATCH_STATS_TAG } from "@/lib/cache-tags";
import { rangeLower, closeRange } from "@/lib/daterange";
import { searchPeopleQuery, type PersonPickerResult } from "@/lib/person-search";
import type { GameSlug } from "@gc-stats/db/game";

export type { PersonPickerResult } from "@/lib/person-search";

/** Typo-tolerant player search backing the player merge target picker — excludes the source player itself from results. */
export async function searchPlayerMergeTargets(game: GameSlug, sourcePersonId: number, query: string): Promise<PersonPickerResult[]> {
  await requireActorPermission(PERMISSIONS.playersMerge, game);
  // Every person, also the ones without a profile in this game: the same human may exist twice under two games.
  return searchPeopleQuery(game, query, sourcePersonId, undefined, "include", "all");
}

export type PlayerMergeSelection = {
  teamHistory: number[];
  organizations: number[];
  productionCredits: number[];
  news: number[];
  logos: string[];
  matchStats: number[];
  /** `lol_game_player_stats` ids (League only): the games to move, with their frames and events. */
  gameStats: number[];
  linkedAccount: boolean;
  /** Moves the Riot accounts (League only). */
  riotAccounts: boolean;
  /** Removes the source from this game once everything is moved (its identity too when no other game has it). Refused while data is left on it. */
  removeSource: boolean;
};

class SourceStillUsedError extends Error {}

class SourceHasDataError extends Error {
  constructor(readonly remaining: PersonRemainingData[]) {
    super("sourceHasData");
  }
}

export type MergePlayersResult =
  | { ok: true }
  | { ok: false; error: "samePlayer" | "sourceNotFound" | "targetNotFound" | "targetAlreadyLinked" | "sourceStillUsed" | "otherGame" }
  | { ok: false; error: "sourceHasData"; remaining: PersonRemainingData[] };

type MergeTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * The locked roster credit (entrant_members) only follows the merge once every game or map stat the
 * source has under that entrant is moved — a partial selection would otherwise credit the target
 * with the whole entrant while most of the individual stats stay on the source.
 */
async function moveLockedRosterCredits(
  tx: MergeTx,
  game: GameSlug,
  sourcePersonId: number,
  targetPersonId: number,
  entrantIds: number[],
  moved: Map<number, number>,
  totals: Map<number, number>,
): Promise<void> {
  const { entrantMembers } = gameTables(game);
  for (const entrantId of entrantIds) {
    if (moved.get(entrantId) !== totals.get(entrantId)) continue;

    const memberRows = await tx
      .select({ id: entrantMembers.id, role: entrantMembers.role })
      .from(entrantMembers)
      .where(and(eq(entrantMembers.entrantId, entrantId), eq(entrantMembers.personId, sourcePersonId)));

    for (const member of memberRows) {
      const [memberConflict] = await tx
        .select({ id: entrantMembers.id })
        .from(entrantMembers)
        .where(and(eq(entrantMembers.entrantId, entrantId), eq(entrantMembers.personId, targetPersonId), eq(entrantMembers.role, member.role)))
        .limit(1);
      // $target is already a locked-roster member of this entrant with the same role — skip
      // (the unique (entrant, person, role) constraint would reject a duplicate anyway).
      if (memberConflict) continue;

      await tx.update(entrantMembers).set({ personId: targetPersonId }).where(eq(entrantMembers.id, member.id));
    }
  }
}

/**
 * Merges specific items of $source's data into $target — player-side mirror
 * of admin-team-merge.ts::mergeTeams (see its docblock for the general
 * shape). $target's own profile fields are left untouched, $source stays unless
 * `removeSource` is set.
 */
export async function mergePlayers(
  game: GameSlug,
  sourcePersonId: number,
  targetPersonId: number,
  selection: PlayerMergeSelection,
): Promise<MergePlayersResult> {
  const { people, rosterMemberships, organizationMemberships, productionCredits, newsRelations } = gameTables(game);
  const { mapPlayerStats, mapRoundsRaw, mapRoundKillsRaw, mapRoundDamagesRaw, mapRoundPlayerLoadoutsRaw, mapRoundPlayerPositionsRaw } = valorantTablesOf(game);
  const { gamePlayerStats, gameFramesRaw, gameEventsRaw } = leagueTablesOf(game);
  const access = await requireActorPermission(PERMISSIONS.playersMerge, game);

  if (sourcePersonId === targetPersonId) return { ok: false, error: "samePlayer" };

  const [source] = await db.select({ id: people.id, handle: people.handle, userId: people.userId }).from(people).where(eq(people.id, sourcePersonId)).limit(1);
  if (!source) return { ok: false, error: "sourceNotFound" };
  const [target] = await db
    .select({ id: sharedPeople.id, handle: sharedPeople.handle, userId: sharedPeople.userId })
    .from(sharedPeople)
    .where(eq(sharedPeople.id, targetPersonId))
    .limit(1);
  if (!target) return { ok: false, error: "targetNotFound" };

  // Checked up front (not silently skipped mid-transaction like the other categories' dedupe) — the
  // admin explicitly asked to move this one item, so a conflict here is worth a clear rejection.
  if (selection.linkedAccount && source.userId && target.userId) return { ok: false, error: "targetAlreadyLinked" };
  // The source is in this game, the target may only exist in others.
  if (selection.linkedAccount && !(await managesAGameOfPerson(access.userId, targetPersonId, PERMISSIONS.playersMerge)))
    return { ok: false, error: "otherGame" };

  const counts = {
    teamHistory: 0,
    organizations: 0,
    productionCredits: 0,
    news: 0,
    logos: 0,
    matchStats: 0,
    gameStats: 0,
    riotAccounts: 0,
    linkedAccount: false,
    sourceRemoved: false,
  };

  try {
    await db.transaction(async (tx) => {
      // What moves over (rosters, credits, entries) must belong to a person who exists in this game.
      await ensureGameProfile(tx, game, targetPersonId);
      if (selection.teamHistory.length) {
        const entries = await tx
          .select({ id: rosterMemberships.id, role: rosterMemberships.role, period: rosterMemberships.period, hasLeft: rosterMemberships.hasLeft })
          .from(rosterMemberships)
          .where(and(eq(rosterMemberships.personId, sourcePersonId), inArray(rosterMemberships.id, selection.teamHistory)));

        for (const entry of entries) {
          if (!entry.hasLeft) {
            const openElsewhere = await tx
              .select({ id: rosterMemberships.id, period: rosterMemberships.period })
              .from(rosterMemberships)
              .where(
                and(
                  eq(rosterMemberships.personId, targetPersonId),
                  eq(rosterMemberships.role, entry.role),
                  sql`${rosterMemberships.period} @> CURRENT_DATE`,
                  eq(rosterMemberships.hasLeft, false),
                ),
              );
            const from = rangeLower(entry.period) ?? "";
            for (const row of openElsewhere) {
              await tx
                .update(rosterMemberships)
                .set({ period: closeRange(row.period, from), hasLeft: true })
                .where(eq(rosterMemberships.id, row.id));
            }
          }

          await tx.update(rosterMemberships).set({ personId: targetPersonId }).where(eq(rosterMemberships.id, entry.id));
          counts.teamHistory++;
        }
      }

      if (selection.organizations.length) {
        const entries = await tx
          .select({
            id: organizationMemberships.id,
            organizationId: organizationMemberships.organizationId,
            role: organizationMemberships.role,
            period: organizationMemberships.period,
          })
          .from(organizationMemberships)
          .where(and(eq(organizationMemberships.personId, sourcePersonId), inArray(organizationMemberships.id, selection.organizations)));

        for (const entry of entries) {
          const [conflict] = await tx
            .select({ id: organizationMemberships.id })
            .from(organizationMemberships)
            .where(
              and(
                eq(organizationMemberships.personId, targetPersonId),
                eq(organizationMemberships.organizationId, entry.organizationId),
                eq(organizationMemberships.role, entry.role),
                sql`${organizationMemberships.period} && ${entry.period}::daterange`,
              ),
            )
            .limit(1);
          // Overlapping (org, role, period) already held by $target — skip rather than violate the
          // EXCLUDE constraint, leaving this credit on $source for manual resolution.
          if (conflict) continue;

          await tx.update(organizationMemberships).set({ personId: targetPersonId }).where(eq(organizationMemberships.id, entry.id));
          counts.organizations++;
        }
      }

      if (selection.productionCredits.length) {
        const result = await tx
          .update(productionCredits)
          .set({ personId: targetPersonId })
          .where(and(eq(productionCredits.personId, sourcePersonId), inArray(productionCredits.id, selection.productionCredits)))
          .returning({ id: productionCredits.id });
        counts.productionCredits = result.length;
      }

      if (selection.news.length) {
        const targetNewsIds = await tx
          .select({ newsId: newsRelations.newsId })
          .from(newsRelations)
          .where(and(eq(newsRelations.relatableType, "person"), eq(newsRelations.relatableId, targetPersonId), inArray(newsRelations.newsId, selection.news)));
        const targetNewsIdList = targetNewsIds.map((r) => r.newsId);

        if (targetNewsIdList.length) {
          await tx
            .delete(newsRelations)
            .where(
              and(eq(newsRelations.relatableType, "person"), eq(newsRelations.relatableId, sourcePersonId), inArray(newsRelations.newsId, targetNewsIdList)),
            );
        }

        const movable = targetNewsIdList.length ? notInArray(newsRelations.newsId, targetNewsIdList) : undefined;
        const result = await tx
          .update(newsRelations)
          .set({ relatableId: targetPersonId })
          .where(
            movable
              ? and(
                  eq(newsRelations.relatableType, "person"),
                  eq(newsRelations.relatableId, sourcePersonId),
                  inArray(newsRelations.newsId, selection.news),
                  movable,
                )
              : and(eq(newsRelations.relatableType, "person"), eq(newsRelations.relatableId, sourcePersonId), inArray(newsRelations.newsId, selection.news)),
          )
          .returning({ id: newsRelations.id });
        counts.news = result.length;
      }

      if (selection.logos.length) {
        const result = await tx
          .update(logos)
          .set({ entityId: targetPersonId })
          .where(and(eq(logos.entityType, "person"), logoGameClause("person", game), eq(logos.entityId, sourcePersonId), inArray(logos.id, selection.logos)))
          .returning({ id: logos.id });
        counts.logos = result.length;
      }

      if (selection.matchStats.length) {
        const rows = await tx
          .select({ id: mapPlayerStats.id, mapId: mapPlayerStats.mapId, entrantId: mapPlayerStats.entrantId })
          .from(mapPlayerStats)
          .where(and(eq(mapPlayerStats.personId, sourcePersonId), inArray(mapPlayerStats.id, selection.matchStats)));

        const entrantIds = [...new Set(rows.map((r) => r.entrantId))];
        // The locked roster credit (entrant_members) only follows the merge once every map stat this
        // person has under that entrant is moved — a partial selection would otherwise credit $target
        // with the whole entrant while most of the individual map stats stay on $source.
        const entrantTotals = new Map<number, number>();
        if (entrantIds.length) {
          const totals = await tx
            .select({ entrantId: mapPlayerStats.entrantId, count: sql<number>`count(*)::int` })
            .from(mapPlayerStats)
            .where(and(eq(mapPlayerStats.personId, sourcePersonId), inArray(mapPlayerStats.entrantId, entrantIds)))
            .groupBy(mapPlayerStats.entrantId);
          for (const t of totals) entrantTotals.set(t.entrantId, t.count);
        }
        const entrantMovedCounts = new Map<number, number>();

        for (const row of rows) {
          const [conflict] = await tx
            .select({ id: mapPlayerStats.id })
            .from(mapPlayerStats)
            .where(and(eq(mapPlayerStats.personId, targetPersonId), eq(mapPlayerStats.mapId, row.mapId)))
            .limit(1);
          // $target already has stats recorded for this exact map — skip (leaves it on $source), same
          // per-map dedupe spirit as V1's PlayerMergeService::mergeStats (there, per map+agent).
          if (conflict) continue;

          await tx.update(mapPlayerStats).set({ personId: targetPersonId }).where(eq(mapPlayerStats.id, row.id));
          counts.matchStats++;

          const roundRows = await tx.select({ id: mapRoundsRaw.id }).from(mapRoundsRaw).where(eq(mapRoundsRaw.mapId, row.mapId));
          const roundIds = roundRows.map((r) => r.id);

          if (roundIds.length) {
            await tx
              .update(mapRoundPlayerLoadoutsRaw)
              .set({ personId: targetPersonId })
              .where(and(eq(mapRoundPlayerLoadoutsRaw.personId, sourcePersonId), inArray(mapRoundPlayerLoadoutsRaw.mapRoundId, roundIds)));

            await tx
              .update(mapRoundKillsRaw)
              .set({ killerPersonId: targetPersonId })
              .where(and(eq(mapRoundKillsRaw.killerPersonId, sourcePersonId), inArray(mapRoundKillsRaw.mapRoundId, roundIds)));
            await tx
              .update(mapRoundKillsRaw)
              .set({ victimPersonId: targetPersonId })
              .where(and(eq(mapRoundKillsRaw.victimPersonId, sourcePersonId), inArray(mapRoundKillsRaw.mapRoundId, roundIds)));

            const assistRows = await tx
              .select({ id: mapRoundKillsRaw.id, assistantPersonIds: mapRoundKillsRaw.assistantPersonIds })
              .from(mapRoundKillsRaw)
              .where(and(inArray(mapRoundKillsRaw.mapRoundId, roundIds), sql`${sourcePersonId} = ANY(${mapRoundKillsRaw.assistantPersonIds})`));
            for (const assistRow of assistRows) {
              const updated = [...new Set((assistRow.assistantPersonIds ?? []).map((id) => (id === sourcePersonId ? targetPersonId : id)))];
              await tx.update(mapRoundKillsRaw).set({ assistantPersonIds: updated }).where(eq(mapRoundKillsRaw.id, assistRow.id));
            }

            await tx
              .update(mapRoundDamagesRaw)
              .set({ attackerPersonId: targetPersonId })
              .where(and(eq(mapRoundDamagesRaw.attackerPersonId, sourcePersonId), inArray(mapRoundDamagesRaw.mapRoundId, roundIds)));
            await tx
              .update(mapRoundDamagesRaw)
              .set({ receiverPersonId: targetPersonId })
              .where(and(eq(mapRoundDamagesRaw.receiverPersonId, sourcePersonId), inArray(mapRoundDamagesRaw.mapRoundId, roundIds)));
          }

          await tx
            .update(mapRoundPlayerPositionsRaw)
            .set({ personId: targetPersonId })
            .where(and(eq(mapRoundPlayerPositionsRaw.personId, sourcePersonId), eq(mapRoundPlayerPositionsRaw.mapId, row.mapId)));

          entrantMovedCounts.set(row.entrantId, (entrantMovedCounts.get(row.entrantId) ?? 0) + 1);
        }

        await moveLockedRosterCredits(tx, game, sourcePersonId, targetPersonId, entrantIds, entrantMovedCounts, entrantTotals);
      }

      if (selection.gameStats.length) {
        const rows = await tx
          .select({ id: gamePlayerStats.id, gameId: gamePlayerStats.gameId, entrantId: gamePlayerStats.entrantId })
          .from(gamePlayerStats)
          .where(and(eq(gamePlayerStats.personId, sourcePersonId), inArray(gamePlayerStats.id, selection.gameStats)));

        const entrantIds = [...new Set(rows.map((r) => r.entrantId))];
        const entrantTotals = new Map<number, number>();
        if (entrantIds.length) {
          const totals = await tx
            .select({ entrantId: gamePlayerStats.entrantId, count: sql<number>`count(*)::int` })
            .from(gamePlayerStats)
            .where(and(eq(gamePlayerStats.personId, sourcePersonId), inArray(gamePlayerStats.entrantId, entrantIds)))
            .groupBy(gamePlayerStats.entrantId);
          for (const t of totals) entrantTotals.set(t.entrantId, t.count);
        }
        const entrantMovedCounts = new Map<number, number>();

        for (const row of rows) {
          // $target already has stats or frames recorded for this exact game — skip (leaves it on $source).
          const [statConflict] = await tx
            .select({ id: gamePlayerStats.id })
            .from(gamePlayerStats)
            .where(and(eq(gamePlayerStats.personId, targetPersonId), eq(gamePlayerStats.gameId, row.gameId)))
            .limit(1);
          if (statConflict) continue;
          const [frameConflict] = await tx
            .select({ frame: gameFramesRaw.frame })
            .from(gameFramesRaw)
            .where(and(eq(gameFramesRaw.personId, targetPersonId), eq(gameFramesRaw.gameId, row.gameId)))
            .limit(1);
          if (frameConflict) continue;

          await tx.update(gamePlayerStats).set({ personId: targetPersonId }).where(eq(gamePlayerStats.id, row.id));
          counts.gameStats++;

          await tx
            .update(gameFramesRaw)
            .set({ personId: targetPersonId })
            .where(and(eq(gameFramesRaw.personId, sourcePersonId), eq(gameFramesRaw.gameId, row.gameId)));
          await tx
            .update(gameEventsRaw)
            .set({ personId: targetPersonId })
            .where(and(eq(gameEventsRaw.personId, sourcePersonId), eq(gameEventsRaw.gameId, row.gameId)));
          await tx
            .update(gameEventsRaw)
            .set({ targetPersonId })
            .where(and(eq(gameEventsRaw.targetPersonId, sourcePersonId), eq(gameEventsRaw.gameId, row.gameId)));
          await tx
            .update(gameEventsRaw)
            .set({ assistantPersonIds: sql`array_replace(${gameEventsRaw.assistantPersonIds}, ${sourcePersonId}::bigint, ${targetPersonId}::bigint)` })
            .where(and(eq(gameEventsRaw.gameId, row.gameId), sql`${sourcePersonId} = ANY(${gameEventsRaw.assistantPersonIds})`));

          entrantMovedCounts.set(row.entrantId, (entrantMovedCounts.get(row.entrantId) ?? 0) + 1);
        }

        await moveLockedRosterCredits(tx, game, sourcePersonId, targetPersonId, entrantIds, entrantMovedCounts, entrantTotals);
      }

      if (selection.linkedAccount && source.userId && !target.userId) {
        // people.userId is unique, so the account has to be freed from $source before it can be set
        // on $target — doing it in the other order would collide with itself mid-transaction.
        const linkedUserId = source.userId;
        await setPersonUser(tx, sourcePersonId, null);
        await setPersonUser(tx, targetPersonId, linkedUserId);
        counts.linkedAccount = true;
      }

      const accountTable = riotAccountsTableOf(game);
      if (accountTable && selection.riotAccounts) {
        // The PUUID is the key, so the accounts cannot collide: they change hands as they are.
        const moved = await tx
          .update(accountTable)
          .set({ personId: targetPersonId })
          .where(eq(accountTable.personId, sourcePersonId))
          .returning({ puuid: accountTable.puuid });
        counts.riotAccounts = moved.length;
      }

      if (selection.removeSource) {
        // Refused when entrants or stats of this game still point at the source, nothing is merged then.
        // Everything is rolled back when something would be lost.
        const remaining = await listRemainingPersonData(tx, game, sourcePersonId);
        if (remaining.length) throw new SourceHasDataError(remaining);
        await movePersonHiddenData(tx, game, sourcePersonId, targetPersonId);
        if ((await removePersonFromGame(tx, game, sourcePersonId)) === "inUse") throw new SourceStillUsedError();
        counts.sourceRemoved = true;
      }

      await tx.insert(activityLog).values({
        logName: "player",
        description: `Merged player #${sourcePersonId} (${source.handle}) into #${targetPersonId} (${target.handle})`,
        subjectType: "person",
        subjectId: String(targetPersonId),
        event: "player.merged",
        properties: {
          game,
          actorUserId: access.userId,
          sourceId: sourcePersonId,
          targetId: targetPersonId,
          sourceHandle: source.handle,
          targetHandle: target.handle,
          counts,
        },
      });
    });
  } catch (error) {
    if (error instanceof SourceStillUsedError) return { ok: false, error: "sourceStillUsed" };
    if (error instanceof SourceHasDataError) return { ok: false, error: "sourceHasData", remaining: error.remaining };
    throw error;
  }
  if (counts.matchStats > 0 || counts.gameStats > 0) updateTag(MATCH_STATS_TAG);

  return { ok: true };
}
