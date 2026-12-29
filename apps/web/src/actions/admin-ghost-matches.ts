/**
 * GC-Stats - admin-ghost-matches
 *
 * Admin server actions for a GC team's match played in an uncovered mix
 * tournament: creates the ghost tournament and the ghost opponent in one go, promotes a ghost profile
 * once it's covered and marks a public team as a ghost.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { PERMISSIONS, gameTables, valorantTablesOf, valPersonEsportsAccounts } from "@gc-stats/db";
import { requireActorPermission } from "@/lib/rbac";
import { logActivity } from "@/lib/activity-log";
import { searchPeopleQuery, type PersonPickerResult } from "@/lib/person-search";
import { GHOST_MATCH_BEST_OF_VALUES } from "@/lib/ghost-match";
import { parseIsoInstant } from "@/lib/datetime-local";
import type { GameSlug } from "@gc-stats/db/game";

async function requireTournamentsActor(game: GameSlug): Promise<void> {
  await requireActorPermission(PERMISSIONS.tournamentsManage, game);
}

export type GhostMatchInput = {
  tournamentName: string;
  stageName: string;
  scheduledAt: string;
  bestOf: string;
  gcTeamId: number | null;
  opponentTeamId: number | null;
  opponentTeamName: string;
};

export type GhostMatchField = "tournamentName" | "stageName" | "scheduledAt" | "bestOf" | "gcTeamId" | "opponent";
export type GhostMatchFieldErrors = Partial<Record<GhostMatchField, string>>;
export type GhostMatchResult = { ok: true; tournamentId: number; matchId: number } | { ok: false; fieldErrors: GhostMatchFieldErrors };

/** Uncovered teams, to pick the opponent of a new match. */
export async function listGhostTeams(game: GameSlug): Promise<{ id: number; name: string }[]> {
  const { teams } = gameTables(game);
  await requireTournamentsActor(game);
  return db.select({ id: teams.id, name: teams.name }).from(teams).where(eq(teams.isGhost, true)).orderBy(asc(teams.name)).limit(500);
}

/** Riot puuid mapping on a map fetch: ghost people are only offered on a ghost tournament's match. */
export async function searchPeopleForMapFetch(game: GameSlug, mapId: number, query: string): Promise<PersonPickerResult[]> {
  const { tournaments, stages, stageContainers, matches, people } = gameTables(game);
  const { maps } = valorantTablesOf(game);
  await requireTournamentsActor(game);
  const [row] = await db
    .select({ isGhost: tournaments.isGhost })
    .from(maps)
    .innerJoin(matches, eq(matches.id, maps.matchId))
    .innerJoin(stageContainers, eq(stageContainers.id, matches.containerId))
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .innerJoin(tournaments, eq(tournaments.id, stages.tournamentId))
    .where(eq(maps.id, mapId))
    .limit(1);
  const results = await searchPeopleQuery(game, query, undefined, undefined, row?.isGhost ? "include" : "exclude");
  if (results.length === 0) return results;

  // Flags the people already holding a puuid, so the admin sees it before linking another one.
  const ids = results.map((r) => r.id);
  const [liveRows, esportsRows] = await Promise.all([
    db.select({ id: people.id, puuid: people.valId }).from(people).where(inArray(people.id, ids)),
    db.select({ id: valPersonEsportsAccounts.personId }).from(valPersonEsportsAccounts).where(inArray(valPersonEsportsAccounts.personId, ids)),
  ]);
  const live = new Set(liveRows.filter((r) => r.puuid).map((r) => r.id));
  const esports = new Set(esportsRows.map((r) => r.id));
  return results.map((r) => ({
    ...r,
    puuidClients: [...(live.has(r.id) ? (["public"] as const) : []), ...(esports.has(r.id) ? (["esports"] as const) : [])],
  }));
}

/** Names of the uncovered tournaments, to pick one for a new match. */
export async function listGhostTournaments(game: GameSlug): Promise<string[]> {
  const { tournaments } = gameTables(game);
  await requireTournamentsActor(game);
  const rows = await db.select({ name: tournaments.name }).from(tournaments).where(eq(tournaments.isGhost, true)).orderBy(asc(tournaments.name)).limit(500);
  return rows.map((r) => r.name);
}

