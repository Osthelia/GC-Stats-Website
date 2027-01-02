/**
 * GC-Stats - admin-team-merge
 *
 * Admin server actions for merging duplicate teams: search for a merge
 * target, then selectively move roster/tournaments/news/logos from source
 * to target. Source team's profile is untouched and never deleted here.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { logoGameClause } from "@/lib/admin-logos";
import { and, eq, inArray, ne, notInArray, sql } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { logos, activityLog, teamPrivateContacts, PERMISSIONS, gameTables } from "@gc-stats/db";
import { requireActorPermission } from "@/lib/rbac";
import { rangeLower, closeRange } from "@/lib/daterange";
import { searchTeamsQuery, type TeamPickerResult } from "@/lib/team-search";
import type { GameSlug } from "@gc-stats/db/game";

export type { TeamPickerResult } from "@/lib/team-search";

/** Typo-tolerant team search backing the team merge target picker — excludes the source team itself from results. */
export async function searchTeamMergeTargets(game: GameSlug, sourceTeamId: number, query: string): Promise<TeamPickerResult[]> {
  await requireActorPermission(PERMISSIONS.teamsMerge, game);
  return searchTeamsQuery(game, query, sourceTeamId, "include", true);
}

export type TeamMergeSelection = {
  roster: number[];
  tournaments: number[];
  news: number[];
  logos: string[];
};

export type MergeTeamsResult = { ok: true } | { ok: false; error: "sameTeam" | "sourceNotFound" | "targetNotFound" };

/**
 * Merges specific items of $source's data into $target — mirrors V1's
 * TeamMergeService::merge(). $target's own profile fields are left
 * untouched, only the checked items move; $source itself is never deleted
 * here (deleteTeam, gated by the same FK-restrict check as always, handles
 * that separately once $source is empty enough).
 *
 * There's no standalone "matches" category: a map/match/veto/stat row never
 * references a team directly in this schema (see DATABASES.MD) — it always
 * hangs off an `entrants` row instead, so re-pointing that one row's
 * `team_id` (the "tournaments" category below) carries every match played
 * under it along for free.
 */
