/**
 * GC-Stats - admin-matches
 *
 * Admin server actions for editing match details and results (vetoes, maps,
 * player/round stats). A completed match's participants are locked since
 * its result and bracket propagation already depend on them.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { eq, ne, and, asc, inArray } from "drizzle-orm";
import { updateTag } from "next/cache";
import { after } from "next/server";
import { adminDb as db } from "@gc-stats/db/client";
import { PERMISSIONS, gameTables, valorantTables, valorantTablesOf } from "@gc-stats/db";
import { requireActorPermission } from "@/lib/rbac";
import { matchTag } from "@/lib/cache-tags";
import { usesStageScope } from "@/lib/bracket/config-types";
import { resolveMatch, resolveDoubleForfeit, MatchResolutionValidationError } from "@/lib/bracket/match-resolution-service";
import { maybeAutoCompleteMatchFromMaps, type MatchSyncWarning } from "@/lib/bracket/auto-complete-match";
import { reopenMatchResult } from "@/lib/bracket/reopen-match-result";
import { syncGroupRecordsFromMatches } from "@/lib/bracket/group-progression";
import { MAP_OPTIONS, MAP_UNKNOWN, VALORANT_MAP_POOL } from "@/lib/valorant-maps";
import { VALORANT_AGENTS } from "@/lib/valorant-agents";
import { WIKICODE_MAX_LENGTH, parseMapVeto, parseMapTemplates, findRepeatedMatchId } from "@/lib/wikicode-import";
import {
  decideLiquipediaLinks,
  planLiquipediaLinks,
  writeLiquipediaLinks,
  type LiquipediaImportConflict,
  type LiquipediaLinkResolutions,
} from "@/lib/liquipedia-team-links";
import { fetchMapData as runFetchMapData } from "@/lib/map-fetch/fetch-map-data";
import { detectStartingAttacker } from "@/lib/map-fetch/detect-start-side";
import type { FetchMapError, TeamColorRoster } from "@/lib/map-fetch/types";
import { syncPlayedMapsFromVeto } from "@/lib/match-veto-maps";
import { moveMatchEntrantData } from "@/lib/move-match-entrant-data";
import { parseIsoInstant } from "@/lib/datetime-local";
import { PATCH_MAX_LENGTH, MAX_NUMBER } from "@/lib/admin-validation";
import { logActivity, diffChanges, type ActivityChanges, type ActivityLogClient } from "@/lib/activity-log";
import { gameHasDataDragon, type GameSlug } from "@gc-stats/db/game";
import { ensurePatchCatalog } from "@/lib/data-dragon-client";

async function requireTournamentsActor(game: GameSlug): Promise<string> {
  const access = await requireActorPermission(PERMISSIONS.tournamentsManage, game);
  return access.userId;
}

type MapLogInput = {
  game: GameSlug;
  mapId: number;
  matchId: number;
  actorUserId: string;
  description: string;
  event?: "created" | "updated" | "deleted";
  changes?: ActivityChanges;
  properties?: Record<string, unknown>;
};

/** Map edits are logged on the map itself, with its match in the properties. */
function logMapChange(client: ActivityLogClient, input: MapLogInput) {
  const { game, mapId, matchId, actorUserId, description, event = "updated", changes, properties } = input;
  return logActivity({ game, subject: "map", subjectId: mapId, event, description, actorUserId, changes, properties: { matchId, ...properties } }, client);
}

// --- Match details (non-result fields) -------------------------------------

export type MatchDetailsField = "entrantAId" | "entrantBId" | "status" | "scheduledAt" | "bestOf" | "patch" | "label";
export type MatchDetailsFieldErrors = Partial<Record<MatchDetailsField, string>>;
export type MatchDetailsInput = {
  entrantAId: number | null;
  entrantBId: number | null;
  status: "pending" | "live" | "completed";
  scheduledAt: string | null; // ISO instant with offset
  bestOf: string;
  patch: string;
  label: string;
};
/** `completed`: the match was decided again from its games, after one of its teams was replaced or changed slot. `syncFailed`: that failed, the match has no result now.
 * `score`: the score after that, null when the teams did not change. `nextMatchStarted`: a match fed by the old result has started, so its teams were left as they are. */
export type MatchDetailsResult =
  | { ok: true; completed: boolean; syncFailed: boolean; score: { a: number | null; b: number | null } | null; nextMatchStarted: boolean }
  | { ok: false; fieldErrors: MatchDetailsFieldErrors };

