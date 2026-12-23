/**
 * GC-Stats - admin-tournament-entrants
 *
 * Admin server actions for a tournament's entrant list: registering teams
 * or placeholder entrants with seeds, preventing duplicate registration.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { MAX_NUMBER } from "@/lib/admin-validation";
import { and, eq, ne, or } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { PERMISSIONS, gameTables, leagueTablesOf, valorantTablesOf } from "@gc-stats/db";
import { requireActorPermission } from "@/lib/rbac";
import { logActivity, diffChanges, type ActivityChanges, type ActivityLogClient } from "@/lib/activity-log";
import { searchTournamentsQuery, type TournamentPickerResult } from "@/lib/tournament-search";
import { QUALIFICATION_MODES, type QualificationMode } from "@/lib/entrant-qualification-source";
import { recomputeTournamentBuchholz } from "@/lib/bracket/group-progression";
import { gameHasSeriesGames, type GameSlug } from "@gc-stats/db/game";
import { summarizeNames } from "@/lib/summarize-names";

async function requireTournamentsActor(game: GameSlug): Promise<string> {
  const access = await requireActorPermission(PERMISSIONS.tournamentsManage, game);
  return access.userId;
}

/** Entrant edits are logged on the tournament. */
function logEntrantChange(
  client: ActivityLogClient,
  game: GameSlug,
  tournamentId: number,
  actorUserId: string,
  description: string,
  extra: { changes?: ActivityChanges; entrant: Record<string, unknown> },
) {
  return logActivity(
    {
      game,
      subject: "tournament",
      subjectId: tournamentId,
      event: "updated",
      description,
      actorUserId,
      changes: extra.changes,
      properties: { section: "entrants", ...extra.entrant },
    },
    client,
  );
}

export type EntrantField = "kind" | "teamId" | "displayName" | "seed" | "qualificationMode" | "qualificationTournamentId" | "qualificationPointTypeId";
export type EntrantFieldErrors = Partial<Record<EntrantField, string>>;
export type EntrantResult = { ok: true; id: number } | { ok: false; fieldErrors: EntrantFieldErrors };

export type EntrantInput = {
  kind: "team" | "placeholder";
  teamId: number | null;
  displayName: string;
  seed: number | null;
  qualificationMode: QualificationMode;
  /** Required when the mode is "tournament". */
  qualificationTournamentId: number | null;
  /** Required when the mode is "points". */
  qualificationPointTypeId: number | null;
  /**
   * Disqualified from the whole tournament (edit only, a new entrant never is). Its matches stay as they were played
   * and a win against it still counts, but it is hidden from the tournament's tables, team lists and pick'em, and no
   * longer counts as an opponent in anyone's Buchholz.
   */
  disqualified?: boolean;
};

export async function searchSourceTournaments(game: GameSlug, query: string): Promise<TournamentPickerResult[]> {
  await requireTournamentsActor(game);
  return searchTournamentsQuery(game, query);
}

function qualificationColumns(input: EntrantInput) {
  if (input.qualificationMode === "auto")
    return { qualificationSourceManual: false, qualificationSourceType: null, qualificationSourceTournamentId: null, qualificationSourcePointTypeId: null };
  if (input.qualificationMode === "none")
    return { qualificationSourceManual: true, qualificationSourceType: null, qualificationSourceTournamentId: null, qualificationSourcePointTypeId: null };
  return {
    qualificationSourceManual: true,
    qualificationSourceType: input.qualificationMode,
    qualificationSourceTournamentId: input.qualificationMode === "tournament" ? input.qualificationTournamentId : null,
    qualificationSourcePointTypeId: input.qualificationMode === "points" ? input.qualificationPointTypeId : null,
  };
}

