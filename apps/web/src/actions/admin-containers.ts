/**
 * GC-Stats - admin-containers
 *
 * Admin server actions for stage containers (brackets and groups) inside a
 * tournament stage: creation, ordering, type/format changes and
 * point/qualification settings.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { MAX_NUMBER } from "@/lib/admin-validation";
import { and, eq, inArray, or } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { PERMISSIONS, gameTables } from "@gc-stats/db";
import { rebuildGroupEntriesFromMatches, recomputeAndStoreBuchholz } from "@/lib/bracket/group-progression";
import { requireActorPermission } from "@/lib/rbac";
import { containerOrderBy, nextContainerDisplayOrder } from "@/lib/bracket/container-order";
import { isStageStatus, type StageStatus } from "@/lib/stage-status";
import { type GameSlug } from "@gc-stats/db/game";
import { checkMove, placeAmongSiblings, subtreeOf, type TreeRow } from "@osthelia/bracket-engine";
import { MAX_POINTS, POINTS_FIELDS, allowedTiebreakers, byeWeightOf, isByeWeight, type GroupMatchScope, type PointsField } from "@/lib/bracket/config-types";

async function requireTournamentsActor(game: GameSlug): Promise<void> {
  await requireActorPermission(PERMISSIONS.tournamentsManage, game);
}

export type ContainerField =
  | "name"
  | "parentId"
  | "status"
  | "containerType"
  | "qualifyAtWins"
  | "eliminateAtLosses"
  | "maxRounds"
  | "matchScope"
  | "tiebreakers"
  | "tiebreakerReset"
  | "byeWeight"
  | "riotClient"
  | `points.${PointsField}`;
export type ContainerFieldErrors = Partial<Record<ContainerField, string>>;
export type ContainerResult = { ok: true; id: number } | { ok: false; fieldErrors: ContainerFieldErrors };

/** Null turns the points off, a null value inside is a field left empty. */
export type PointsInput = Record<PointsField, number | null> | null;

export type ContainerInput =
  | { name: string; status: StageStatus; containerType: "bracket"; parentId: number | null }
  | {
      name: string;
      status: StageStatus;
      containerType: "group";
      parentId: number | null;
      groupFormat: "swiss" | "round_robin";
      // Round robin only, which matches the table counts. Missing means the group's own.
      matchScope?: GroupMatchScope;
      qualifyAtWins: number | null;
      eliminateAtLosses: number | null;
      maxRounds: number | null;
      // Ordered, applied after the match record
      tiebreakers: string[];
      pointsConfig: PointsInput;
      // Teams still tied after the tiebreakers share their rank on the table.
      sharedRanks?: boolean;
      // The tiebreaker order restarts from the first one for the teams still tied. Missing means on.
      tiebreakerReset?: boolean;
      // Swiss only, sent when a Buchholz tiebreaker is used: a bye's worth as an opponent's score, 0 to 1. Missing means 1.
      byeWeight?: number | null;
    };