export async function updateMatchDetails(game: GameSlug, matchId: number, input: MatchDetailsInput): Promise<MatchDetailsResult> {
  const { matches, entrants, stageContainers, stages, groupEntries } = gameTables(game);
  const actorUserId = await requireTournamentsActor(game);

  const [existing] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!existing) return { ok: false, fieldErrors: { label: "notFound" } };

  const fieldErrors: MatchDetailsFieldErrors = {};

  // A completed match's participants are locked (its result and any
  // downstream bracket propagation already depend on them). Status and best
  // of stay editable even once completed, to let an admin correct a mistake
  // (wrong format, need to reopen a match) — only the status transition
  // *into* "completed" is guarded below, since that must go through
  // resolveMatch (winner/score), never this form.
  const locked = existing.status === "completed";

  if (!locked) {
    if (input.entrantAId !== null && input.entrantBId !== null && input.entrantAId === input.entrantBId) {
      fieldErrors.entrantBId = "sameEntrant";
    }
    const [matchTournament] = await db
      .select({ tournamentId: stages.tournamentId, containerType: stageContainers.containerType, config: stageContainers.config })
      .from(stageContainers)
      .innerJoin(stages, eq(stages.id, stageContainers.stageId))
      .where(eq(stageContainers.id, existing.containerId))
      .limit(1);
    const groupEntrantIds =
      matchTournament!.containerType === "group" && !usesStageScope(matchTournament!.config)
        ? new Set(
            (await db.select({ entrantId: groupEntries.entrantId }).from(groupEntries).where(eq(groupEntries.containerId, existing.containerId))).map(
              (e) => e.entrantId,
            ),
          )
        : new Set<number>();
    for (const [field, id] of [
      ["entrantAId", input.entrantAId],
      ["entrantBId", input.entrantBId],
    ] as const) {
      if (id === null) continue;
      const [row] = await db
        .select({ id: entrants.id })
        .from(entrants)
        .where(and(eq(entrants.id, id), eq(entrants.tournamentId, matchTournament!.tournamentId)))
        .limit(1);
      if (!row) fieldErrors[field] = "entrantNotFound";
      // Standings only track entrants registered in the group.
      else if (groupEntrantIds.size > 0 && !groupEntrantIds.has(id)) fieldErrors[field] = "entrantNotInGroup";
    }
  }

  const bestOf = Number(input.bestOf);
  if (!Number.isInteger(bestOf) || bestOf < 1 || bestOf > 99) fieldErrors.bestOf = "invalid";

  if (input.status !== "pending" && input.status !== "live" && input.status !== "completed") {
    fieldErrors.status = "invalid";
  } else if (input.status === "completed" && !locked) {
    fieldErrors.status = "invalid";
  }

  const scheduledAt = input.scheduledAt ? parseIsoInstant(input.scheduledAt) : null;
  if (input.scheduledAt && !scheduledAt) fieldErrors.scheduledAt = "invalid";
  if (input.patch.trim().length > PATCH_MAX_LENGTH) fieldErrors.patch = "tooLong";
  if (input.label.trim().length > 255) fieldErrors.label = "tooLong";

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  // A reopened group match drops its result, and the group's record is worked out again without it.
  // A bracket match keeps its result: its winner and loser have already moved on to the next matches.
  const [container] =
    locked && input.status !== "completed"
      ? await db.select({ containerType: stageContainers.containerType }).from(stageContainers).where(eq(stageContainers.id, existing.containerId)).limit(1)
      : [];
  const reopenedGroupMatch = container?.containerType === "group";

  // A result belongs to the teams that played it: replacing one of them (a reopened bracket match) drops it.
  const replacedTeam =
    !locked &&
    ((existing.entrantAId !== null && existing.entrantAId !== input.entrantAId) || (existing.entrantBId !== null && existing.entrantBId !== input.entrantBId));

  const values = {
    ...(locked ? {} : { entrantAId: input.entrantAId, entrantBId: input.entrantBId }),
    ...(reopenedGroupMatch || replacedTeam ? { winnerId: null, scoreA: null, scoreB: null, isForfeit: false } : {}),
    status: input.status,
    bestOf,
    scheduledAt,
    patch: input.patch.trim() || null,
    label: input.label.trim() || null,
  };
  // The result of a reopened bracket match has already put its teams in the next matches. When one of them leaves the
  // match, it has to leave those too, the new result fills them again.
  const teamLeft = [existing.entrantAId, existing.entrantBId].some((id) => id !== null && id !== input.entrantAId && id !== input.entrantBId);
  const takeBackResult = !locked && teamLeft && existing.winnerId !== null;
  const { teamsMoved, nextMatchStarted } = await db.transaction(async (tx) => {
    const takenBack = !takeBackResult || (await reopenMatchResult(game, matchId, tx));
    await tx.update(matches).set(values).where(eq(matches.id, matchId));
    const moved = locked
      ? false
      : await moveMatchEntrantData(game, tx, matchId, [existing.entrantAId, existing.entrantBId], [input.entrantAId, input.entrantBId]);
    if (reopenedGroupMatch) await syncGroupRecordsFromMatches(game, tx, existing.containerId);
    const changes = diffChanges(existing, values);
    if (Object.keys(changes).length > 0) {
      await logActivity({ game, subject: "match", subjectId: matchId, event: "updated", description: `Updated match #${matchId}`, actorUserId, changes }, tx);
    }
    return { teamsMoved: moved, nextMatchStarted: !takenBack };
  });
  let completed = false;
  let syncFailed = false;
  let score: { a: number | null; b: number | null } | null = null;
  if (teamsMoved) {
    // The result was dropped with the old teams or slots: the games now name the current ones and decide it again.
    syncFailed = (await syncMatchScoreFromMaps(game, matchId)) === "syncFailed";
    const [synced] = await db
      .select({ status: matches.status, scoreA: matches.scoreA, scoreB: matches.scoreB })
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);
    completed = synced?.status === "completed";
    if (synced) score = { a: synced.scoreA, b: synced.scoreB };
  }
  updateTag(matchTag(game, matchId));
  if (gameHasDataDragon(game) && values.patch !== null) after(() => ensurePatchCatalog(values.patch));

  return { ok: true, completed, syncFailed, score, nextMatchStarted };
}

export type DeleteMatchResult = { ok: true } | { ok: false; error: "notFound" | "completedLocked" };

/** V1's admin/matches/show.blade.php delete button — a completed match is locked (mirrors the same guard already used for entrant/status/bestOf edits above: its result may already be propagated through the bracket). */
export async function deleteMatch(game: GameSlug, matchId: number): Promise<DeleteMatchResult> {
  const { matches } = gameTables(game);
  const actorUserId = await requireTournamentsActor(game);

  const [existing] = await db.select({ id: matches.id, status: matches.status }).from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!existing) return { ok: false, error: "notFound" };
  if (existing.status === "completed") return { ok: false, error: "completedLocked" };

  await db.transaction(async (tx) => {
    await tx.delete(matches).where(eq(matches.id, matchId));
    await logActivity({ game, subject: "match", subjectId: matchId, event: "deleted", description: `Deleted match #${matchId}`, actorUserId }, tx);
  });
  return { ok: true };
}

// --- Result reporting --------------------------------------------------------

