/**
 * GC-Stats - admin-tournament-operations
 *
 * Admin server actions for bulk operations across a tournament's matches,
 * such as bulk-patching the game patch version over a date range or
 * bulk-changing match statuses.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { and, eq, gte, inArray, lt, ne, sql, type SQL } from "drizzle-orm";
import { updateTag } from "next/cache";
import { after } from "next/server";
import { adminDb as db } from "@gc-stats/db/client";
import { PERMISSIONS, gameTables } from "@gc-stats/db";
import { MAX_NUMBER } from "@/lib/admin-validation";
import { requireActorPermission } from "@/lib/rbac";
import { matchTag } from "@/lib/cache-tags";
import { isValidTimezone, parseIsoInstant, zonedInputToIso } from "@/lib/datetime-local";
import { logActivity } from "@/lib/activity-log";
import { gameHasDataDragon, type GameSlug } from "@gc-stats/db/game";
import { ensurePatchCatalog } from "@/lib/data-dragon-client";
import { PATCH_MAX_LENGTH } from "@/lib/admin-validation";

async function requireTournamentsActor(game: GameSlug): Promise<string> {
  const access = await requireActorPermission(PERMISSIONS.tournamentsManage, game);
  return access.userId;
}

async function tournamentContainerIds(game: GameSlug, tournamentId: number, containerId: number | null): Promise<number[] | "notFound"> {
  const { stages, stageContainers } = gameTables(game);
  const rows = await db
    .select({ id: stageContainers.id })
    .from(stageContainers)
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .where(eq(stages.tournamentId, tournamentId));
  const ids = rows.map((r) => r.id);
  if (containerId === null) return ids;
  return ids.includes(containerId) ? [containerId] : "notFound";
}

/** `timeZone` is the admin timezone the from/to days are read in. */
export type BulkPatchInput = { patch: string; containerId: number | null; dateFrom: string; dateTo: string; timeZone: string };
export type BulkPatchField = "patch" | "dateFrom" | "dateTo" | "containerId";
export type BulkPatchFieldErrors = Partial<Record<BulkPatchField, string>>;
export type BulkPatchResult = { ok: true; count: number } | { ok: false; fieldErrors: BulkPatchFieldErrors };

function isValidDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(value).getTime());
}

export async function bulkPatchMatches(game: GameSlug, tournamentId: number, input: BulkPatchInput): Promise<BulkPatchResult> {
  const { matches } = gameTables(game);
  const actorUserId = await requireTournamentsActor(game);

  const fieldErrors: BulkPatchFieldErrors = {};
  const patch = input.patch.trim();
  if (!patch) fieldErrors.patch = "required";
  else if (patch.length > PATCH_MAX_LENGTH) fieldErrors.patch = "tooLong";

  if (input.dateFrom && !isValidDate(input.dateFrom)) fieldErrors.dateFrom = "invalid";
  if (input.dateTo && !isValidDate(input.dateTo)) fieldErrors.dateTo = "invalid";
  if ((input.dateFrom || input.dateTo) && !isValidTimezone(input.timeZone)) fieldErrors.dateFrom = "invalid";
  if (input.dateFrom && input.dateTo && isValidDate(input.dateFrom) && isValidDate(input.dateTo) && input.dateTo < input.dateFrom) {
    fieldErrors.dateTo = "dateRange";
  }

  const containerIds = await tournamentContainerIds(game, tournamentId, input.containerId);
  if (containerIds === "notFound") fieldErrors.containerId = "containerNotFound";

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  if (containerIds === "notFound") throw new Error("unreachable");

  if (containerIds.length === 0) return { ok: true, count: 0 };

  const conditions = [inArray(matches.containerId, containerIds)];
  if (input.dateFrom) {
    const start = dayStart(input.dateFrom, input.timeZone);
    if (!start) return { ok: false, fieldErrors: { dateFrom: "invalid" } };
    conditions.push(gte(matches.scheduledAt, start));
  }
  if (input.dateTo) {
    const end = dayStart(nextDate(input.dateTo), input.timeZone);
    if (!end) return { ok: false, fieldErrors: { dateTo: "invalid" } };
    conditions.push(lt(matches.scheduledAt, end));
  }

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(matches)
      .set({ patch })
      .where(and(...conditions))
      .returning({ id: matches.id });
    if (rows.length > 0) {
      await logActivity(
        {
          game,
          subject: "tournament",
          subjectId: tournamentId,
          event: "updated",
          description: `Set patch "${patch}" on ${rows.length} matches of tournament #${tournamentId}`,
          actorUserId,
          properties: { section: "bulkPatch", patch, matchIds: rows.map((r) => r.id) },
        },
        tx,
      );
    }
    return rows;
  });
  if (gameHasDataDragon(game) && updated.length > 0) after(() => ensurePatchCatalog(patch));

  return { ok: true, count: updated.length };
}