function validateContainer(game: GameSlug, input: ContainerInput): ContainerFieldErrors {
  const fieldErrors: ContainerFieldErrors = {};
  const name = input.name.trim();
  if (!name) fieldErrors.name = "required";
  else if (name.length > 255) fieldErrors.name = "tooLong";
  if (!isStageStatus(input.status)) fieldErrors.status = "invalid";

  if (input.containerType === "group") {
    if (input.groupFormat === "swiss") {
      if (input.qualifyAtWins !== null && (!Number.isInteger(input.qualifyAtWins) || input.qualifyAtWins < 1 || input.qualifyAtWins > MAX_NUMBER))
        fieldErrors.qualifyAtWins = "invalid";
      if (
        input.eliminateAtLosses !== null &&
        (!Number.isInteger(input.eliminateAtLosses) || input.eliminateAtLosses < 1 || input.eliminateAtLosses > MAX_NUMBER)
      )
        fieldErrors.eliminateAtLosses = "invalid";
      if (!Number.isInteger(input.maxRounds) || (input.maxRounds ?? 0) < 1 || (input.maxRounds ?? 0) > MAX_NUMBER) fieldErrors.maxRounds = "invalid";
      if (input.byeWeight !== undefined && !isByeWeight(input.byeWeight)) fieldErrors.byeWeight = "invalid";
    }
    // Swiss pairs inside one container and keeps per-container counters, so only round robin can count the whole stage.
    if (input.matchScope === "stage" && input.groupFormat !== "round_robin") fieldErrors.matchScope = "roundRobinOnly";
    else if (input.matchScope !== undefined && input.matchScope !== "container" && input.matchScope !== "stage") fieldErrors.matchScope = "invalid";
    const allowed: readonly string[] = allowedTiebreakers(game, input.groupFormat === "swiss" ? "swiss" : "round_robin");
    const tiebreakers: unknown = input.tiebreakers;
    if (!Array.isArray(tiebreakers) || tiebreakers.some((tb) => !allowed.includes(tb)) || new Set(tiebreakers).size !== tiebreakers.length) {
      fieldErrors.tiebreakers = "tiebreakersInvalid";
    }
    if (input.tiebreakerReset !== undefined && typeof input.tiebreakerReset !== "boolean") fieldErrors.tiebreakerReset = "invalid";
    if (input.pointsConfig !== null) {
      for (const field of POINTS_FIELDS) {
        const value: unknown = input.pointsConfig?.[field] ?? null;
        if (value === null) fieldErrors[`points.${field}`] = "required";
        else if (typeof value !== "number" || !Number.isInteger(value) || Math.abs(value) > MAX_POINTS) fieldErrors[`points.${field}`] = "pointsValue";
      }
    }
  }

  return fieldErrors;
}

function buildConfig(input: ContainerInput): Record<string, unknown> {
  if (input.containerType === "bracket") return {};
  const { tiebreakers } = input;
  const pointsConfig = input.pointsConfig && Object.fromEntries(POINTS_FIELDS.map((f) => [f, input.pointsConfig![f]]));
  const sharedRanks = input.sharedRanks === true;
  const tiebreakerReset = input.tiebreakerReset !== false;
  if (input.groupFormat === "round_robin") {
    return { type: "round_robin", matchScope: input.matchScope ?? "container", tiebreakers, pointsConfig, sharedRanks, tiebreakerReset };
  }
  return {
    type: "swiss",
    matchScope: "container",
    qualifyAtWins: input.qualifyAtWins,
    eliminateAtLosses: input.eliminateAtLosses,
    // Validated above, so never null here; the fallback matches parseGroupConfig's default and narrows the type.
    maxRounds: input.maxRounds ?? 5,
    roundFormat: {},
    tiebreakers,
    pointsConfig,
    sharedRanks,
    tiebreakerReset,
    byeWeight: input.byeWeight ?? 1,
  };
}

/** Rows of a stage in the shape the set tree helpers read. */
async function loadTreeRows(game: GameSlug, stageId: number): Promise<(TreeRow<number> & { name: string })[]> {
  const { stageContainers } = gameTables(game);
  const rows = await db
    .select({
      id: stageContainers.id,
      parentId: stageContainers.parentId,
      containerType: stageContainers.containerType,
      status: stageContainers.status,
      name: stageContainers.name,
    })
    .from(stageContainers)
    .where(eq(stageContainers.stageId, stageId))
    .orderBy(...containerOrderBy(game));
  return rows.map((r) => ({ id: r.id, parentId: r.parentId, isSet: r.containerType === "set", status: r.status, name: r.name }));
}

function validateSetName(name: string): ContainerFieldErrors {
  const trimmed = name.trim();
  if (!trimmed) return { name: "required" };
  if (trimmed.length > 255) return { name: "tooLong" };
  return {};
}