export type ReportResultField = "winnerId" | "score" | "matchId";
export type ReportResultFieldErrors = Partial<Record<ReportResultField, string>>;
// No `isForfeit` field — V1 has no such column, a lone `-1` score IS the
// forfeit (mirrors Website's Matchs/GameMap convention), derived inside
// resolveMatch itself. `-1` is the only negative value accepted.
export type ReportResultInput = { winnerId: number; scoreA: string; scoreB: string };
export type ReportResultResult = { ok: true } | { ok: false; fieldErrors: ReportResultFieldErrors };

export async function reportMatchResult(game: GameSlug, matchId: number, input: ReportResultInput): Promise<ReportResultResult> {
  const actorUserId = await requireTournamentsActor(game);

  const fieldErrors: ReportResultFieldErrors = {};
  const scoreA = Number(input.scoreA);
  const scoreB = Number(input.scoreB);
  if (!Number.isInteger(scoreA) || scoreA < -1 || scoreA > MAX_NUMBER) fieldErrors.score = "invalid";
  else if (!Number.isInteger(scoreB) || scoreB < -1 || scoreB > MAX_NUMBER) fieldErrors.score = "invalid";
  else if (scoreA === -1 && scoreB === -1) fieldErrors.score = "bothCannotForfeit";
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  try {
    await resolveMatch(game, { matchId, winnerId: input.winnerId, scoreA, scoreB });
  } catch (err) {
    if (err instanceof MatchResolutionValidationError) {
      const mapped: ReportResultFieldErrors = {};
      for (const [field, code] of Object.entries(err.fieldErrors)) {
        if (field === "winnerId") mapped.winnerId = code;
        else if (field === "score") mapped.score = code;
        else mapped.matchId = code;
      }
      return { ok: false, fieldErrors: mapped };
    }
    throw err;
  }
  await logActivity({
    game,
    subject: "match",
    subjectId: matchId,
    event: "updated",
    description: `Reported result of match #${matchId} (${scoreA} - ${scoreB})`,
    actorUserId,
    properties: { section: "result", winnerId: input.winnerId, scoreA, scoreB },
  });
  updateTag(matchTag(game, matchId));

  return { ok: true };
}

/** Reports a double forfeit (-1 - -1): a group match both teams forfeited, a loss for both and no winner. */
export async function reportDoubleForfeit(game: GameSlug, matchId: number): Promise<ReportResultResult> {
  const actorUserId = await requireTournamentsActor(game);

  try {
    await resolveDoubleForfeit(game, matchId);
  } catch (err) {
    if (err instanceof MatchResolutionValidationError) {
      const mapped: ReportResultFieldErrors = {};
      for (const [field, code] of Object.entries(err.fieldErrors)) {
        if (field === "score") mapped.score = code;
        else mapped.matchId = code;
      }
      return { ok: false, fieldErrors: mapped };
    }
    throw err;
  }
  await logActivity({
    game,
    subject: "match",
    subjectId: matchId,
    event: "updated",
    description: `Reported a double forfeit for match #${matchId}`,
    actorUserId,
    properties: { section: "result", doubleForfeit: true, scoreA: -1, scoreB: -1 },
  });
  updateTag(matchTag(game, matchId));

  return { ok: true };
}

/** Running score of an undecided series (e.g. 1-1 in a BO3): stored as is, the match stays open and nothing propagates. */
export async function saveMatchLiveScore(game: GameSlug, matchId: number, input: { scoreA: string; scoreB: string }): Promise<ReportResultResult> {
  const { matches } = gameTables(game);
  const actorUserId = await requireTournamentsActor(game);

  const scoreA = Number(input.scoreA);
  const scoreB = Number(input.scoreB);
  if (!Number.isInteger(scoreA) || !Number.isInteger(scoreB) || scoreA < 0 || scoreB < 0 || scoreA > MAX_NUMBER || scoreB > MAX_NUMBER)
    return { ok: false, fieldErrors: { score: "invalid" } };

  const [match] = await db
    .select({ status: matches.status, scoreA: matches.scoreA, scoreB: matches.scoreB })
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);
  if (!match) return { ok: false, fieldErrors: { matchId: "notFound" } };
  if (match.status === "completed") return { ok: false, fieldErrors: { matchId: "alreadyCompleted" } };

  await db.transaction(async (tx) => {
    await tx.update(matches).set({ scoreA, scoreB }).where(eq(matches.id, matchId));
    const changes = diffChanges(match, { scoreA, scoreB });
    if (Object.keys(changes).length > 0) {
      await logActivity(
        {
          game,
          subject: "match",
          subjectId: matchId,
          event: "updated",
          description: `Updated live score of match #${matchId} (${scoreA} - ${scoreB})`,
          actorUserId,
          changes,
        },
        tx,
      );
    }
  });
  updateTag(matchTag(game, matchId));

  return { ok: true };
}

// --- Veto --------------------------------------------------------------------

export type VetoRowInput = {
  entrantId: number;
  mapName: string;
  type: "pick" | "ban" | "decider";
  side: "atk" | "def" | null;
  sidePickedByEntrantId: number | null;
};
export type VetoFieldErrors = Partial<Record<"rows", string>>;
export type SaveVetoResult = { ok: true } | { ok: false; fieldErrors: VetoFieldErrors };

