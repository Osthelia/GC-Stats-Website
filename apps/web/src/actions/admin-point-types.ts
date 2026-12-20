/**
 * GC-Stats - admin-point-types
 *
 * Admin server actions managing point types (ranking systems with a
 * validity date range) used to score tournament placements.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { and, asc, desc, eq, gte, isNull, lte, ne } from "drizzle-orm";
import { deleteLogoFiles } from "@gc-stats/storage";
import { adminDb as db } from "@gc-stats/db/client";
import { PERMISSIONS, gameTables, logos } from "@gc-stats/db";
import { requireActorPermission } from "@/lib/rbac";
import { logoGameClause } from "@/lib/admin-logos";
import type { GameSlug } from "@gc-stats/db/game";

async function requirePointTypesActor(game: GameSlug): Promise<void> {
  // Re-checked here, not just relied on from the /admin layout guard — a
  // server action is reachable as its own POST endpoint regardless of which
  // page rendered the form that calls it.
  await requireActorPermission(PERMISSIONS.pointTypesManage, game);
}

export type PointTypeField = "name" | "startDate" | "endDate";
export type PointTypeFieldErrors = Partial<Record<PointTypeField, string>>;
export type PointTypeResult = { ok: true; id: number } | { ok: false; fieldErrors: PointTypeFieldErrors };

export type PointTypeInput = {
  name: string;
  startDate: string;
  endDate: string;
};

function isValidDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(value).getTime());
}

async function validatePointType(game: GameSlug, input: PointTypeInput, excludeId?: number): Promise<PointTypeFieldErrors> {
  const { pointTypes } = gameTables(game);
  const fieldErrors: PointTypeFieldErrors = {};

  const name = input.name.trim();
  if (!name) fieldErrors.name = "required";
  else if (name.length > 100) fieldErrors.name = "tooLong";

  if (!input.startDate) fieldErrors.startDate = "required";
  else if (!isValidDate(input.startDate)) fieldErrors.startDate = "invalid";

  if (!input.endDate) fieldErrors.endDate = "required";
  else if (!isValidDate(input.endDate)) fieldErrors.endDate = "invalid";

  if (!fieldErrors.startDate && !fieldErrors.endDate && input.endDate < input.startDate) {
    fieldErrors.endDate = "beforeStart";
  }

  // Same name across separate years is the documented, intended shape (e.g.
  // "Cash Cup Points" has one row per year) — only reject a genuine overlap:
  // same name AND an overlapping date range, which would make resolving
  // "the Cash Cup Points row for this date" ambiguous.
  if (name && !fieldErrors.name && !fieldErrors.startDate && !fieldErrors.endDate) {
    const conditions = [eq(pointTypes.name, name), lte(pointTypes.startDate, input.endDate), gte(pointTypes.endDate, input.startDate)];
    if (excludeId !== undefined) conditions.push(ne(pointTypes.id, excludeId));
    const [existing] = await db
      .select({ id: pointTypes.id })
      .from(pointTypes)
      .where(and(...conditions))
      .limit(1);
    if (existing) fieldErrors.startDate = "overlapping";
  }

  return fieldErrors;
}

export async function createPointType(game: GameSlug, input: PointTypeInput): Promise<PointTypeResult> {
  const { pointTypes } = gameTables(game);
  await requirePointTypesActor(game);

  const fieldErrors = await validatePointType(game, input);
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const [created] = await db
    .insert(pointTypes)
    .values({ name: input.name.trim(), startDate: input.startDate, endDate: input.endDate })
    .returning({ id: pointTypes.id });
  if (!created) throw new Error("Insert returned no row");

  return { ok: true, id: created.id };
}

export async function updatePointType(game: GameSlug, id: number, input: PointTypeInput): Promise<PointTypeResult> {
  const { pointTypes } = gameTables(game);
  await requirePointTypesActor(game);

  const [existingRow] = await db.select({ id: pointTypes.id }).from(pointTypes).where(eq(pointTypes.id, id)).limit(1);
  if (!existingRow) return { ok: false, fieldErrors: { name: "notFound" } };

  const fieldErrors = await validatePointType(game, input, id);
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  await db.update(pointTypes).set({ name: input.name.trim(), startDate: input.startDate, endDate: input.endDate }).where(eq(pointTypes.id, id));

  return { ok: true, id };
}

export type DeletePointTypeResult = { ok: true } | { ok: false; error: "notFound" };

export async function deletePointType(game: GameSlug, id: number): Promise<DeletePointTypeResult> {
  const { pointTypes } = gameTables(game);
  await requirePointTypesActor(game);

  const [existing] = await db.select({ id: pointTypes.id }).from(pointTypes).where(eq(pointTypes.id, id)).limit(1);
  if (!existing) return { ok: false, error: "notFound" };

  const logoRows = await db
    .select({ id: logos.id })
    .from(logos)
    .where(and(eq(logos.entityType, "point-type"), eq(logos.entityId, id), logoGameClause("point-type", game)));
  await db.transaction(async (tx) => {
    if (logoRows.length > 0) await tx.delete(logos).where(and(eq(logos.entityType, "point-type"), eq(logos.entityId, id), logoGameClause("point-type", game)));
    await tx.delete(pointTypes).where(eq(pointTypes.id, id));
  });
  await Promise.all(logoRows.map((l) => deleteLogoFiles("point-type", l.id).catch(() => {})));
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Manual adjustments: a signed amount added to (or removed from) a team, with a public reason, a date and a free
// text category naming the ranking column it is shown in.
// ---------------------------------------------------------------------------

export type PointAdjustmentField = "teamId" | "points" | "reason" | "category" | "awardedAt";
export type PointAdjustmentFieldErrors = Partial<Record<PointAdjustmentField, string>>;
export type PointAdjustmentResult = { ok: true } | { ok: false; fieldErrors: PointAdjustmentFieldErrors };

export type PointAdjustmentInput = {
  teamId: number | null;
  /** Signed: positive adds points, negative removes them. */
  points: number | null;
  reason: string;
  category: string;
  awardedAt: string;
};