async function validateEntrant(game: GameSlug, tournamentId: number, input: EntrantInput, excludeId?: number): Promise<EntrantFieldErrors> {
  const { entrants, teams, tournaments, pointTypes } = gameTables(game);
  const fieldErrors: EntrantFieldErrors = {};

  if (input.kind !== "team" && input.kind !== "placeholder") fieldErrors.kind = "invalid";

  if (input.kind === "team") {
    if (input.teamId === null) fieldErrors.teamId = "required";
    else {
      const [team] = await db.select({ id: teams.id }).from(teams).where(eq(teams.id, input.teamId)).limit(1);
      if (!team) fieldErrors.teamId = "notFound";
      else {
        const conditions = [eq(entrants.tournamentId, tournamentId), eq(entrants.teamId, input.teamId)];
        if (excludeId !== undefined) conditions.push(ne(entrants.id, excludeId));
        const [existing] = await db
          .select({ id: entrants.id })
          .from(entrants)
          .where(and(...conditions))
          .limit(1);
        if (existing) fieldErrors.teamId = "alreadyRegistered";
      }
    }
  }

  const displayName = input.displayName.trim();
  if (!displayName) fieldErrors.displayName = "required";
  else if (displayName.length > 255) fieldErrors.displayName = "tooLong";

  if (input.seed !== null) {
    if (!Number.isInteger(input.seed) || input.seed < 1 || input.seed > MAX_NUMBER) fieldErrors.seed = "invalid";
    else {
      const conditions = [eq(entrants.tournamentId, tournamentId), eq(entrants.seed, input.seed)];
      if (excludeId !== undefined) conditions.push(ne(entrants.id, excludeId));
      const [existing] = await db
        .select({ id: entrants.id })
        .from(entrants)
        .where(and(...conditions))
        .limit(1);
      if (existing) fieldErrors.seed = "duplicateSeed";
    }
  }

  if (!QUALIFICATION_MODES.includes(input.qualificationMode)) fieldErrors.qualificationMode = "invalid";
  else if (input.qualificationMode === "tournament") {
    if (input.qualificationTournamentId === null) fieldErrors.qualificationTournamentId = "required";
    else if (input.qualificationTournamentId === tournamentId) fieldErrors.qualificationTournamentId = "sameTournament";
    else {
      const [source] = await db.select({ id: tournaments.id }).from(tournaments).where(eq(tournaments.id, input.qualificationTournamentId)).limit(1);
      if (!source) fieldErrors.qualificationTournamentId = "tournamentNotFound";
    }
  } else if (input.qualificationMode === "points") {
    if (input.qualificationPointTypeId === null) fieldErrors.qualificationPointTypeId = "required";
    else {
      const [pointType] = await db.select({ id: pointTypes.id }).from(pointTypes).where(eq(pointTypes.id, input.qualificationPointTypeId)).limit(1);
      if (!pointType) fieldErrors.qualificationPointTypeId = "pointTypeNotFound";
    }
  }

  return fieldErrors;
}

export async function addEntrant(game: GameSlug, tournamentId: number, input: EntrantInput): Promise<EntrantResult> {
  const { entrants, tournaments } = gameTables(game);
  const actorUserId = await requireTournamentsActor(game);

  const [tournament] = await db.select({ id: tournaments.id }).from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1);
  if (!tournament) return { ok: false, fieldErrors: { displayName: "tournamentNotFound" } };

  const fieldErrors = await validateEntrant(game, tournamentId, input);
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const displayName = input.displayName.trim();
  const created = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(entrants)
      .values({
        tournamentId,
        kind: input.kind,
        teamId: input.kind === "team" ? input.teamId : null,
        displayName,
        seed: input.seed,
        ...qualificationColumns(input),
      })
      .returning({ id: entrants.id });
    if (!row) throw new Error("Insert returned no row");
    await logEntrantChange(tx, game, tournamentId, actorUserId, `Added entrant "${displayName}" to tournament #${tournamentId}`, {
      entrant: { entrantId: row.id, displayName, teamId: input.teamId },
    });
    return row;
  });

  return { ok: true, id: created.id };
}