export async function saveMatchVeto(game: GameSlug, matchId: number, rows: VetoRowInput[]): Promise<SaveVetoResult> {
  const { matches } = gameTables(game);
  const { matchVetos } = valorantTablesOf(game);
  const actorUserId = await requireTournamentsActor(game);

  const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!match) return { ok: false, fieldErrors: { rows: "notFound" } };
  if (match.entrantAId === null || match.entrantBId === null) return { ok: false, fieldErrors: { rows: "bothSlotsRequired" } };

  const validEntrantIds = new Set([match.entrantAId, match.entrantBId]);
  const seenMaps = new Set<string>();

  for (const row of rows) {
    if (!validEntrantIds.has(row.entrantId)) return { ok: false, fieldErrors: { rows: "invalidEntrant" } };
    if (!MAP_OPTIONS.includes(row.mapName as (typeof MAP_OPTIONS)[number])) return { ok: false, fieldErrors: { rows: "invalidMap" } };
    if (row.mapName !== MAP_UNKNOWN) {
      if (seenMaps.has(row.mapName)) return { ok: false, fieldErrors: { rows: "duplicateMap" } };
      seenMaps.add(row.mapName);
    }
    if (row.type !== "pick" && row.type !== "ban" && row.type !== "decider") return { ok: false, fieldErrors: { rows: "invalidType" } };
    if (row.type === "ban") {
      if (row.side !== null || row.sidePickedByEntrantId !== null) return { ok: false, fieldErrors: { rows: "banHasNoSide" } };
    } else {
      if (row.side !== null && row.side !== "atk" && row.side !== "def") return { ok: false, fieldErrors: { rows: "invalidSide" } };
      if (row.sidePickedByEntrantId !== null && !validEntrantIds.has(row.sidePickedByEntrantId)) return { ok: false, fieldErrors: { rows: "invalidEntrant" } };
      // BO1 decider exception (2026-09-01, deliberately diverges from V1's
      // "opposite team defaults" behaviour): the team credited for the
      // decider map and the team choosing attack/defense on it are always
      // the SAME team for a single-map match, not two different teams.
      if (match.bestOf === 1 && row.type === "decider" && row.sidePickedByEntrantId !== null && row.sidePickedByEntrantId !== row.entrantId) {
        return { ok: false, fieldErrors: { rows: "bo1DeciderSameTeam" } };
      }
    }
  }

  await db.transaction(async (tx) => {
    await tx.delete(matchVetos).where(eq(matchVetos.matchId, matchId));
    if (rows.length > 0) {
      await tx.insert(matchVetos).values(
        rows.map((row, index) => ({
          matchId,
          entrantId: row.entrantId,
          mapName: row.mapName,
          type: row.type,
          order: index + 1,
          side: row.side,
          sidePickedByEntrantId: row.sidePickedByEntrantId,
        })),
      );
    }

    await syncPlayedMapsFromVeto(tx, matchId, rows);
    await logActivity(
      {
        game,
        subject: "match",
        subjectId: matchId,
        event: "updated",
        description: `Saved veto of match #${matchId}`,
        actorUserId,
        properties: { section: "veto", rows: rows.map((r) => ({ entrantId: r.entrantId, mapName: r.mapName, type: r.type, side: r.side })) },
      },
      tx,
    );
  });
  await syncMatchScoreFromMaps(game, matchId);
  updateTag(matchTag(game, matchId));

  return { ok: true };
}

// --- Maps ----------------------------------------------------------------

export type MapField = "mapName" | "order" | "teamAScore" | "teamBScore" | "note" | "apiMatchId";
export type MapFieldErrors = Partial<Record<MapField, string>>;
export type MapInput = {
  mapName: string;
  order: string;
  teamAScore: string;
  teamBScore: string;
  isCompleted: boolean;
  note: string;
  apiMatchId: string;
};
/** `resultLocked`: the maps now disagree with the recorded result, but later matches have started. */
export type MapResult = { ok: true; id: number; resultLocked?: boolean } | { ok: false; fieldErrors: MapFieldErrors };

const API_MATCH_ID_RE = /^[A-Za-z0-9_-]{1,100}$/;

async function validateMapInput(input: MapInput, currentMapId: number | null): Promise<MapFieldErrors> {
  const { maps } = valorantTables;
  const fieldErrors: MapFieldErrors = {};
  if (!MAP_OPTIONS.includes(input.mapName as (typeof MAP_OPTIONS)[number])) fieldErrors.mapName = "invalid";

  const order = Number(input.order);
  if (!Number.isInteger(order) || order < 1 || order > MAX_NUMBER) fieldErrors.order = "invalid";

  // -1 is V1's forfeit sentinel (no boolean field, cf. reportMatchResult) —
  // valid on either score, just not both at once (a map needs a winner).
  for (const [field, value] of [
    ["teamAScore", input.teamAScore],
    ["teamBScore", input.teamBScore],
  ] as const) {
    if (value.trim() === "") continue;
    const n = Number(value);
    if (!Number.isInteger(n) || n < -1 || n > MAX_NUMBER) fieldErrors[field] = "invalid";
  }
  if (input.teamAScore.trim() !== "" && input.teamBScore.trim() !== "" && Number(input.teamAScore) === -1 && Number(input.teamBScore) === -1) {
    fieldErrors.teamAScore = "bothCannotForfeit";
  }

  if (input.note.trim().length > 500) fieldErrors.note = "tooLong";

  const apiMatchId = input.apiMatchId.trim();
  if (apiMatchId !== "") {
    if (!API_MATCH_ID_RE.test(apiMatchId)) {
      fieldErrors.apiMatchId = "invalid";
    } else {
      const conflictCondition = currentMapId !== null ? and(eq(maps.apiMatchId, apiMatchId), ne(maps.id, currentMapId)) : eq(maps.apiMatchId, apiMatchId);
      const [conflict] = await db.select({ id: maps.id }).from(maps).where(conflictCondition).limit(1);
      if (conflict) fieldErrors.apiMatchId = "duplicateMatchId";
    }
  }

  return fieldErrors;
}

/** Keeps the match score in line with its maps after a manual map change; never fails the map save itself. */
async function syncMatchScoreFromMaps(game: GameSlug, matchId: number): Promise<MatchSyncWarning | "syncFailed" | undefined> {
  try {
    return await maybeAutoCompleteMatchFromMaps(game, matchId);
  } catch (err) {
    console.warn("[admin-matches] match score sync failed for match #%s: %s", matchId, err instanceof Error ? err.message : String(err));
    return "syncFailed";
  }
}

function deriveMapIsForfeit(input: MapInput): boolean {
  return Number(input.teamAScore) === -1 || Number(input.teamBScore) === -1;
}