/** First instant of the local day `date` (YYYY-MM-DD) in `timeZone`, null when it cannot be resolved. */
function dayStart(date: string, timeZone: string): Date | null {
  const iso = zonedInputToIso(`${date}T00:00`, timeZone);
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** The calendar day after `date` (YYYY-MM-DD). */
function nextDate(date: string): string {
  return new Date(new Date(`${date}T00:00:00Z`).getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export type BulkCreateInput = { containerId: number | null; count: string; scheduledAt: string; bestOf: string };
export type BulkCreateField = "containerId" | "count" | "scheduledAt" | "bestOf";
export type BulkCreateFieldErrors = Partial<Record<BulkCreateField, string>>;
export type BulkCreateResult = { ok: true; count: number } | { ok: false; fieldErrors: BulkCreateFieldErrors };

export async function bulkCreateMatches(game: GameSlug, tournamentId: number, input: BulkCreateInput): Promise<BulkCreateResult> {
  const { matches } = gameTables(game);
  const actorUserId = await requireTournamentsActor(game);

  const fieldErrors: BulkCreateFieldErrors = {};

  if (input.containerId === null) fieldErrors.containerId = "required";
  else {
    const containerIds = await tournamentContainerIds(game, tournamentId, input.containerId);
    if (containerIds === "notFound") fieldErrors.containerId = "containerNotFound";
  }

  const count = Number(input.count);
  if (!Number.isInteger(count) || count < 1 || count > 100) fieldErrors.count = "countRange";

  const bestOf = Number(input.bestOf);
  if (!Number.isInteger(bestOf) || bestOf < 1 || bestOf > 5) fieldErrors.bestOf = "invalid";

  const scheduledDate = input.scheduledAt ? parseIsoInstant(input.scheduledAt) : null;
  if (!input.scheduledAt) fieldErrors.scheduledAt = "required";
  else if (!scheduledDate) fieldErrors.scheduledAt = "invalid";

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const containerId = input.containerId as number;

  const [maxRoundRow] = await db
    .select({ maxRound: sql<number>`coalesce(max(${matches.round}), 0)::int` })
    .from(matches)
    .where(eq(matches.containerId, containerId));
  const round = (maxRoundRow?.maxRound ?? 0) + 1;

  const rows = Array.from({ length: count }, () => ({
    containerId,
    round,
    bestOf,
    status: "pending" as const,
    scheduledAt: scheduledDate as Date,
  }));

  const created = await db.transaction(async (tx) => {
    const inserted = await tx.insert(matches).values(rows).returning({ id: matches.id });
    await logActivity(
      {
        game,
        subject: "tournament",
        subjectId: tournamentId,
        event: "updated",
        description: `Created ${inserted.length} matches in tournament #${tournamentId}`,
        actorUserId,
        properties: { section: "bulkCreate", containerId, round, matchIds: inserted.map((r) => r.id) },
      },
      tx,
    );
    return inserted;
  });

  return { ok: true, count: created.length };
}

export type BulkDateScope = "round" | "currentDate";
/** `timeZone` is the admin timezone `currentDate` (a day) is read in. */
export type BulkDateInput = {
  containerId: number | null;
  scope: BulkDateScope;
  round: string;
  currentDate: string;
  scheduledAt: string;
  timeZone: string;
};
export type BulkDateField = "containerId" | "scope" | "round" | "currentDate" | "scheduledAt";
export type BulkDateFieldErrors = Partial<Record<BulkDateField, string>>;
export type BulkDateResult = { ok: true; count: number } | { ok: false; fieldErrors: BulkDateFieldErrors };

/**
 * Sets the same date/time on every match of the tournament selected either by
 * round (optionally within one container) or by the day they are currently
 * scheduled on (read in the admin timezone).
 */
export async function bulkSetMatchDates(game: GameSlug, tournamentId: number, input: BulkDateInput): Promise<BulkDateResult> {
  const { matches } = gameTables(game);
  const actorUserId = await requireTournamentsActor(game);

  const fieldErrors: BulkDateFieldErrors = {};

  const containerIds = await tournamentContainerIds(game, tournamentId, input.containerId);
  if (containerIds === "notFound") fieldErrors.containerId = "containerNotFound";

  const conditions: SQL[] = [];
  if (input.scope === "round") {
    const round = Number(input.round);
    if (!input.round) fieldErrors.round = "required";
    else if (!Number.isInteger(round) || round < 1 || round > MAX_NUMBER) fieldErrors.round = "invalid";
    else conditions.push(eq(matches.round, round));
  } else if (input.scope === "currentDate") {
    if (!input.currentDate) fieldErrors.currentDate = "required";
    else if (!isValidDate(input.currentDate) || !isValidTimezone(input.timeZone)) fieldErrors.currentDate = "invalid";
    else {
      const start = dayStart(input.currentDate, input.timeZone);
      const end = dayStart(nextDate(input.currentDate), input.timeZone);
      if (!start || !end) fieldErrors.currentDate = "invalid";
      else conditions.push(gte(matches.scheduledAt, start), lt(matches.scheduledAt, end));
    }
  } else {
    fieldErrors.scope = "invalid";
  }

  const scheduledDate = input.scheduledAt ? parseIsoInstant(input.scheduledAt) : null;
  if (!input.scheduledAt) fieldErrors.scheduledAt = "required";
  else if (!scheduledDate) fieldErrors.scheduledAt = "invalid";

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  if (containerIds === "notFound" || !scheduledDate) throw new Error("unreachable");
  if (containerIds.length === 0) return { ok: true, count: 0 };

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(matches)
      .set({ scheduledAt: scheduledDate })
      .where(and(inArray(matches.containerId, containerIds), ...conditions))
      .returning({ id: matches.id });
    if (rows.length > 0) {
      await logActivity(
        {
          game,
          subject: "tournament",
          subjectId: tournamentId,
          event: "updated",
          description: `Set date ${scheduledDate.toISOString()} on ${rows.length} matches of tournament #${tournamentId}`,
          actorUserId,
          properties: { section: "bulkDate", scope: input.scope, scheduledAt: scheduledDate.toISOString(), matchIds: rows.map((r) => r.id) },
        },
        tx,
      );
    }
    return rows;
  });
  for (const r of updated) updateTag(matchTag(game, r.id));

  return { ok: true, count: updated.length };
}

export type MatchStatus = "pending" | "live" | "completed";
export type BulkStatusResult = { ok: true; updated: number; skippedNoResult: number } | { ok: false; error: "invalidStatus" | "noMatches" | "matchNotFound" };

/**
 * Sets the status of a hand-picked set of matches (selected client-side
 * from the filtered/sorted list on the operations page). Status flag only:
 * no resolveMatch, no bracket propagation, no group bookkeeping — meant for
 * fixing up historical/imported data, not for playing a live bracket.
 * "completed" is only applied to matches that already carry a winner — a
 * completed match without a result would break standings/stats — the
 * others are skipped and counted.
 */
export async function bulkSetMatchStatus(game: GameSlug, tournamentId: number, matchIds: number[], status: MatchStatus): Promise<BulkStatusResult> {
  const { matches } = gameTables(game);
  const actorUserId = await requireTournamentsActor(game);

  if (status !== "pending" && status !== "live" && status !== "completed") return { ok: false, error: "invalidStatus" };
  const ids = [...new Set(matchIds)].filter((id) => Number.isInteger(id));
  if (ids.length === 0) return { ok: false, error: "noMatches" };

  const containerIds = await tournamentContainerIds(game, tournamentId, null);
  if (containerIds === "notFound" || containerIds.length === 0) return { ok: false, error: "matchNotFound" };

  const rows = await db
    .select({ id: matches.id, winnerId: matches.winnerId })
    .from(matches)
    .where(and(inArray(matches.id, ids), inArray(matches.containerId, containerIds)));
  if (rows.length !== ids.length) return { ok: false, error: "matchNotFound" };

  const eligible = status === "completed" ? rows.filter((r) => r.winnerId !== null) : rows;
  const skippedNoResult = rows.length - eligible.length;
  if (eligible.length === 0) return { ok: true, updated: 0, skippedNoResult };

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(matches)
      .set({ status })
      .where(
        and(
          inArray(
            matches.id,
            eligible.map((r) => r.id),
          ),
          ne(matches.status, status),
        ),
      )
      .returning({ id: matches.id });
    if (rows.length > 0) {
      await logActivity(
        {
          game,
          subject: "tournament",
          subjectId: tournamentId,
          event: "updated",
          description: `Set status "${status}" on ${rows.length} matches of tournament #${tournamentId}`,
          actorUserId,
          properties: { section: "bulkStatus", status, matchIds: rows.map((r) => r.id) },
        },
        tx,
      );
    }
    return rows;
  });
  for (const r of updated) updateTag(matchTag(game, r.id));

  return { ok: true, updated: updated.length, skippedNoResult };
}