export async function updateEntrant(game: GameSlug, id: number, tournamentId: number, input: EntrantInput): Promise<EntrantResult> {
  const { entrants } = gameTables(game);
  const actorUserId = await requireTournamentsActor(game);

  const [existingRow] = await db
    .select()
    .from(entrants)
    .where(and(eq(entrants.id, id), eq(entrants.tournamentId, tournamentId)))
    .limit(1);
  if (!existingRow) return { ok: false, fieldErrors: { displayName: "notFound" } };

  const fieldErrors = await validateEntrant(game, tournamentId, input, id);
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const values = {
    kind: input.kind,
    teamId: input.kind === "team" ? input.teamId : null,
    displayName: input.displayName.trim(),
    seed: input.seed,
    ...qualificationColumns(input),
    disqualified: input.disqualified ?? existingRow.disqualified,
  };
  await db.transaction(async (tx) => {
    await tx.update(entrants).set(values).where(eq(entrants.id, id));
    // The stored Buchholz of the tournament's groups counted (or left out) this entrant as an opponent.
    if (values.disqualified !== existingRow.disqualified) await recomputeTournamentBuchholz(game, tx, tournamentId);
    const changes = diffChanges(existingRow, values);
    if (Object.keys(changes).length > 0) {
      await logEntrantChange(tx, game, tournamentId, actorUserId, `Updated entrant "${values.displayName}" of tournament #${tournamentId}`, {
        changes,
        entrant: { entrantId: id },
      });
    }
  });

  return { ok: true, id };
}

export type QuickAddResult = { ok: true; id: number } | { ok: false; error: string };

/**
 * V1-style quick add (see SUIVI.md, tournament-team-picker Livewire
 * component): select a team, it's attached immediately — no dialog, no
 * per-field validation UI, no redirect. Still permission-gated and still
 * checks the two things that would otherwise corrupt state silently
 * (tournament/team existence, duplicate attach).
 */
export async function quickAttachTeamEntrant(game: GameSlug, tournamentId: number, teamId: number): Promise<QuickAddResult> {
  const { entrants, teams, tournaments } = gameTables(game);
  const actorUserId = await requireTournamentsActor(game);

  const [tournament] = await db.select({ id: tournaments.id }).from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1);
  if (!tournament) return { ok: false, error: "tournamentNotFound" };

  const [team] = await db.select({ id: teams.id, name: teams.name }).from(teams).where(eq(teams.id, teamId)).limit(1);
  if (!team) return { ok: false, error: "teamNotFound" };

  const [existing] = await db
    .select({ id: entrants.id })
    .from(entrants)
    .where(and(eq(entrants.tournamentId, tournamentId), eq(entrants.teamId, teamId)))
    .limit(1);
  if (existing) return { ok: false, error: "alreadyRegistered" };

  const created = await db.transaction(async (tx) => {
    const [row] = await tx.insert(entrants).values({ tournamentId, kind: "team", teamId, displayName: team.name, seed: null }).returning({ id: entrants.id });
    if (!row) throw new Error("Insert returned no row");
    await logEntrantChange(tx, game, tournamentId, actorUserId, `Added entrant "${team.name}" to tournament #${tournamentId}`, {
      entrant: { entrantId: row.id, displayName: team.name, teamId },
    });
    return row;
  });

  return { ok: true, id: created.id };
}