export async function addMap(game: GameSlug, matchId: number, input: MapInput): Promise<MapResult> {
  const { matches } = gameTables(game);
  const { maps } = valorantTablesOf(game);
  const actorUserId = await requireTournamentsActor(game);

  const [match] = await db.select({ id: matches.id }).from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!match) return { ok: false, fieldErrors: { mapName: "matchNotFound" } as MapFieldErrors };

  const fieldErrors = await validateMapInput(input, null);
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const created = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(maps)
      .values({
        matchId,
        mapName: input.mapName,
        order: Number(input.order),
        teamAScore: input.teamAScore.trim() === "" ? null : Number(input.teamAScore),
        teamBScore: input.teamBScore.trim() === "" ? null : Number(input.teamBScore),
        isCompleted: input.isCompleted,
        isForfeit: deriveMapIsForfeit(input),
        note: input.note.trim() || null,
        apiMatchId: input.apiMatchId.trim() || null,
      })
      .returning({ id: maps.id });
    if (!row) throw new Error("Insert returned no row");
    await logMapChange(tx, {
      game,
      mapId: row.id,
      matchId,
      actorUserId,
      event: "created",
      description: `Added map ${input.mapName} to match #${matchId}`,
      properties: { mapName: input.mapName, order: Number(input.order) },
    });
    await logActivity(
      {
        game,
        subject: "match",
        subjectId: matchId,
        event: "updated",
        description: `Added map ${input.mapName} to match #${matchId}`,
        actorUserId,
        properties: { section: "maps", mapId: row.id },
      },
      tx,
    );
    return row;
  });
  const resultLocked = (await syncMatchScoreFromMaps(game, matchId)) === "resultLocked";
  updateTag(matchTag(game, matchId));

  return { ok: true, id: created.id, resultLocked };
}

export async function updateMap(game: GameSlug, mapId: number, input: MapInput): Promise<MapResult> {
  const { maps } = valorantTablesOf(game);
  const actorUserId = await requireTournamentsActor(game);

  const [existing] = await db.select().from(maps).where(eq(maps.id, mapId)).limit(1);
  if (!existing) return { ok: false, fieldErrors: { mapName: "notFound" } as MapFieldErrors };

  const fieldErrors = await validateMapInput(input, mapId);
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const values = {
    mapName: input.mapName,
    order: Number(input.order),
    teamAScore: input.teamAScore.trim() === "" ? null : Number(input.teamAScore),
    teamBScore: input.teamBScore.trim() === "" ? null : Number(input.teamBScore),
    isCompleted: input.isCompleted,
    isForfeit: deriveMapIsForfeit(input),
    note: input.note.trim() || null,
    apiMatchId: input.apiMatchId.trim() || null,
  };
  await db.transaction(async (tx) => {
    await tx.update(maps).set(values).where(eq(maps.id, mapId));
    const changes = diffChanges(existing, values);
    if (Object.keys(changes).length > 0) {
      await logMapChange(tx, {
        game,
        mapId,
        matchId: existing.matchId,
        actorUserId,
        description: `Updated map #${mapId} of match #${existing.matchId}`,
        changes,
      });
    }
  });
  const resultLocked = (await syncMatchScoreFromMaps(game, existing.matchId)) === "resultLocked";
  updateTag(matchTag(game, existing.matchId));

  return { ok: true, id: mapId, resultLocked };
}

export type DeleteMapResult = { ok: true; resultLocked?: boolean; resultKept?: boolean } | { ok: false; error: "notFound" };

export async function deleteMap(game: GameSlug, mapId: number): Promise<DeleteMapResult> {
  const { maps } = valorantTablesOf(game);
  const actorUserId = await requireTournamentsActor(game);

  const [existing] = await db.select({ id: maps.id, matchId: maps.matchId, mapName: maps.mapName }).from(maps).where(eq(maps.id, mapId)).limit(1);
  if (!existing) return { ok: false, error: "notFound" };

  await db.transaction(async (tx) => {
    await tx.delete(maps).where(eq(maps.id, mapId));
    await logMapChange(tx, {
      game,
      mapId,
      matchId: existing.matchId,
      actorUserId,
      event: "deleted",
      description: `Deleted map ${existing.mapName} of match #${existing.matchId}`,
    });
    await logActivity(
      {
        game,
        subject: "match",
        subjectId: existing.matchId,
        event: "updated",
        description: `Deleted map ${existing.mapName} of match #${existing.matchId}`,
        actorUserId,
        properties: { section: "maps", mapId },
      },
      tx,
    );
  });
  const warning = await syncMatchScoreFromMaps(game, existing.matchId);
  updateTag(matchTag(game, existing.matchId));
  return { ok: true, resultLocked: warning === "resultLocked", resultKept: warning === "resultKept" };
}

export type ResetMapResult = { ok: true; resultLocked?: boolean; resultKept?: boolean } | { ok: false; error: "notFound" };

/** V1's "Reset map" (admin.matches.maps.reset) — wipes stats/rounds/score but keeps apiMatchId/mapName so a Fetch can be retried. */
export async function resetMap(game: GameSlug, mapId: number): Promise<ResetMapResult> {
  const { maps, mapPlayerStats, mapTeamRoundSummary, mapRoundsRaw } = valorantTablesOf(game);
  const actorUserId = await requireTournamentsActor(game);

  const [existing] = await db.select({ id: maps.id, matchId: maps.matchId }).from(maps).where(eq(maps.id, mapId)).limit(1);
  if (!existing) return { ok: false, error: "notFound" };

  await db.transaction(async (tx) => {
    await tx.delete(mapPlayerStats).where(eq(mapPlayerStats.mapId, mapId));
    await tx.delete(mapTeamRoundSummary).where(eq(mapTeamRoundSummary.mapId, mapId));
    await tx.delete(mapRoundsRaw).where(eq(mapRoundsRaw.mapId, mapId)); // cascades to kills/loadouts/positions
    await tx.update(maps).set({ teamAScore: null, teamBScore: null, isCompleted: false, isForfeit: false }).where(eq(maps.id, mapId));
    await logMapChange(tx, {
      game,
      mapId,
      matchId: existing.matchId,
      actorUserId,
      description: `Reset map #${mapId} of match #${existing.matchId}`,
      properties: { section: "reset" },
    });
  });
  const warning = await syncMatchScoreFromMaps(game, existing.matchId);
  updateTag(matchTag(game, existing.matchId));

  return { ok: true, resultLocked: warning === "resultLocked", resultKept: warning === "resultKept" };
}