export async function mergeTeams(game: GameSlug, sourceTeamId: number, targetTeamId: number, selection: TeamMergeSelection): Promise<MergeTeamsResult> {
  const { teams, rosterMemberships, entrants, newsRelations, teamExternalLinks } = gameTables(game);
  const access = await requireActorPermission(PERMISSIONS.teamsMerge, game);

  if (sourceTeamId === targetTeamId) return { ok: false, error: "sameTeam" };

  const [source] = await db.select({ id: teams.id, name: teams.name }).from(teams).where(eq(teams.id, sourceTeamId)).limit(1);
  if (!source) return { ok: false, error: "sourceNotFound" };
  const [target] = await db.select({ id: teams.id, name: teams.name }).from(teams).where(eq(teams.id, targetTeamId)).limit(1);
  if (!target) return { ok: false, error: "targetNotFound" };

  const counts = { roster: 0, tournaments: 0, news: 0, logos: 0, contact: 0 };

  await db.transaction(async (tx) => {
    // The private contact points at val_teams, so it only moves between Valorant teams.
    // It moves (never duplicates) when the target has none; otherwise it stays with the source.
    const [sourceContact] =
      game === "valorant"
        ? await tx.select({ email: teamPrivateContacts.email }).from(teamPrivateContacts).where(eq(teamPrivateContacts.teamId, sourceTeamId)).limit(1)
        : [];
    if (sourceContact) {
      const moved = await tx
        .insert(teamPrivateContacts)
        .values({ teamId: targetTeamId, email: sourceContact.email })
        .onConflictDoNothing()
        .returning({ teamId: teamPrivateContacts.teamId });
      if (moved.length > 0) {
        await tx.delete(teamPrivateContacts).where(eq(teamPrivateContacts.teamId, sourceTeamId));
        counts.contact = 1;
      }
    }

    if (selection.roster.length) {
      const entries = await tx
        .select({
          id: rosterMemberships.id,
          personId: rosterMemberships.personId,
          role: rosterMemberships.role,
          period: rosterMemberships.period,
          hasLeft: rosterMemberships.hasLeft,
        })
        .from(rosterMemberships)
        .where(and(eq(rosterMemberships.teamId, sourceTeamId), inArray(rosterMemberships.id, selection.roster)));

      for (const entry of entries) {
        if (!entry.hasLeft) {
          const openElsewhere = await tx
            .select({ id: rosterMemberships.id, period: rosterMemberships.period })
            .from(rosterMemberships)
            .where(
              and(
                eq(rosterMemberships.personId, entry.personId),
                eq(rosterMemberships.role, entry.role),
                ne(rosterMemberships.teamId, sourceTeamId),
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

        await tx.update(rosterMemberships).set({ teamId: targetTeamId }).where(eq(rosterMemberships.id, entry.id));
        counts.roster++;
      }
    }

    await tx.update(teamExternalLinks).set({ teamId: targetTeamId }).where(eq(teamExternalLinks.teamId, sourceTeamId));

    if (selection.tournaments.length) {
      const items = await tx
        .select({ id: entrants.id, tournamentId: entrants.tournamentId })
        .from(entrants)
        .where(and(eq(entrants.kind, "team"), eq(entrants.teamId, sourceTeamId), inArray(entrants.id, selection.tournaments)));

      for (const item of items) {
        const [conflict] = await tx
          .select({ id: entrants.id })
          .from(entrants)
          .where(and(eq(entrants.kind, "team"), eq(entrants.teamId, targetTeamId), eq(entrants.tournamentId, item.tournamentId)))
          .limit(1);
        // $target already registered for this tournament — leave $source's entrant as-is rather than
        // create a second team-entrant for the same tournament (mirrors V1's tournament_teams dedupe).
        if (conflict) continue;

        await tx.update(entrants).set({ teamId: targetTeamId }).where(eq(entrants.id, item.id));
        counts.tournaments++;
      }
    }

    if (selection.news.length) {
      const targetNewsIds = await tx
        .select({ newsId: newsRelations.newsId })
        .from(newsRelations)
        .where(and(eq(newsRelations.relatableType, "team"), eq(newsRelations.relatableId, targetTeamId), inArray(newsRelations.newsId, selection.news)));
      const targetNewsIdList = targetNewsIds.map((r) => r.newsId);

      if (targetNewsIdList.length) {
        await tx
          .delete(newsRelations)
          .where(and(eq(newsRelations.relatableType, "team"), eq(newsRelations.relatableId, sourceTeamId), inArray(newsRelations.newsId, targetNewsIdList)));
      }

      const movable = targetNewsIdList.length ? notInArray(newsRelations.newsId, targetNewsIdList) : undefined;
      const result = await tx
        .update(newsRelations)
        .set({ relatableId: targetTeamId })
        .where(
          movable
            ? and(eq(newsRelations.relatableType, "team"), eq(newsRelations.relatableId, sourceTeamId), inArray(newsRelations.newsId, selection.news), movable)
            : and(eq(newsRelations.relatableType, "team"), eq(newsRelations.relatableId, sourceTeamId), inArray(newsRelations.newsId, selection.news)),
        )
        .returning({ id: newsRelations.id });
      counts.news = result.length;
    }

    if (selection.logos.length) {
      const result = await tx
        .update(logos)
        .set({ entityId: targetTeamId })
        .where(and(eq(logos.entityType, "team"), logoGameClause("team", game), eq(logos.entityId, sourceTeamId), inArray(logos.id, selection.logos)))
        .returning({ id: logos.id });
      counts.logos = result.length;
    }

    await tx.insert(activityLog).values({
      logName: "team",
      description: `Merged team #${sourceTeamId} (${source.name}) into #${targetTeamId} (${target.name})`,
      subjectType: "team",
      subjectId: String(targetTeamId),
      event: "team.merged",
      properties: {
        game,
        actorUserId: access.userId,
        sourceId: sourceTeamId,
        targetId: targetTeamId,
        sourceName: source.name,
        targetName: target.name,
        counts,
      },
    });
  });

  return { ok: true };
}