export type PointAdjustmentRow = {
  id: number;
  teamId: number;
  teamName: string;
  points: number;
  reason: string;
  category: string;
  awardedAt: string;
};

async function validatePointAdjustment(game: GameSlug, input: PointAdjustmentInput): Promise<PointAdjustmentFieldErrors> {
  const { teams } = gameTables(game);
  const fieldErrors: PointAdjustmentFieldErrors = {};

  if (input.teamId === null || !Number.isInteger(input.teamId)) fieldErrors.teamId = "required";
  else {
    const [team] = await db.select({ id: teams.id }).from(teams).where(eq(teams.id, input.teamId)).limit(1);
    if (!team) fieldErrors.teamId = "teamNotFound";
  }

  if (input.points === null || typeof input.points !== "number" || Number.isNaN(input.points)) fieldErrors.points = "required";
  else if (!Number.isInteger(input.points)) fieldErrors.points = "notInteger";
  else if (input.points === 0) fieldErrors.points = "zero";
  else if (Math.abs(input.points) > 1_000_000) fieldErrors.points = "tooLarge";

  const reason = input.reason.trim();
  if (!reason) fieldErrors.reason = "required";
  else if (reason.length > 300) fieldErrors.reason = "tooLong";

  const category = input.category.trim();
  if (!category) fieldErrors.category = "required";
  else if (category.length > 50) fieldErrors.category = "tooLong";

  if (!input.awardedAt) fieldErrors.awardedAt = "required";
  else if (!isValidDate(input.awardedAt)) fieldErrors.awardedAt = "invalid";

  return fieldErrors;
}

export async function listPointAdjustments(game: GameSlug, pointTypeId: number): Promise<PointAdjustmentRow[]> {
  const { pointEntries, teams } = gameTables(game);
  await requireActorPermission(PERMISSIONS.pointTypesView, game);

  const rows = await db
    .select({
      id: pointEntries.id,
      teamId: pointEntries.teamId,
      teamName: teams.name,
      points: pointEntries.amount,
      reason: pointEntries.reason,
      category: pointEntries.category,
      awardedAt: pointEntries.awardedAt,
    })
    .from(pointEntries)
    .innerJoin(teams, eq(teams.id, pointEntries.teamId))
    .where(and(eq(pointEntries.pointTypeId, pointTypeId), isNull(pointEntries.qualificationResultId)))
    .orderBy(desc(pointEntries.awardedAt), asc(pointEntries.id));
  return rows.map((r) => ({ ...r, reason: r.reason ?? "" }));
}

export async function createPointAdjustment(game: GameSlug, pointTypeId: number, input: PointAdjustmentInput): Promise<PointAdjustmentResult> {
  const { pointTypes, pointEntries } = gameTables(game);
  await requirePointTypesActor(game);

  const [pointType] = await db.select({ id: pointTypes.id }).from(pointTypes).where(eq(pointTypes.id, pointTypeId)).limit(1);
  if (!pointType) throw new Error("Point type not found");

  const fieldErrors = await validatePointAdjustment(game, input);
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  await db.insert(pointEntries).values({
    teamId: input.teamId!,
    pointTypeId,
    amount: input.points!,
    reason: input.reason.trim(),
    category: input.category.trim(),
    awardedAt: input.awardedAt,
  });
  return { ok: true };
}

export async function updatePointAdjustment(game: GameSlug, id: number, input: PointAdjustmentInput): Promise<PointAdjustmentResult> {
  const { pointEntries } = gameTables(game);
  await requirePointTypesActor(game);

  const [existing] = await db
    .select({ id: pointEntries.id })
    .from(pointEntries)
    .where(and(eq(pointEntries.id, id), isNull(pointEntries.qualificationResultId)))
    .limit(1);
  if (!existing) return { ok: false, fieldErrors: { reason: "notFound" } };

  const fieldErrors = await validatePointAdjustment(game, input);
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  await db
    .update(pointEntries)
    .set({ teamId: input.teamId!, amount: input.points!, reason: input.reason.trim(), category: input.category.trim(), awardedAt: input.awardedAt })
    .where(eq(pointEntries.id, id));
  return { ok: true };
}

export async function deletePointAdjustment(game: GameSlug, id: number): Promise<DeletePointTypeResult> {
  const { pointEntries } = gameTables(game);
  await requirePointTypesActor(game);

  const deleted = await db
    .delete(pointEntries)
    .where(and(eq(pointEntries.id, id), isNull(pointEntries.qualificationResultId)))
    .returning({ id: pointEntries.id });
  return deleted.length > 0 ? { ok: true } : { ok: false, error: "notFound" };
}