// --- Manual scoreboard (no Riot match id available, e.g. old LAN games) ----

export type MapPlayerStatInput = {
  personId: string;
  agentName: string;
  /** Kept as fetched, not editable by hand. */
  valName: string | null;
  kills: string;
  deaths: string;
  assists: string;
  acs: string;
  adr: string;
  kastPercentage: string;
  firstKills: string;
  firstDeaths: string;
  headshotPercentage: string;
};
export type MapPlayerStatFieldErrors = Record<string, string>;
export type UpdateMapPlayerStatsResult =
  { ok: true } | { ok: false; error: "notFound" | "entrantsNotSet" } | { ok: false; fieldErrors: MapPlayerStatFieldErrors };

function validatePlayerStatRow(row: MapPlayerStatInput, prefix: string, errors: MapPlayerStatFieldErrors): void {
  const personId = Number(row.personId);
  if (!Number.isInteger(personId) || personId < 1 || personId > MAX_NUMBER * 1000) errors[`${prefix}-personId`] = "required";
  if (!VALORANT_AGENTS.includes(row.agentName as (typeof VALORANT_AGENTS)[number])) errors[`${prefix}-agentName`] = "invalid";
  if (row.valName !== null && (typeof row.valName !== "string" || row.valName.length > 64)) errors[`${prefix}-valName`] = "invalid";

  for (const [field, value] of [
    ["kills", row.kills],
    ["deaths", row.deaths],
    ["assists", row.assists],
    ["acs", row.acs],
    ["adr", row.adr],
    ["firstKills", row.firstKills],
    ["firstDeaths", row.firstDeaths],
  ] as const) {
    const n = Number(value);
    if (value.trim() === "" || !Number.isInteger(n) || n < 0 || n > MAX_NUMBER) errors[`${prefix}-${field}`] = "invalid";
  }

  for (const [field, value] of [
    ["kastPercentage", row.kastPercentage],
    ["headshotPercentage", row.headshotPercentage],
  ] as const) {
    const n = Number(value);
    if (value.trim() === "" || Number.isNaN(n) || n < 0 || n > 100) errors[`${prefix}-${field}`] = "invalid";
  }
}

/** Replaces every `map_player_stats` row for this map (idempotent, mirrors the Fetch pipeline's delete+reinsert convention) with the manually entered scoreboard. Used when no Riot match id exists to Fetch from. */
export async function updateMapPlayerStats(
  game: GameSlug,
  mapId: number,
  playersA: MapPlayerStatInput[],
  playersB: MapPlayerStatInput[],
): Promise<UpdateMapPlayerStatsResult> {
  const { matches } = gameTables(game);
  const { maps, mapPlayerStats } = valorantTablesOf(game);
  const actorUserId = await requireTournamentsActor(game);

  const [map] = await db.select({ id: maps.id, matchId: maps.matchId }).from(maps).where(eq(maps.id, mapId)).limit(1);
  if (!map) return { ok: false, error: "notFound" };

  const [match] = await db.select({ entrantAId: matches.entrantAId, entrantBId: matches.entrantBId }).from(matches).where(eq(matches.id, map.matchId)).limit(1);
  if (!match || match.entrantAId === null || match.entrantBId === null) return { ok: false, error: "entrantsNotSet" };

  const fieldErrors: MapPlayerStatFieldErrors = {};
  playersA.forEach((row, i) => validatePlayerStatRow(row, `a-${i}`, fieldErrors));
  playersB.forEach((row, i) => validatePlayerStatRow(row, `b-${i}`, fieldErrors));
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const toRow = (row: MapPlayerStatInput, entrantId: number) => ({
    mapId,
    entrantId,
    personId: Number(row.personId),
    agentName: row.agentName,
    valName: row.valName?.trim() || null,
    kills: Number(row.kills),
    deaths: Number(row.deaths),
    assists: Number(row.assists),
    acs: Number(row.acs),
    adr: Number(row.adr),
    kastPercentage: row.kastPercentage,
    firstKills: Number(row.firstKills),
    firstDeaths: Number(row.firstDeaths),
    headshotPercentage: row.headshotPercentage,
  });

  const rowsToInsert = [...playersA.map((row) => toRow(row, match.entrantAId!)), ...playersB.map((row) => toRow(row, match.entrantBId!))];

  await db.transaction(async (tx) => {
    await tx.delete(mapPlayerStats).where(eq(mapPlayerStats.mapId, mapId));
    if (rowsToInsert.length > 0) await tx.insert(mapPlayerStats).values(rowsToInsert);
    await logMapChange(tx, {
      game,
      mapId,
      matchId: map.matchId,
      actorUserId,
      description: `Edited scoreboard of map #${mapId} (${rowsToInsert.length} players)`,
      properties: { section: "scoreboard", playerIds: rowsToInsert.map((r) => r.personId) },
    });
  });
  updateTag(matchTag(game, map.matchId));

  return { ok: true };
}

// --- Liquipedia wikicode import --------------------------------------------
// Port of V1's MatchController::importWikicode — paste a {{MapVeto}} +
// {{mapN}} wikicode block, rebuild the veto and sync the maps from it. Unlike
// the plain veto save (deliberately independent from `maps`, cf. above),
// this action DOES sync `maps` (names, Riot match ids, skipped maps), but
// never resets scores or stats already present: only a Fetch does that.

