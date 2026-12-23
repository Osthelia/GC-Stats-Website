/**
 * GC-Stats - admin-stages
 *
 * Admin server actions for tournament stages: create/edit name, sequence
 * order, status, dates and Liquipedia link.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { MAX_NUMBER } from "@/lib/admin-validation";
import { and, eq, inArray } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { PERMISSIONS, gameTables } from "@gc-stats/db";
import { requireActorPermission } from "@/lib/rbac";
import { isStageStatus, type StageStatus } from "@/lib/stage-status";
import type { GameSlug } from "@gc-stats/db/game";

async function requireTournamentsActor(game: GameSlug): Promise<void> {
  await requireActorPermission(PERMISSIONS.tournamentsManage, game);
}

export type StageField = "name" | "sequenceOrder" | "status" | "startDate" | "endDate" | "liquipediaLink" | "matchWinPoints";
export type StageFieldErrors = Partial<Record<StageField, string>>;
export type StageResult = { ok: true; id: number } | { ok: false; fieldErrors: StageFieldErrors };

export type StageInput = {
  name: string;
  sequenceOrder: number;
  status: StageStatus;
  startDate: string | null;
  endDate: string | null;
  liquipediaLink: string;
  matchWinPoints: number | null;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function validateStage(input: StageInput): StageFieldErrors {
  const fieldErrors: StageFieldErrors = {};
  const name = input.name.trim();
  if (!name) fieldErrors.name = "required";
  else if (name.length > 255) fieldErrors.name = "tooLong";
  if (!Number.isInteger(input.sequenceOrder) || input.sequenceOrder < 1 || input.sequenceOrder > MAX_NUMBER) fieldErrors.sequenceOrder = "invalid";
  if (!isStageStatus(input.status)) fieldErrors.status = "invalid";

  if (input.startDate !== null && !DATE_RE.test(input.startDate)) fieldErrors.startDate = "invalid";
  if (input.endDate !== null && !DATE_RE.test(input.endDate)) fieldErrors.endDate = "invalid";
  if (!fieldErrors.startDate && !fieldErrors.endDate && input.startDate !== null && input.endDate !== null && input.endDate < input.startDate) {
    fieldErrors.endDate = "endBeforeStart";
  }

  if (input.matchWinPoints === null || input.matchWinPoints === undefined) fieldErrors.matchWinPoints = "required";
  else if (!Number.isInteger(input.matchWinPoints) || input.matchWinPoints < 0 || input.matchWinPoints > 100000) fieldErrors.matchWinPoints = "invalid";

  const liquipediaLink = input.liquipediaLink.trim();
  if (liquipediaLink && !isValidUrl(liquipediaLink)) fieldErrors.liquipediaLink = "invalid";

  return fieldErrors;
}

export async function createStage(game: GameSlug, tournamentId: number, input: StageInput): Promise<StageResult> {
  const { stages, tournaments } = gameTables(game);
  await requireTournamentsActor(game);

  const [tournament] = await db.select({ id: tournaments.id }).from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1);
  if (!tournament) return { ok: false, fieldErrors: { name: "tournamentNotFound" } };

  const fieldErrors = validateStage(input);
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const [created] = await db
    .insert(stages)
    .values({
      tournamentId,
      name: input.name.trim(),
      sequenceOrder: input.sequenceOrder,
      status: input.status,
      startDate: input.startDate,
      endDate: input.endDate,
      liquipediaLink: input.liquipediaLink.trim() || null,
      matchWinPoints: input.matchWinPoints ?? 0,
    })
    .returning({ id: stages.id });
  if (!created) throw new Error("Insert returned no row");

  return { ok: true, id: created.id };
}

export async function updateStage(game: GameSlug, id: number, tournamentId: number, input: StageInput): Promise<StageResult> {
  const { stages } = gameTables(game);
  await requireTournamentsActor(game);

  const [existingRow] = await db
    .select({ id: stages.id })
    .from(stages)
    .where(and(eq(stages.id, id), eq(stages.tournamentId, tournamentId)))
    .limit(1);
  if (!existingRow) return { ok: false, fieldErrors: { name: "notFound" } };

  const fieldErrors = validateStage(input);
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  await db
    .update(stages)
    .set({
      name: input.name.trim(),
      sequenceOrder: input.sequenceOrder,
      status: input.status,
      startDate: input.startDate,
      endDate: input.endDate,
      liquipediaLink: input.liquipediaLink.trim() || null,
      matchWinPoints: input.matchWinPoints ?? 0,
    })
    .where(eq(stages.id, id));
  return { ok: true, id };
}

export type ToggleStageActiveResult = { ok: true; active: boolean } | { ok: false; error: "notFound" };

/** Public-visibility toggle only (mirrors tournaments.active) — never gates admin editing, cf. SUIVI.md. */
export async function toggleStageActive(game: GameSlug, id: number): Promise<ToggleStageActiveResult> {
  const { stages } = gameTables(game);
  await requireTournamentsActor(game);

  const [existing] = await db.select({ id: stages.id, active: stages.active }).from(stages).where(eq(stages.id, id)).limit(1);
  if (!existing) return { ok: false, error: "notFound" };

  const active = !existing.active;
  await db.update(stages).set({ active }).where(eq(stages.id, id));

  return { ok: true, active };
}

export type DeleteStageResult = { ok: true } | { ok: false; error: "notFound" | "hasPlayedMatches" };

/** Without `force`, refuses when a match of the stage is live or completed. With it, the stage goes with every
 *  match, map and stat row underneath. */
export async function deleteStage(game: GameSlug, id: number, tournamentId: number, force: boolean): Promise<DeleteStageResult> {
  const { stages, stageContainers, matches } = gameTables(game);
  await requireTournamentsActor(game);

  if (typeof force !== "boolean") return { ok: false, error: "notFound" };

  const [existing] = await db
    .select({ id: stages.id })
    .from(stages)
    .where(and(eq(stages.id, id), eq(stages.tournamentId, tournamentId)))
    .limit(1);
  if (!existing) return { ok: false, error: "notFound" };

  if (!force) {
    const [played] = await db
      .select({ id: matches.id })
      .from(matches)
      .innerJoin(stageContainers, eq(stageContainers.id, matches.containerId))
      .where(and(eq(stageContainers.stageId, id), inArray(matches.status, ["live", "completed"])))
      .limit(1);
    if (played) return { ok: false, error: "hasPlayedMatches" };
  }

  await db.delete(stages).where(eq(stages.id, id));
  return { ok: true };
}