export async function createGhostMatch(game: GameSlug, input: GhostMatchInput): Promise<GhostMatchResult> {
  const { tournaments, stages, stageContainers, entrants, matches, teams } = gameTables(game);
  await requireTournamentsActor(game);

  const fieldErrors: GhostMatchFieldErrors = {};

  const tournamentName = input.tournamentName.trim();
  if (!tournamentName) fieldErrors.tournamentName = "required";
  else if (tournamentName.length > 255) fieldErrors.tournamentName = "tooLong";

  const stageName = input.stageName.trim();
  if (!stageName) fieldErrors.stageName = "required";
  else if (stageName.length > 255) fieldErrors.stageName = "tooLong";

  const scheduledAt = input.scheduledAt ? parseIsoInstant(input.scheduledAt) : null;
  if (!input.scheduledAt) fieldErrors.scheduledAt = "required";
  else if (!scheduledAt) fieldErrors.scheduledAt = "invalid";

  const bestOf = Number(input.bestOf);
  if (!(GHOST_MATCH_BEST_OF_VALUES as readonly string[]).includes(input.bestOf)) fieldErrors.bestOf = "invalid";

  let gcTeam: { id: number; name: string } | undefined;
  if (input.gcTeamId === null) fieldErrors.gcTeamId = "required";
  else {
    const [row] = await db.select({ id: teams.id, name: teams.name, isGhost: teams.isGhost }).from(teams).where(eq(teams.id, input.gcTeamId)).limit(1);
    if (!row) fieldErrors.gcTeamId = "notFound";
    else if (row.isGhost) fieldErrors.gcTeamId = "ghostTeam";
    else gcTeam = row;
  }

  const opponentTeamName = input.opponentTeamName.trim();
  let opponentTeam: { id: number; name: string } | undefined;
  if (input.opponentTeamId !== null) {
    const [row] = await db.select({ id: teams.id, name: teams.name, isGhost: teams.isGhost }).from(teams).where(eq(teams.id, input.opponentTeamId)).limit(1);
    if (!row) fieldErrors.opponent = "notFound";
    else if (!row.isGhost) fieldErrors.opponent = "notGhost";
    else opponentTeam = row;
  } else if (!opponentTeamName) fieldErrors.opponent = "required";
  else if (opponentTeamName.length > 255) fieldErrors.opponent = "tooLong";

  if (Object.keys(fieldErrors).length > 0 || !gcTeam || !scheduledAt) return { ok: false, fieldErrors };

  const day = scheduledAt.toISOString().slice(0, 10);
  const status = scheduledAt.getTime() < Date.now() ? "finished" : "upcoming";

  const created = await db.transaction(async (tx) => {
    // Several GC matches can come from the same mix event: reuse it by name.
    let [tournament] = await tx
      .select({ id: tournaments.id, startDate: tournaments.startDate, endDate: tournaments.endDate })
      .from(tournaments)
      .where(and(eq(tournaments.isGhost, true), sql`lower(${tournaments.name}) = lower(${tournamentName})`))
      .limit(1);
    if (tournament) {
      await tx
        .update(tournaments)
        .set({
          startDate: tournament.startDate && tournament.startDate < day ? tournament.startDate : day,
          endDate: tournament.endDate && tournament.endDate > day ? tournament.endDate : day,
        })
        .where(eq(tournaments.id, tournament.id));
    } else {
      [tournament] = await tx
        .insert(tournaments)
        .values({ name: tournamentName, startDate: day, endDate: day, status, active: true, isGhost: true })
        .returning({ id: tournaments.id, startDate: tournaments.startDate, endDate: tournaments.endDate });
    }
    const tournamentId = tournament!.id;

    let [stage] = await tx
      .select({ id: stages.id })
      .from(stages)
      .where(and(eq(stages.tournamentId, tournamentId), sql`lower(${stages.name}) = lower(${stageName})`))
      .limit(1);
    if (!stage) {
      const [order] = await tx
        .select({ next: sql<number>`coalesce(max(${stages.sequenceOrder}), 0) + 1` })
        .from(stages)
        .where(eq(stages.tournamentId, tournamentId));
      [stage] = await tx
        .insert(stages)
        .values({ tournamentId, name: stageName, sequenceOrder: Number(order?.next ?? 1) })
        .returning({ id: stages.id });
    }

    let [container] = await tx.select({ id: stageContainers.id }).from(stageContainers).where(eq(stageContainers.stageId, stage!.id)).limit(1);
    if (!container) {
      [container] = await tx
        .insert(stageContainers)
        .values({ stageId: stage!.id, name: stageName, containerType: "bracket" })
        .returning({ id: stageContainers.id });
    }

    if (!opponentTeam) {
      const [row] = await tx
        .insert(teams)
        .values({ name: opponentTeamName, isGhost: true, isActive: true, socials: {}, tags: [] })
        .returning({ id: teams.id, name: teams.name });
      opponentTeam = row!;
    }

    const entrantFor = async (team: { id: number; name: string }) => {
      const [existing] = await tx
        .select({ id: entrants.id })
        .from(entrants)
        .where(and(eq(entrants.tournamentId, tournamentId), eq(entrants.teamId, team.id)))
        .limit(1);
      if (existing) return existing.id;
      const [row] = await tx.insert(entrants).values({ tournamentId, kind: "team", teamId: team.id, displayName: team.name }).returning({ id: entrants.id });
      return row!.id;
    };
    const gcEntrantId = await entrantFor(gcTeam!);
    const opponentEntrantId = await entrantFor(opponentTeam);

    const [match] = await tx
      .insert(matches)
      .values({ containerId: container!.id, round: 1, bestOf, status: "pending", entrantAId: gcEntrantId, entrantBId: opponentEntrantId, scheduledAt })
      .returning({ id: matches.id });

    return { tournamentId, matchId: match!.id };
  });

  return { ok: true, ...created };
}