export type ImportWikicodeError =
  "required" | "tooLong" | "missingTeams" | "empty" | "unknownMap" | "duplicateMatchId" | "repeatedMatchId" | "invalidResolution";

/** Outcome of the Riot fetch run for one imported map. `needsStep` leaves the map's data untouched. */
export type ImportMapFetch =
  | { mapId: number; order: number; mapName: string; status: "fetched" }
  | { mapId: number; order: number; mapName: string; status: "needsStep"; reason: FetchMapError["kind"] | "unexpected" };

export type ImportWikicodeResult =
  | { ok: true; linkedNames: number; fetches: ImportMapFetch[] }
  | { ok: false; error: ImportWikicodeError; values?: { matchId: string; maps: string } }
  | { ok: false; error: "liquipediaConflict"; conflicts: LiquipediaImportConflict[] };

export async function importMatchWikicode(
  game: GameSlug,
  matchId: number,
  wikicode: string,
  resolutions: LiquipediaLinkResolutions = {},
): Promise<ImportWikicodeResult> {
  const { matches } = gameTables(game);
  const { maps, matchVetos, mapPlayerStats } = valorantTablesOf(game);
  const actorUserId = await requireTournamentsActor(game);

  const trimmed = wikicode.trim();
  if (!trimmed) return { ok: false, error: "required" };
  if (trimmed.length > WIKICODE_MAX_LENGTH) return { ok: false, error: "tooLong" };

  const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!match) return { ok: false, error: "missingTeams" };
  if (match.entrantAId === null || match.entrantBId === null) return { ok: false, error: "missingTeams" };

  const veto = parseMapVeto(trimmed, VALORANT_MAP_POOL);
  if (!veto.ok) return { ok: false, error: veto.error };

  const teamIdForSlot = (slot: "1" | "2") => (slot === "1" ? match.entrantAId! : match.entrantBId!);
  const playOrder = veto.rows.filter((r) => r.type === "pick" || r.type === "decider");
  const mapInfoByStep = parseMapTemplates(trimmed);

  const repeated = findRepeatedMatchId(mapInfoByStep, playOrder.length);
  if (repeated) return { ok: false, error: "repeatedMatchId", values: { matchId: repeated.matchId, maps: repeated.orders.join(", ") } };

  const apiMatchIds = [...mapInfoByStep.values()].map((info) => info.apiMatchId).filter((id): id is string => id !== null);
  if (apiMatchIds.length > 0) {
    for (const apiMatchId of apiMatchIds) {
      const [conflict] = await db
        .select({ id: maps.id })
        .from(maps)
        .where(and(eq(maps.apiMatchId, apiMatchId), ne(maps.matchId, matchId)))
        .limit(1);
      if (conflict) return { ok: false, error: "duplicateMatchId" };
    }
  }

  const linkPlans = await planLiquipediaLinks(game, trimmed, [match.entrantAId, match.entrantBId]);
  const decision = decideLiquipediaLinks(linkPlans, resolutions);
  if (!decision.ok) return decision;
  const linksToWrite = decision.linksToWrite;

  const fetchOrders: number[] = [];
  await db.transaction(async (tx) => {
    await writeLiquipediaLinks(tx, game, linksToWrite);

    // Sides already set survive a re-import when the same team still plays that map.
    const previousVetos = await tx.select().from(matchVetos).where(eq(matchVetos.matchId, matchId));
    await tx.delete(matchVetos).where(eq(matchVetos.matchId, matchId));
    await tx.insert(matchVetos).values(
      veto.rows.map((row, index) => {
        const entrantId = teamIdForSlot(row.teamSlot);
        const previous = previousVetos.find((p) => p.mapName === row.mapName && p.type === row.type && p.entrantId === entrantId);
        return {
          matchId,
          entrantId,
          mapName: row.mapName,
          type: row.type,
          order: index + 1,
          side: previous?.side ?? null,
          sidePickedByEntrantId: previous?.sidePickedByEntrantId ?? null,
        };
      }),
    );

    // Maps are matched by order: scores, completion and stats already entered
    // (manually or by a Fetch) are kept, only the name and Riot id are synced.
    const existingMaps = await tx.select().from(maps).where(eq(maps.matchId, matchId));
    const statMapIds = new Set(
      existingMaps.length > 0
        ? (
            await tx
              .selectDistinct({ mapId: mapPlayerStats.mapId })
              .from(mapPlayerStats)
              .where(
                inArray(
                  mapPlayerStats.mapId,
                  existingMaps.map((m) => m.id),
                ),
              )
          ).map((r) => r.mapId)
        : [],
    );
    const hasData = (m: (typeof existingMaps)[number]) => m.teamAScore !== null || m.teamBScore !== null || m.isCompleted || statMapIds.has(m.id);

    // Frees the imported Riot ids first so reordered maps don't hit the unique constraint.
    if (apiMatchIds.length > 0) {
      await tx
        .update(maps)
        .set({ apiMatchId: null })
        .where(and(eq(maps.matchId, matchId), inArray(maps.apiMatchId, apiMatchIds)));
    }

    const existingByOrder = new Map(existingMaps.map((m) => [m.order, m]));
    for (const [index, row] of playOrder.entries()) {
      const order = index + 1;
      const info = mapInfoByStep.get(order);
      const existing = existingByOrder.get(order);
      if (existing) {
        const keptApiMatchId = existing.apiMatchId && !apiMatchIds.includes(existing.apiMatchId) ? existing.apiMatchId : null;
        const finalApiMatchId = info?.apiMatchId ?? keptApiMatchId;
        await tx.update(maps).set({ mapName: row.mapName, apiMatchId: finalApiMatchId }).where(eq(maps.id, existing.id));
        // A map already fetched with the same Riot id keeps its data.
        if (finalApiMatchId && !(statMapIds.has(existing.id) && existing.apiMatchId === finalApiMatchId)) fetchOrders.push(order);
        continue;
      }
      if (info?.apiMatchId) fetchOrders.push(order);
      // `finished=skip` (map never played) deliberately diverges from V1's
      // -1/-1 + completed: the map just stays unscored and open.
      await tx.insert(maps).values({
        matchId,
        mapName: row.mapName,
        order,
        apiMatchId: info?.apiMatchId ?? null,
        teamAScore: null,
        teamBScore: null,
        isCompleted: false,
        isForfeit: false,
      });
    }

    const staleMapIds = existingMaps.filter((m) => m.order > playOrder.length && !hasData(m)).map((m) => m.id);
    if (staleMapIds.length > 0) await tx.delete(maps).where(inArray(maps.id, staleMapIds));
    await logActivity(
      {
        game,
        subject: "match",
        subjectId: matchId,
        event: "updated",
        description: `Imported Liquipedia wikicode into match #${matchId}`,
        actorUserId,
        properties: { section: "wikicodeImport", maps: playOrder.length },
      },
      tx,
    );
  });
  updateTag(matchTag(game, matchId));

  const fetches = await fetchImportedMaps(game, matchId, fetchOrders, actorUserId);
  await syncVetoSidesFromRounds(game, matchId, match.entrantAId, match.entrantBId);
  updateTag(matchTag(game, matchId));

  return { ok: true, linkedNames: linksToWrite.length, fetches };
}