/** Same V1 shortcut as above, but for a team that doesn't exist yet — creates a bare team (name only) and attaches it in one step. */
export async function quickCreateTeamEntrant(game: GameSlug, tournamentId: number, name: string): Promise<QuickAddResult> {
  const { entrants, teams, tournaments } = gameTables(game);
  const actorUserId = await requireTournamentsActor(game);

  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: "required" };
  if (trimmed.length > 255) return { ok: false, error: "tooLong" };

  const [tournament] = await db.select({ id: tournaments.id }).from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1);
  if (!tournament) return { ok: false, error: "tournamentNotFound" };

  const created = await db.transaction(async (tx) => {
    const [team] = await tx.insert(teams).values({ name: trimmed, socials: {}, isActive: true }).returning({ id: teams.id });
    if (!team) throw new Error("Insert returned no row");
    await logActivity(
      {
        game,
        subject: "team",
        subjectId: team.id,
        event: "created",
        description: `Created team #${team.id} (${trimmed})`,
        actorUserId,
        properties: { tournamentId },
      },
      tx,
    );
    const [entrant] = await tx
      .insert(entrants)
      .values({ tournamentId, kind: "team", teamId: team.id, displayName: trimmed, seed: null })
      .returning({ id: entrants.id });
    if (!entrant) throw new Error("Insert returned no row");
    await logEntrantChange(tx, game, tournamentId, actorUserId, `Added new team "${trimmed}" as entrant of tournament #${tournamentId}`, {
      entrant: { entrantId: entrant.id, displayName: trimmed, teamId: team.id },
    });
    return entrant;
  });

  return { ok: true, id: created.id };
}

export type RemoveEntrantResult = { ok: true } | { ok: false; error: "notFound" | "inUse" } | { ok: false; error: "inMatches"; matches: string };

/** The matches that still name the entrant, in their slots or in the data recorded under them. */
async function findEntrantMatchIds(game: GameSlug, entrantId: number): Promise<number[]> {
  const { matches } = gameTables(game);
  const slots = db
    .select({ id: matches.id })
    .from(matches)
    .where(or(eq(matches.entrantAId, entrantId), eq(matches.entrantBId, entrantId), eq(matches.winnerId, entrantId)));
  const queries: PromiseLike<{ id: number }[]>[] = [slots];
  if (gameHasSeriesGames(game)) {
    const { games, gamePlayerStats } = leagueTablesOf(game);
    queries.push(
      db.select({ id: games.matchId }).from(games).where(eq(games.winnerEntrantId, entrantId)),
      db
        .select({ id: games.matchId })
        .from(gamePlayerStats)
        .innerJoin(games, eq(games.id, gamePlayerStats.gameId))
        .where(eq(gamePlayerStats.entrantId, entrantId)),
    );
  } else {
    const { maps, matchVetos, mapPlayerStats } = valorantTablesOf(game);
    queries.push(
      db
        .select({ id: matchVetos.matchId })
        .from(matchVetos)
        .where(or(eq(matchVetos.entrantId, entrantId), eq(matchVetos.sidePickedByEntrantId, entrantId))),
      db.select({ id: maps.matchId }).from(mapPlayerStats).innerJoin(maps, eq(maps.id, mapPlayerStats.mapId)).where(eq(mapPlayerStats.entrantId, entrantId)),
    );
  }
  const rows = (await Promise.all(queries)).flat();
  return [...new Set(rows.map((r) => r.id))].sort((a, b) => a - b);
}

export async function removeEntrant(game: GameSlug, id: number, tournamentId: number): Promise<RemoveEntrantResult> {
  const { entrants } = gameTables(game);
  const actorUserId = await requireTournamentsActor(game);

  const [existing] = await db
    .select({ id: entrants.id, displayName: entrants.displayName, teamId: entrants.teamId })
    .from(entrants)
    .where(and(eq(entrants.id, id), eq(entrants.tournamentId, tournamentId)))
    .limit(1);
  if (!existing) return { ok: false, error: "notFound" };

  const matchIds = await findEntrantMatchIds(game, id);
  if (matchIds.length > 0) return { ok: false, error: "inMatches", matches: summarizeNames(matchIds.map((matchId) => `#${matchId}`)) };

  try {
    await db.transaction(async (tx) => {
      await tx.delete(entrants).where(eq(entrants.id, id));
      await logEntrantChange(tx, game, tournamentId, actorUserId, `Removed entrant "${existing.displayName}" from tournament #${tournamentId}`, {
        entrant: { entrantId: id, displayName: existing.displayName, teamId: existing.teamId },
      });
    });
  } catch (err) {
    const code = (err as { cause?: { code?: string } }).cause?.code;
    if (code === "23503") return { ok: false, error: "inUse" };
    throw err;
  }
  return { ok: true };
}