export type PromoteGhostResult = { ok: true } | { ok: false; error: "notFound" };

/** A ghost profile that ends up covered becomes a regular public one, stats included. */
export async function promoteGhostTeam(game: GameSlug, teamId: number): Promise<PromoteGhostResult> {
  const { teams } = gameTables(game);
  const { userId: actorUserId } = await requireActorPermission(PERMISSIONS.teamsEdit, game);
  const updated = await db
    .update(teams)
    .set({ isGhost: false })
    .where(and(eq(teams.id, teamId), eq(teams.isGhost, true)))
    .returning({ id: teams.id });
  if (!updated.length) return { ok: false, error: "notFound" };
  await logActivity({
    game,
    subject: "team",
    subjectId: teamId,
    event: "updated",
    description: `Promoted ghost team #${teamId} to a public team`,
    actorUserId,
    changes: { isGhost: { old: true, new: false } },
  });
  return { ok: true };
}

/** Marks a public team as not GC: it becomes a ghost, shown by name only where an admin placed it. */
export async function markTeamAsGhost(game: GameSlug, teamId: number): Promise<PromoteGhostResult> {
  const { teams } = gameTables(game);
  const { userId: actorUserId } = await requireActorPermission(PERMISSIONS.teamsEdit, game);
  const updated = await db
    .update(teams)
    .set({ isGhost: true })
    .where(and(eq(teams.id, teamId), eq(teams.isGhost, false)))
    .returning({ id: teams.id });
  if (!updated.length) return { ok: false, error: "notFound" };
  await logActivity({
    game,
    subject: "team",
    subjectId: teamId,
    event: "updated",
    description: `Marked team #${teamId} as a ghost team (not GC)`,
    actorUserId,
    changes: { isGhost: { old: false, new: true } },
  });
  return { ok: true };
}

export async function promoteGhostPlayer(game: GameSlug, personId: number): Promise<PromoteGhostResult> {
  const { personProfiles } = gameTables(game);
  const { userId: actorUserId } = await requireActorPermission(PERMISSIONS.playersEdit, game);
  const updated = await db
    .update(personProfiles)
    .set({ isGhost: false })
    .where(and(eq(personProfiles.personId, personId), eq(personProfiles.isGhost, true)))
    .returning({ id: personProfiles.personId });
  if (!updated.length) return { ok: false, error: "notFound" };
  await logActivity({
    game,
    subject: "player",
    subjectId: personId,
    event: "updated",
    description: `Promoted ghost player #${personId} to a public player`,
    actorUserId,
    changes: { isGhost: { old: true, new: false } },
  });
  return { ok: true };
}