/** The Riot team whose round score is the map's team A score, null when the scores are missing, tied or don't match. */
function colorFromMapScore(rosters: TeamColorRoster[], teamAScore: number | null, teamBScore: number | null): "Red" | "Blue" | null {
  if (teamAScore === null || teamBScore === null || teamAScore === teamBScore) return null;
  const red = rosters.find((r) => r.color === "Red")?.score;
  const blue = rosters.find((r) => r.color === "Blue")?.score;
  if (red === teamAScore && blue === teamBScore) return "Red";
  if (blue === teamAScore && red === teamBScore) return "Blue";
  return null;
}

/** Runs the Riot fetch of the given map orders one by one. A fetch asking for an admin step is reported as is, the map keeps its data. */
async function fetchImportedMaps(game: GameSlug, matchId: number, orders: number[], actorUserId: string): Promise<ImportMapFetch[]> {
  const { maps } = valorantTablesOf(game);
  if (orders.length === 0) return [];
  const rows = await db
    .select({ id: maps.id, order: maps.order, mapName: maps.mapName, teamAScore: maps.teamAScore, teamBScore: maps.teamBScore })
    .from(maps)
    .where(and(eq(maps.matchId, matchId), inArray(maps.order, orders)))
    .orderBy(asc(maps.order));

  const outcomes: ImportMapFetch[] = [];
  for (const row of rows) {
    const base = { mapId: row.id, order: row.order, mapName: row.mapName ?? "" };
    try {
      let result = await runFetchMapData(game, row.id);
      // Rosters can't tell the teams apart: the map's own score says which Riot team is entrant A.
      if (!result.ok && result.error.kind === "teamColorAmbiguous") {
        const teamAColor = colorFromMapScore(result.error.rosters, row.teamAScore, row.teamBScore);
        if (teamAColor) result = await runFetchMapData(game, row.id, { teamAColor });
      }
      if (result.ok) {
        await logMapChange(db, { game, mapId: row.id, matchId, actorUserId, description: `Fetched data of map #${row.id}`, properties: { section: "fetch" } });
        outcomes.push({ ...base, status: "fetched" });
      } else {
        outcomes.push({ ...base, status: "needsStep", reason: result.error.kind });
      }
    } catch (err) {
      console.warn("[wikicode-import] fetch failed for map #%s: %s", row.id, err instanceof Error ? err.message : String(err));
      outcomes.push({ ...base, status: "needsStep", reason: "unexpected" });
    }
  }
  return outcomes;
}

/**
 * Fills the veto sides from who attacked first on each map: read from the
 * stored rounds, else from the Riot match matched to the map's scores. The
 * side belongs to the team choosing it (the team that did not pick the map,
 * or the decider's team), as in the veto form.
 */
async function syncVetoSidesFromRounds(game: GameSlug, matchId: number, entrantAId: number, entrantBId: number): Promise<void> {
  const { maps, matchVetos, mapRoundsRaw } = valorantTablesOf(game);
  const mapRows = await db.select({ id: maps.id, order: maps.order }).from(maps).where(eq(maps.matchId, matchId));
  if (mapRows.length === 0) return;
  const firstRounds = await db
    .selectDistinctOn([mapRoundsRaw.mapId], { mapId: mapRoundsRaw.mapId, atkEntrantId: mapRoundsRaw.atkEntrantId })
    .from(mapRoundsRaw)
    .where(
      inArray(
        mapRoundsRaw.mapId,
        mapRows.map((m) => m.id),
      ),
    )
    .orderBy(asc(mapRoundsRaw.mapId), asc(mapRoundsRaw.roundNumber));
  const atkByMapId = new Map(firstRounds.map((r) => [r.mapId, r.atkEntrantId]));

  const vetoRows = await db.select().from(matchVetos).where(eq(matchVetos.matchId, matchId)).orderBy(asc(matchVetos.order));
  const played = vetoRows.filter((v) => v.type === "pick" || v.type === "decider");
  for (const [index, veto] of played.entries()) {
    const map = mapRows.find((m) => m.order === index + 1);
    if (!map) continue;
    let atkEntrantId = atkByMapId.get(map.id) ?? null;
    if (!atkEntrantId) {
      const attacker = await detectStartingAttacker(game, map.id);
      atkEntrantId = attacker === "a" ? entrantAId : attacker === "b" ? entrantBId : null;
    }
    if (!atkEntrantId) continue;
    const picker = veto.type === "decider" ? veto.entrantId : veto.entrantId === entrantAId ? entrantBId : entrantAId;
    await db
      .update(matchVetos)
      .set({ sidePickedByEntrantId: picker, side: picker === atkEntrantId ? "atk" : "def" })
      .where(eq(matchVetos.id, veto.id));
  }
}