/** A set groups containers under one name. `parentId` nests it in another set of the same stage. */
export async function createContainerSet(game: GameSlug, stageId: number, input: { name: string; parentId: number | null }): Promise<ContainerResult> {
  await requireTournamentsActor(game);
  const { stageContainers, stages } = gameTables(game);

  const [stage] = await db.select({ id: stages.id }).from(stages).where(eq(stages.id, stageId)).limit(1);
  if (!stage) return { ok: false, fieldErrors: { name: "stageNotFound" } };

  const fieldErrors = validateSetName(input.name);
  if (input.parentId !== null) {
    const parent = (await loadTreeRows(game, stageId)).find((r) => r.id === input.parentId);
    if (!parent || !parent.isSet) fieldErrors.parentId = "invalid";
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const [created] = await db
    .insert(stageContainers)
    .values({
      stageId,
      name: input.name.trim(),
      status: "pending",
      containerType: "set",
      parentId: input.parentId,
      config: {},
      displayOrder: nextContainerDisplayOrder(game, stageId),
    })
    .returning({ id: stageContainers.id });
  if (!created) throw new Error("Insert returned no row");
  return { ok: true, id: created.id };
}

export async function updateContainerSet(
  game: GameSlug,
  id: number,
  stageId: number,
  input: { name: string; riotClient: string | null },
): Promise<ContainerResult> {
  await requireTournamentsActor(game);
  const { stageContainers } = gameTables(game);

  const [existing] = await db
    .select({ id: stageContainers.id })
    .from(stageContainers)
    .where(and(eq(stageContainers.id, id), eq(stageContainers.stageId, stageId), eq(stageContainers.containerType, "set")))
    .limit(1);
  if (!existing) return { ok: false, fieldErrors: { name: "notFound" } };

  const fieldErrors = validateSetName(input.name);
  const requestedClient = input.riotClient ?? null;
  const riotClient = requestedClient === "esports" || requestedClient === "region" ? requestedClient : null;
  if (requestedClient !== riotClient) fieldErrors.riotClient = "invalid";
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  await db.update(stageContainers).set({ name: input.name.trim(), riotClient }).where(eq(stageContainers.id, id));
  return { ok: true, id };
}

export type MoveToSetResult = { ok: true } | { ok: false; error: "notFound" | "invalid" | "parentInvalid" };

/** Moves a container into a set (or back to the root of its stage with a null parent), last among its new siblings unless an index is given. */
export async function moveContainerToSet(game: GameSlug, id: number, stageId: number, parentId: number | null, index?: number): Promise<MoveToSetResult> {
  await requireTournamentsActor(game);
  const { stageContainers } = gameTables(game);

  if (!Number.isInteger(id) || !Number.isInteger(stageId) || (parentId !== null && !Number.isInteger(parentId))) return { ok: false, error: "invalid" };
  if (index !== undefined && (!Number.isInteger(index) || index < 0)) return { ok: false, error: "invalid" };

  const rows = await loadTreeRows(game, stageId);
  const check = checkMove(rows, id, parentId);
  if (check !== "ok") return { ok: false, error: check };

  const ordered = placeAmongSiblings(rows, id, parentId, index);
  await db.transaction(async (tx) => {
    for (const [position, containerId] of ordered.entries()) {
      await tx
        .update(stageContainers)
        .set({ displayOrder: position + 1, ...(containerId === id ? { parentId } : {}) })
        .where(eq(stageContainers.id, containerId));
    }
  });
  return { ok: true };
}

export async function createContainer(game: GameSlug, stageId: number, input: ContainerInput): Promise<ContainerResult> {
  const { stageContainers, stages } = gameTables(game);
  await requireTournamentsActor(game);

  const [stage] = await db.select({ id: stages.id, tournamentId: stages.tournamentId }).from(stages).where(eq(stages.id, stageId)).limit(1);
  if (!stage) return { ok: false, fieldErrors: { name: "stageNotFound" } };

  const fieldErrors = validateContainer(game, input);
  if (input.parentId !== null) {
    const parent = (await loadTreeRows(game, stageId)).find((r) => r.id === input.parentId);
    if (!parent || !parent.isSet) fieldErrors.parentId = "invalid";
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const [created] = await db
    .insert(stageContainers)
    .values({
      stageId,
      name: input.name.trim(),
      status: input.status,
      containerType: input.containerType,
      parentId: input.parentId,
      config: buildConfig(input),
      displayOrder: nextContainerDisplayOrder(game, stageId),
    })
    .returning({ id: stageContainers.id });
  if (!created) throw new Error("Insert returned no row");

  return { ok: true, id: created.id };
}

/**
 * Never regenerates matches, works regardless of whether the container
 * already has matches. `containerType`/`groupFormat` can be changed
 * (historically-migrated containers often landed as brackets while they
 * were really Swiss/round robin): converting bracket -> group drops the
 * bracket edges touching its matches (a group has no lineage) and rebuilds
 * `group_entries` from those matches; group -> bracket drops the now
 * unused `group_entries`. The `legacyImportTarget` flag is preserved.
 */
export async function updateContainer(game: GameSlug, id: number, stageId: number, input: ContainerInput): Promise<ContainerResult> {
  const { stageContainers, groupEntries, matches, bracketEdges } = gameTables(game);
  await requireTournamentsActor(game);

  const [existing] = await db
    .select({ id: stageContainers.id, containerType: stageContainers.containerType, config: stageContainers.config })
    .from(stageContainers)
    .where(and(eq(stageContainers.id, id), eq(stageContainers.stageId, stageId)))
    .limit(1);
  if (!existing) return { ok: false, fieldErrors: { name: "notFound" } };

  const fieldErrors = validateContainer(game, input);
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const legacyImportTarget = (existing.config as { legacyImportTarget?: boolean } | null)?.legacyImportTarget === true;
  const config = legacyImportTarget ? { ...buildConfig(input), legacyImportTarget: true } : buildConfig(input);

  await db.transaction(async (tx) => {
    await tx
      .update(stageContainers)
      .set({ name: input.name.trim(), status: input.status, containerType: input.containerType, config })
      .where(eq(stageContainers.id, id));
    if (existing.containerType === input.containerType) {
      // The stored Buchholz was worked out with the old bye weight.
      if (input.containerType === "group" && byeWeightOf(existing.config) !== byeWeightOf(config)) await recomputeAndStoreBuchholz(game, tx, id);
      return;
    }

    if (input.containerType === "group") {
      const containerMatchIds = tx.select({ id: matches.id }).from(matches).where(eq(matches.containerId, id));
      await tx.delete(bracketEdges).where(or(inArray(bracketEdges.fromMatchId, containerMatchIds), inArray(bracketEdges.toMatchId, containerMatchIds)));
      await rebuildGroupEntriesFromMatches(game, tx, id);
    } else {
      await tx.delete(groupEntries).where(eq(groupEntries.containerId, id));
    }
  });

  return { ok: true, id };
}

export type DeleteContainerResult = { ok: true } | { ok: false; error: "notFound" | "invalid" | "hasPlayedMatches" };

/** Without `force`, refuses when a match is live or completed. With it, the
 *  container goes with every match, map and stat row underneath. */
export async function deleteContainer(game: GameSlug, id: number, stageId: number, force: boolean): Promise<DeleteContainerResult> {
  const { stageContainers, matches } = gameTables(game);
  await requireTournamentsActor(game);

  if (!Number.isInteger(id) || !Number.isInteger(stageId) || typeof force !== "boolean") return { ok: false, error: "invalid" };

  // A set goes with everything nested in it
  const ids = subtreeOf(await loadTreeRows(game, stageId), id).map((r) => r.id);
  if (ids.length === 0) return { ok: false, error: "notFound" };

  if (!force) {
    const [played] = await db
      .select({ id: matches.id })
      .from(matches)
      .where(and(inArray(matches.containerId, ids), inArray(matches.status, ["live", "completed"])))
      .limit(1);
    if (played) return { ok: false, error: "hasPlayedMatches" };
  }

  await db.delete(stageContainers).where(eq(stageContainers.id, id));
  return { ok: true };
}

export type AssignEntrantsResult = { ok: true } | { ok: false; error: "notFound" };

/** Populates `group_entries` for a group container from a set of the
 *  tournament's own entrants (their existing seed carried over) — the
 *  starting roster a Swiss/round-robin group pairs from. Re-runnable:
 *  entrants already present are left untouched (onConflictDoNothing on the
 *  (containerId, entrantId) pair isn't a declared unique constraint, so
 *  duplicates are avoided by checking first instead). */
export async function assignEntrantsToContainer(game: GameSlug, containerId: number, entrantIds: number[]): Promise<AssignEntrantsResult> {
  const { stageContainers, stages, entrants, groupEntries } = gameTables(game);
  await requireTournamentsActor(game);

  const [container] = await db
    .select({ id: stageContainers.id, tournamentId: stages.tournamentId })
    .from(stageContainers)
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .where(eq(stageContainers.id, containerId))
    .limit(1);
  if (!container) return { ok: false, error: "notFound" };

  const already = await db.select({ entrantId: groupEntries.entrantId }).from(groupEntries).where(eq(groupEntries.containerId, containerId));
  const alreadyIds = new Set(already.map((r) => r.entrantId));

  const entrantRows = await db.select({ id: entrants.id, seed: entrants.seed }).from(entrants).where(eq(entrants.tournamentId, container.tournamentId));
  const validIds = new Set(entrantRows.map((r) => r.id));
  const seedById = new Map(entrantRows.map((r) => [r.id, r.seed]));

  const newIds = entrantIds.filter((id) => !alreadyIds.has(id));
  const toAdd = newIds.filter((id) => validIds.has(id));
  if (toAdd.length !== newIds.length) return { ok: false, error: "notFound" };
  if (toAdd.length === 0) return { ok: true };

  await db.insert(groupEntries).values(toAdd.map((entrantId) => ({ containerId, entrantId, seed: seedById.get(entrantId) ?? null })));
  return { ok: true };
}

export type RemoveGroupEntryResult = { ok: true } | { ok: false; error: "notFound" };

export async function removeEntrantFromContainer(game: GameSlug, containerId: number, entrantId: number): Promise<RemoveGroupEntryResult> {
  const { groupEntries } = gameTables(game);
  await requireTournamentsActor(game);
  const [existing] = await db
    .select({ id: groupEntries.id })
    .from(groupEntries)
    .where(and(eq(groupEntries.containerId, containerId), eq(groupEntries.entrantId, entrantId)))
    .limit(1);
  if (!existing) return { ok: false, error: "notFound" };
  await db.delete(groupEntries).where(eq(groupEntries.id, existing.id));
  return { ok: true };
}

export type SetParticipantsResult = { ok: true } | { ok: false; error: "invalid" | "notFound" | "notAGroup" | "entrantNotFound" | "entrantHasMatches" };

/**
 * Replaces the teams listed in a group without needing any match. An entrant
 * that already plays a match in the group can't be removed from the list.
 */
export async function setContainerParticipants(game: GameSlug, containerId: number, stageId: number, entrantIds: number[]): Promise<SetParticipantsResult> {
  const { stageContainers, stages, entrants, groupEntries, matches } = gameTables(game);
  await requireTournamentsActor(game);

  if (!Number.isInteger(containerId) || !Number.isInteger(stageId) || !Array.isArray(entrantIds) || entrantIds.some((id) => !Number.isInteger(id))) {
    return { ok: false, error: "invalid" };
  }
  const wanted = [...new Set(entrantIds)];

  const [container] = await db
    .select({ id: stageContainers.id, containerType: stageContainers.containerType, tournamentId: stages.tournamentId })
    .from(stageContainers)
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .where(and(eq(stageContainers.id, containerId), eq(stageContainers.stageId, stageId)))
    .limit(1);
  if (!container) return { ok: false, error: "notFound" };
  if (container.containerType !== "group") return { ok: false, error: "notAGroup" };

  const found = wanted.length
    ? await db
        .select({ id: entrants.id, seed: entrants.seed })
        .from(entrants)
        .where(and(inArray(entrants.id, wanted), eq(entrants.tournamentId, container.tournamentId)))
    : [];
  if (found.length !== wanted.length) return { ok: false, error: "entrantNotFound" };

  const [current, containerMatches] = await Promise.all([
    db.select({ id: groupEntries.id, entrantId: groupEntries.entrantId }).from(groupEntries).where(eq(groupEntries.containerId, containerId)),
    db.select({ a: matches.entrantAId, b: matches.entrantBId }).from(matches).where(eq(matches.containerId, containerId)),
  ]);

  const playing = new Set(containerMatches.flatMap((m) => [m.a, m.b]));
  const wantedSet = new Set(wanted);
  const toRemove = current.filter((e) => !wantedSet.has(e.entrantId));
  if (toRemove.some((e) => playing.has(e.entrantId))) return { ok: false, error: "entrantHasMatches" };

  const existing = new Set(current.map((e) => e.entrantId));
  const toAdd = found.filter((e) => !existing.has(e.id));

  await db.transaction(async (tx) => {
    if (toRemove.length)
      await tx.delete(groupEntries).where(
        inArray(
          groupEntries.id,
          toRemove.map((e) => e.id),
        ),
      );
    if (toAdd.length) await tx.insert(groupEntries).values(toAdd.map((e) => ({ containerId, entrantId: e.id, seed: e.seed })));
  });
  return { ok: true };
}
