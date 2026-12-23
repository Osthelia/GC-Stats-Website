/**
 * GC-Stats - admin-bracket-editor
 *
 * Admin server actions for the tournament bracket editor: generating a
 * bracket graph from a template (single/double/triple elimination, round
 * robin, GSL group) via the bracket-engine package, then persisting it.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { eq, inArray, lt, and } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { PERMISSIONS, gameTables } from "@gc-stats/db";
import { nextContainerDisplayOrder } from "@/lib/bracket/container-order";
import { requireActorPermission } from "@/lib/rbac";
import {
  generateSingleElimination,
  generateDoubleElimination,
  generateTripleElimination,
  generateRoundRobin,
  generateGslGroup,
  validateGraph,
  type BracketGraph,
} from "@osthelia/bracket-engine";
import { persistGeneratedGraph } from "@/lib/bracket/repository";
import { defaultTiebreakers, parseGroupConfig } from "@/lib/bracket/config-types";
import { labelBracketTiers, type BracketTier } from "@/lib/bracket-naming";
import { validateEditorGraph } from "@/lib/bracket-editor-validation";
import { editorSlotSource } from "@/lib/bracket-editor-slots";
import { parseIsoInstant } from "@/lib/datetime-local";
import { PATCH_MAX_LENGTH, MAX_NUMBER } from "@/lib/admin-validation";
import { matchResults } from "@/lib/bracket/match-outcome";
import { after } from "next/server";
import { gameHasDataDragon, type GameSlug } from "@gc-stats/db/game";
import { ensurePatchCatalog } from "@/lib/data-dragon-client";

export async function requireTournamentsActor(game: GameSlug): Promise<void> {
  await requireActorPermission(PERMISSIONS.tournamentsManage, game);
}

export type BracketFormat = "single_elimination" | "double_elimination" | "triple_elimination" | "round_robin" | "round_robin_double" | "gsl_group";

export type GenerateTemplateInput = {
  stageId: number;
  format: BracketFormat;
  bestOf: number;
  grandFinalBestOf: number;
  /** Entrant ids IN SEED ORDER (index 0 = seed 1, etc.) — the generator only knows seed numbers, never db ids, until persistence remaps them. `null` leaves that slot unassigned (TBD), same as a manually added editor match with no seed — filled in later from the editor or the match edit page. */
  entrantIdsBySeed: (number | null)[];
};

export type GenerateTemplateResult = { ok: true } | { ok: false; error: string };

export async function generateBracketFromTemplate(game: GameSlug, input: GenerateTemplateInput): Promise<GenerateTemplateResult> {
  const { stages, stageContainers, matches } = gameTables(game);
  await requireTournamentsActor(game);

  const [stage] = await db.select().from(stages).where(eq(stages.id, input.stageId));
  if (!stage) return { ok: false, error: "stageNotFound" };
  if (stage.status !== "pending") return { ok: false, error: "stageNotPending" };

  const entrantCount = input.entrantIdsBySeed.length;
  if (entrantCount < 2) return { ok: false, error: "notEnoughEntrants" };
  if (input.format === "triple_elimination" && entrantCount < 3) return { ok: false, error: "notEnoughEntrantsTriple" };
  if (input.format === "gsl_group" && entrantCount !== 4) return { ok: false, error: "gslRequiresFour" };
  if (!Number.isInteger(input.bestOf) || input.bestOf < 1 || input.bestOf > 99) return { ok: false, error: "invalidBestOf" };
  if (!Number.isInteger(input.grandFinalBestOf) || input.grandFinalBestOf < 1 || input.grandFinalBestOf > 99) return { ok: false, error: "invalidBestOf" };

  const existingContainers = await db.select({ id: stageContainers.id }).from(stageContainers).where(eq(stageContainers.stageId, input.stageId));
  if (existingContainers.length > 0) {
    const containerIds = existingContainers.map((c) => c.id);
    const [anyMatch] = await db.select({ id: matches.id }).from(matches).where(inArray(matches.containerId, containerIds)).limit(1);
    if (anyMatch) return { ok: false, error: "alreadyGenerated" };
  }

  // Build the containers this format needs, get their real ids, then hand
  // the id map to the generator/repository — same shared function whether
  // this graph comes from a template or (eventually) the visual editor.
  async function makeContainer(
    name: string,
    containerType: "bracket" | "group" | "set" = "bracket",
    config: Record<string, unknown> = {},
    parentId: number | null = null,
  ) {
    const [row] = await db
      .insert(stageContainers)
      .values({ stageId: input.stageId, name, containerType, parentId, config, displayOrder: nextContainerDisplayOrder(game, input.stageId) })
      .returning({ id: stageContainers.id });
    if (!row) throw new Error("container insert failed");
    return row.id;
  }

  let graph: BracketGraph;
  let containerIdMap: Record<string, number>;
  let tierByContainerId: Partial<Record<string, BracketTier>> = {};

  if (input.format === "single_elimination") {
    const bracketId = await makeContainer("Bracket");
    containerIdMap = { bracket: bracketId };
    tierByContainerId = { bracket: "solo" };
    graph = generateSingleElimination({ containerId: "bracket", entrantCount, bestOf: input.bestOf });
  } else if (input.format === "double_elimination") {
    // Sequential, not Promise.all: the bracket layout algorithm
    // (layoutBracket of @osthelia/bracket-engine) orders lanes by container creation order
    // (their auto-incremented id), so issuing these concurrently risked
    // Lower getting a lower id than Upper on some execution interleavings
    // — a real bug hit in this exact form (2026-08-31), not hypothetical.
    const setId = await makeContainer("Double Elimination", "set");
    const upperId = await makeContainer("Upper Bracket", "bracket", {}, setId);
    const lowerId = await makeContainer("Lower Bracket", "bracket", {}, setId);
    const gfId = await makeContainer("Grand Final", "bracket", {}, setId);
    containerIdMap = { upper: upperId, lower: lowerId, gf: gfId };
    tierByContainerId = { upper: "upper", lower: "lower" };
    graph = generateDoubleElimination({
      upperContainerId: "upper",
      lowerContainerId: "lower",
      grandFinalContainerId: "gf",
      entrantCount,
      bestOf: input.bestOf,
      grandFinalBestOf: input.grandFinalBestOf,
    });
  } else if (input.format === "triple_elimination") {
    // Sequential — same reasoning as double elimination above, this is the
    // format where the bug actually surfaced (Middle/Lower swapped).
    const setId = await makeContainer("Triple Elimination", "set");
    const upperId = await makeContainer("Upper Bracket", "bracket", {}, setId);
    const middleId = await makeContainer("Middle Bracket", "bracket", {}, setId);
    const lowerId = await makeContainer("Lower Bracket", "bracket", {}, setId);
    const gfId = await makeContainer("Finals", "bracket", {}, setId);
    containerIdMap = { upper: upperId, middle: middleId, lower: lowerId, gf: gfId };
    tierByContainerId = { upper: "upper", middle: "middle", lower: "lower" };
    graph = generateTripleElimination({
      upperContainerId: "upper",
      middleContainerId: "middle",
      lowerContainerId: "lower",
      grandFinalContainerId: "gf",
      entrantCount,
      bestOf: input.bestOf,
      grandFinalBestOf: input.grandFinalBestOf,
    });
  } else if (input.format === "round_robin" || input.format === "round_robin_double") {
    // A bare `{}` config here left `parseGroupConfig` unable to tell this
    // container's format from its config's "type" discriminant — the
    // resulting `Error` bubbled all the way up to the public tournament
    // page and made it 500 (found 2026-09-12 auditing why real migrated
    // tournaments' pages were crashing; this is the still-live code path,
    // not just old migrated data — see SUIVI.md).
    const groupId = await makeContainer("Round Robin", "group", { type: "round_robin", tiebreakers: defaultTiebreakers(game), pointsConfig: null });
    containerIdMap = { group: groupId };
    graph = generateRoundRobin({ containerId: "group", entrantCount, bestOf: input.bestOf, double: input.format === "round_robin_double" });
  } else {
    const groupId = await makeContainer("GSL Group", "bracket");
    containerIdMap = { group: groupId };
    graph = generateGslGroup({ containerId: "group", bestOf: input.bestOf, deciderBestOf: input.grandFinalBestOf });
  }

  // Configurable naming scheme (2026-08-31, explicit user spec) — applied
  // as a post-processing step over the generator's own graph rather than
  // baked into the generator itself, so the engine stays presentation-
  // agnostic and a future site can swap in its own scheme here without
  // touching packages/bracket-engine. No-op for containers not listed in
  // `tierByContainerId` (GSL/round-robin, and the grand-final container,
  // which keeps the label the generator already gave it).
  if (Object.keys(tierByContainerId).length > 0) {
    graph = labelBracketTiers(graph, tierByContainerId);
  }

  const validation = validateGraph(graph);
  if (!validation.valid) {
    // Would indicate a real bug in the engine, not a user input problem —
    // surfaced distinctly rather than as a normal field error.
    throw new Error(`generateBracketFromTemplate: generator produced an invalid graph: ${validation.errors.join("; ")}`);
  }

  // Remap generator seed numbers (1..N) to the real entrant ids the admin
  // selected, in order — a `null` entry (no entrant picked for that seed)
  // drops the seed source entirely, leaving the slot unfed (TBD), same
  // convention as an unset slot in the manual editor. Done *after*
  // `validateGraph` above, which only ever sees the generator's own
  // placeholder seed numbers (always present), so an unassigned slot here
  // never trips the "unfed slot" check meant to catch real generator bugs.
  const graphWithRealSeeds: BracketGraph = {
    ...graph,
    matches: graph.matches.map((m) => ({
      ...m,
      seeds: m.seeds.flatMap((s) => {
        if (s.source.type !== "seed") return [s];
        const entrantId = input.entrantIdsBySeed[s.source.seed - 1] ?? null;
        if (entrantId === null) return [];
        return [{ ...s, source: { type: "seed" as const, seed: entrantId } }];
      }),
    })),
  };

  await persistGeneratedGraph(game, containerIdMap, graphWithRealSeeds);
  await resolveSeedSlots(game, Object.values(containerIdMap));

  return { ok: true };
}

/**
 * The persisted `match_seeds` rows of type "seed" carry the real entrant id
 * directly in `sourceRef.seed` (already remapped from a seed NUMBER to a
 * real entrant id by the caller) rather than a bracket-edge propagation —
 * resolve those straight into entrantAId/entrantBId so round-1 matches are
 * immediately playable. Shared by template generation and the manual
 * editor's save, both of which end with a freshly persisted graph in this
 * same shape.
 */
async function resolveSeedSlots(game: GameSlug, containerIds: number[]): Promise<void> {
  const { matches, matchSeeds } = gameTables(game);
  const insertedMatches = await db.select().from(matches).where(inArray(matches.containerId, containerIds));
  const insertedSeeds = await db
    .select()
    .from(matchSeeds)
    .where(
      inArray(
        matchSeeds.matchId,
        insertedMatches.map((m) => m.id),
      ),
    );
  for (const seedRow of insertedSeeds) {
    if (seedRow.sourceType !== "seed") continue;
    const entrantId = (seedRow.sourceRef as { seed: number }).seed;
    if (entrantId < 0) continue; // defensive: shouldn't happen, callers validate seeds cover every real entrant
    const column = seedRow.slot === "a" ? { entrantAId: entrantId } : { entrantBId: entrantId };
    await db.update(matches).set(column).where(eq(matches.id, seedRow.matchId));
  }
}

export type GroupMatchSlots = { entrantAId: number | null; entrantBId: number | null };
export type AddGroupMatchInput = GroupMatchSlots & {
  stageId: number;
  containerId: number;
  round: string;
  bestOf: string;
  scheduledAt: string | null;
  /** Optional, the same for every match. Empty means no patch. */ patch?: string;
  force?: boolean;
};
export type AddGroupMatchField = "container" | "round" | "bestOf" | "scheduledAt" | "patch" | "entrantAId" | "entrantBId";
export type AddGroupMatchFieldErrors = Partial<Record<AddGroupMatchField, string>>;
export type AddGroupMatchResult = { ok: true } | { ok: false; fieldErrors: AddGroupMatchFieldErrors };

export type AddGroupMatchesInput = Omit<AddGroupMatchInput, "entrantAId" | "entrantBId"> & { matches: GroupMatchSlots[] };
/** Errors of the shared header plus, per row index, the errors of that row's teams. */
export type AddGroupMatchesResult =
  | { ok: true; count: number }
  | { ok: false; fieldErrors: AddGroupMatchFieldErrors; rowErrors: Record<number, Pick<AddGroupMatchFieldErrors, "entrantAId" | "entrantBId">> };

/** Win/loss record of every entrant over the completed matches of the container played before `round`. A double forfeit is a loss for both. */
async function recordsBeforeRound(game: GameSlug, containerId: number, round: number): Promise<Map<number, { wins: number; losses: number }>> {
  const { matches } = gameTables(game);
  const played = await db
    .select({
      entrantAId: matches.entrantAId,
      entrantBId: matches.entrantBId,
      winnerId: matches.winnerId,
      isForfeit: matches.isForfeit,
      status: matches.status,
    })
    .from(matches)
    .where(and(eq(matches.containerId, containerId), eq(matches.status, "completed"), lt(matches.round, round)));
  const records = new Map<number, { wins: number; losses: number }>();
  const bump = (id: number, key: "wins" | "losses") => {
    const rec = records.get(id) ?? { wins: 0, losses: 0 };
    rec[key] += 1;
    records.set(id, rec);
  };
  for (const m of played) {
    for (const r of matchResults(m)) bump(r.entrantId, r.won ? "wins" : "losses");
  }
  return records;
}

/** Validates and inserts matches that share a round, best of and date in a group container. A Swiss match is named "Round X (W-L)" from the record of its teams. */
async function insertGroupMatches(
  game: GameSlug,
  input: Omit<AddGroupMatchInput, "entrantAId" | "entrantBId"> & { matches: GroupMatchSlots[] },
): Promise<AddGroupMatchesResult> {
  const { stages, stageContainers, matches, entrants, groupEntries } = gameTables(game);
  const fail = (
    fieldErrors: AddGroupMatchFieldErrors,
    rowErrors: Record<number, Pick<AddGroupMatchFieldErrors, "entrantAId" | "entrantBId">> = {},
  ): AddGroupMatchesResult => ({ ok: false, fieldErrors, rowErrors });

  const [row] = await db
    .select({ container: stageContainers, tournamentId: stages.tournamentId })
    .from(stageContainers)
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .where(and(eq(stageContainers.id, input.containerId), eq(stages.id, input.stageId)))
    .limit(1);
  if (!row) return fail({ container: "notFound" });
  if (row.container.containerType !== "group") return fail({ container: "notAGroup" });
  const config = parseGroupConfig(row.container.config);
  const isSwiss = config.type === "swiss";

  const fieldErrors: AddGroupMatchFieldErrors = {};

  const round = Number(input.round);
  if (input.round.trim() === "") fieldErrors.round = "required";
  else if (!Number.isInteger(round) || round < 1 || round > 99) fieldErrors.round = "invalid";
  else if (isSwiss && round > config.maxRounds) fieldErrors.round = "roundAboveMax";

  const bestOf = Number(input.bestOf);
  if (input.bestOf.trim() === "") fieldErrors.bestOf = "required";
  else if (!Number.isInteger(bestOf) || bestOf < 1 || bestOf > 99) fieldErrors.bestOf = "invalid";

  let scheduledAt: Date | null = null;
  if (input.scheduledAt !== null) {
    scheduledAt = parseIsoInstant(input.scheduledAt);
    if (!scheduledAt) fieldErrors.scheduledAt = "invalidDate";
  }

  // Same limit as the patch field of the match page.
  const patch = (input.patch ?? "").trim();
  if (patch.length > PATCH_MAX_LENGTH) fieldErrors.patch = "tooLong";

  if (input.matches.length === 0) fieldErrors.container = "noMatches";
  if (input.matches.length > 500) fieldErrors.container = "tooManyMatches";

  const tournamentEntrants = await db.select({ id: entrants.id }).from(entrants).where(eq(entrants.tournamentId, row.tournamentId));
  // Once the group has teams assigned, only those can play in it (same rule as the picker of the dialog).
  const groupTeams = await db.select({ id: groupEntries.entrantId }).from(groupEntries).where(eq(groupEntries.containerId, input.containerId));
  const groupIds = new Set(groupTeams.map((e) => e.id));
  const validIds = new Set(tournamentEntrants.map((e) => e.id).filter((id) => groupIds.size === 0 || groupIds.has(id)));
  const records =
    isSwiss && !fieldErrors.round ? await recordsBeforeRound(game, input.containerId, round) : new Map<number, { wins: number; losses: number }>();

  const rowErrors: Record<number, Pick<AddGroupMatchFieldErrors, "entrantAId" | "entrantBId">> = {};
  const labels: (string | null)[] = [];
  input.matches.forEach((m, i) => {
    const errs: Pick<AddGroupMatchFieldErrors, "entrantAId" | "entrantBId"> = {};
    if (m.entrantAId !== null && !validIds.has(m.entrantAId)) errs.entrantAId = "entrantNotFound";
    if (m.entrantBId !== null && !validIds.has(m.entrantBId)) errs.entrantBId = "entrantNotFound";
    if (!errs.entrantBId && m.entrantAId !== null && m.entrantAId === m.entrantBId) errs.entrantBId = "sameEntrant";

    // Every match of a group is named "Round X" (Swiss adds the record below).
    let label: string | null = fieldErrors.round ? null : `Round ${round}`;
    if (isSwiss && !fieldErrors.round) {
      const known = [m.entrantAId, m.entrantBId].filter((id): id is number => id !== null).map((id) => records.get(id) ?? { wins: 0, losses: 0 });
      const [first, second] = known;
      if (first && second && (first.wins !== second.wins || first.losses !== second.losses)) {
        // Forced: the record label would be wrong, so the match is named just "Round X"
        if (input.force) label = `Round ${round}`;
        else errs.entrantBId ??= "recordMismatch";
      } else if (first) label = `Round ${round} (${first.wins}-${first.losses})`;
      else label = round === 1 ? `Round ${round} (0-0)` : `Round ${round}`;
    }
    labels.push(label);
    if (Object.keys(errs).length > 0) rowErrors[i] = errs;
  });

  if (Object.keys(fieldErrors).length > 0 || Object.keys(rowErrors).length > 0) return fail(fieldErrors, rowErrors);

  await db.insert(matches).values(
    input.matches.map((m, i) => ({
      containerId: input.containerId,
      round,
      bestOf,
      status: "pending" as const,
      scheduledAt,
      patch: patch || null,
      label: labels[i],
      entrantAId: m.entrantAId,
      entrantBId: m.entrantBId,
    })),
  );
  if (gameHasDataDragon(game) && patch) after(() => ensurePatchCatalog(patch));
  return { ok: true, count: input.matches.length };
}

/** Adds a single match to a group, allowed even once the group has started (insert only, nothing existing is touched). */
export async function addGroupMatch(game: GameSlug, input: AddGroupMatchInput): Promise<AddGroupMatchResult> {
  await requireTournamentsActor(game);
  const { entrantAId, entrantBId, ...shared } = input;
  const result = await insertGroupMatches(game, { ...shared, matches: [{ entrantAId, entrantBId }] });
  if (result.ok) return { ok: true };
  return { ok: false, fieldErrors: { ...result.fieldErrors, ...result.rowErrors[0] } };
}

/** Adds many matches at once that inherit the same round, best of and date. */
export async function addGroupMatches(game: GameSlug, input: AddGroupMatchesInput): Promise<AddGroupMatchesResult> {
  await requireTournamentsActor(game);
  return insertGroupMatches(game, input);
}

export type DeleteBracketMatchesResult = { ok: true } | { ok: false; error: string };

/** Wipes generated matches/edges/seeds for a container so it can be
 *  regenerated — only while the container has no completed matches
 *  (cascades from `matches` handle edges/seeds). */
export async function resetContainer(game: GameSlug, containerId: number, stageId: number): Promise<DeleteBracketMatchesResult> {
  const { stageContainers, matches, groupEntries } = gameTables(game);
  await requireTournamentsActor(game);

  const [container] = await db
    .select({ id: stageContainers.id })
    .from(stageContainers)
    .where(and(eq(stageContainers.id, containerId), eq(stageContainers.stageId, stageId)))
    .limit(1);
  if (!container) return { ok: false, error: "notFound" };

  const containerMatches = await db.select().from(matches).where(eq(matches.containerId, containerId));
  if (containerMatches.some((m) => m.status === "completed" || m.status === "live")) {
    return { ok: false, error: "hasResults" };
  }

  // bracket_edges/match_seeds cascade from `matches` (ON DELETE CASCADE) —
  // no need to delete them separately.
  await db.delete(matches).where(eq(matches.containerId, containerId));
  await db.delete(groupEntries).where(eq(groupEntries.containerId, containerId));
  await db.update(stageContainers).set({ status: "pending" }).where(eq(stageContainers.id, containerId));

  return { ok: true };
}

// --- Manual visual editor save -------------------------------------------

export type EditorSlotSource =
  | { type: "entrant"; entrantId: number }
  | { type: "bye" }
  | { type: "edge" }
  // Deliberately not yet assigned (TBD) — no seed, no incoming edge. Valid to
  // save (cf. lib/bracket-editor-validation.ts): entrantAId/entrantBId stay
  // null in DB, to be filled in later from the match edit page.
  | { type: "unset" };

export type EditorSaveMatch = {
  /** Client-side id: a real match id (as a string) for a match kept from
   *  before, or "new-<n>" for one created in this editing session — the
   *  distinction doesn't matter to the server, every match here is
   *  re-inserted fresh (full-replace save, see below). */
  id: string;
  containerId: number;
  round: number;
  /** Row within (containerId, round) as currently drawn in the editor — persisted as `matches.display_order` so a match manually left on an empty row (e.g. row 1 then row 3, skipping row 2) reloads at that same row instead of collapsing back to the next free one. */
  displayOrder: number;
  label: string | null;
  bestOf: number;
  slotA: EditorSlotSource;
  slotB: EditorSlotSource;
};

export type EditorSaveEdge = { fromMatchId: string; fromResult: "winner" | "loser"; toMatchId: string; toSlot: "a" | "b" };

export type SaveManualGraphInput = { stageId: number; containerIds: number[]; matches: EditorSaveMatch[]; edges: EditorSaveEdge[] };
export type SaveManualGraphResult = { ok: true } | { ok: false; error: string; validationErrors?: string[] };

/** Every entrant used by a slot must belong to the stage's tournament. */
async function findEntrantMismatch(game: GameSlug, input: SaveManualGraphInput, tournamentId: number): Promise<"entrantMismatch" | null> {
  const { entrants } = gameTables(game);
  const entrantIds = new Set<number>();
  for (const m of input.matches) {
    if (m.slotA.type === "entrant") entrantIds.add(m.slotA.entrantId);
    if (m.slotB.type === "entrant") entrantIds.add(m.slotB.entrantId);
  }
  if (entrantIds.size === 0) return null;
  const owned = await db
    .select({ id: entrants.id })
    .from(entrants)
    .where(and(inArray(entrants.id, Array.from(entrantIds)), eq(entrants.tournamentId, tournamentId)));
  return owned.length === entrantIds.size ? null : "entrantMismatch";
}

function buildSaveGraph(input: SaveManualGraphInput): BracketGraph {
  return {
    matches: input.matches.map((m) => ({
      id: m.id,
      containerId: String(m.containerId),
      round: m.round,
      label: m.label ?? undefined,
      bestOf: m.bestOf,
      status: "pending",
      seeds: [
        ...(m.slotA.type === "entrant" ? [{ slot: "a" as const, source: { type: "seed" as const, seed: m.slotA.entrantId } }] : []),
        ...(m.slotA.type === "bye" ? [{ slot: "a" as const, source: { type: "bye" as const } }] : []),
        ...(m.slotB.type === "entrant" ? [{ slot: "b" as const, source: { type: "seed" as const, seed: m.slotB.entrantId } }] : []),
        ...(m.slotB.type === "bye" ? [{ slot: "b" as const, source: { type: "bye" as const } }] : []),
      ],
    })),
    edges: input.edges,
  };
}

/**
 * Full-replace save of the visual editor's current canvas state: validates
 * the graph shape (same `validateGraph` the generators are held to — no
 * orphan slot, no cycle) before touching anything, then deletes every
 * existing match in the edited containers and re-inserts the graph exactly
 * as drawn. Only allowed while the stage is pending and none of its matches
 * is live or completed: the full replace would wipe their results and stats.
 */
export async function saveManualGraph(game: GameSlug, input: SaveManualGraphInput): Promise<SaveManualGraphResult> {
  const { stages, stageContainers, matches } = gameTables(game);
  await requireTournamentsActor(game);

  const [stage] = await db.select().from(stages).where(eq(stages.id, input.stageId));
  if (!stage) return { ok: false, error: "stageNotFound" };
  if (stage.status !== "pending") return { ok: false, error: "stageNotPending" };

  if (input.containerIds.length > 0) {
    const ownedContainers = await db
      .select({ id: stageContainers.id })
      .from(stageContainers)
      .where(and(inArray(stageContainers.id, input.containerIds), eq(stageContainers.stageId, input.stageId)));
    if (ownedContainers.length !== input.containerIds.length) return { ok: false, error: "containerMismatch" };

    // stages.status stays "pending" until the stage completes, so played matches are the real "started" signal.
    const [playedMatch] = await db
      .select({ id: matches.id })
      .from(matches)
      .where(and(inArray(matches.containerId, input.containerIds), inArray(matches.status, ["live", "completed"])))
      .limit(1);
    if (playedMatch) return { ok: false, error: "bracketStarted" };
  }

  const entrantError = await findEntrantMismatch(game, input, stage.tournamentId);
  if (entrantError) return { ok: false, error: entrantError };

  if (hasOutOfRangeNumbers(input)) return { ok: false, error: "invalidGraph" };

  const graph = buildSaveGraph(input);

  const validation = validateEditorGraph(graph);
  if (!validation.valid) return { ok: false, error: "invalidGraph", validationErrors: validation.errors };

  const containerIdMap = Object.fromEntries(input.containerIds.map((id) => [String(id), id]));

  await db.delete(matches).where(inArray(matches.containerId, input.containerIds));
  const { matchIdMap } = await persistGeneratedGraph(game, containerIdMap, graph);
  await resolveSeedSlots(game, input.containerIds);

  // persistGeneratedGraph only knows the shared engine's MatchNode shape
  // (no displayOrder field) — applied as a second pass here, keyed off the
  // real ids it just handed back.
  for (const m of input.matches) {
    const realId = matchIdMap.get(m.id);
    if (realId === undefined) continue;
    await db.update(matches).set({ displayOrder: m.displayOrder }).where(eq(matches.id, realId));
  }

  return { ok: true };
}

// --- In-place save (started brackets) ------------------------------------

/** Round, row and best of as sent by the editor must fit their columns. */
function hasOutOfRangeNumbers(input: SaveManualGraphInput): boolean {
  return input.matches.some((m) => [m.round, m.displayOrder, m.bestOf].some((n) => !Number.isInteger(n) || n < 0 || n > MAX_NUMBER));
}

const edgeKey = (from: string | number, result: string, to: string | number, slot: string) => `${from}:${result}->${to}:${slot}`;

/**
 * Diff-based save for a bracket that has already started: updates, adds and
 * removes matches and links without ever recreating a match, so results,
 * stats, vetos and schedules survive. Matches that are live or completed keep
 * their round, best of and entrants and can't be deleted, but their links can
 * be changed. A new link from a completed match fills a pending target slot.
 */
export async function saveBracketInPlace(game: GameSlug, input: SaveManualGraphInput): Promise<SaveManualGraphResult> {
  const { stages, stageContainers, matches, matchSeeds, bracketEdges, entrants } = gameTables(game);
  await requireTournamentsActor(game);

  const [stage] = await db.select().from(stages).where(eq(stages.id, input.stageId));
  if (!stage) return { ok: false, error: "stageNotFound" };
  if (input.containerIds.length === 0) return { ok: true };

  const ownedContainers = await db
    .select({ id: stageContainers.id })
    .from(stageContainers)
    .where(and(inArray(stageContainers.id, input.containerIds), eq(stageContainers.stageId, input.stageId)));
  if (ownedContainers.length !== input.containerIds.length) return { ok: false, error: "containerMismatch" };

  const entrantError = await findEntrantMismatch(game, input, stage.tournamentId);
  if (entrantError) return { ok: false, error: entrantError };

  if (hasOutOfRangeNumbers(input)) return { ok: false, error: "invalidGraph" };

  const validation = validateEditorGraph(buildSaveGraph(input));
  if (!validation.valid) return { ok: false, error: "invalidGraph", validationErrors: validation.errors };

  const existing = await db.select().from(matches).where(inArray(matches.containerId, input.containerIds));
  const existingIds = existing.map((m) => m.id);
  const seedRows = existingIds.length > 0 ? await db.select().from(matchSeeds).where(inArray(matchSeeds.matchId, existingIds)) : [];
  const edgeRows = existingIds.length > 0 ? await db.select().from(bracketEdges).where(inArray(bracketEdges.fromMatchId, existingIds)) : [];

  const entrantRows = await db.select({ id: entrants.id }).from(entrants).where(eq(entrants.tournamentId, stage.tournamentId));
  const knownEntrantIds = new Set(entrantRows.map((e) => e.id));

  const existingById = new Map(existing.map((m) => [String(m.id), m]));
  const keptIds = new Set<string>();
  for (const m of input.matches) {
    if (m.id.startsWith("new-")) continue;
    const row = existingById.get(m.id);
    if (!row || row.containerId !== m.containerId) return { ok: false, error: "matchMismatch" };
    if (row.status !== "pending" && (row.round !== m.round || row.bestOf !== m.bestOf)) return { ok: false, error: "startedMatchChanged" };
    keptIds.add(m.id);
  }

  const isStarted = (id: string) => {
    const row = existingById.get(id);
    return row !== undefined && row.status !== "pending";
  };

  for (const row of existing) {
    if (keptIds.has(String(row.id))) continue;
    if (row.status !== "pending" || row.winnerId !== null || row.scoreA !== null || row.scoreB !== null) return { ok: false, error: "startedMatchDeleted" };
  }

  const oldEdgeKeys = new Set(edgeRows.map((e) => edgeKey(e.fromMatchId, e.fromResult, e.toMatchId, e.toSlot)));
  const newEdgeKeys = new Set(input.edges.map((e) => edgeKey(e.fromMatchId, e.fromResult, e.toMatchId, e.toSlot)));

  await db.transaction(async (tx) => {
    const removedIds = existing.filter((m) => !keptIds.has(String(m.id))).map((m) => m.id);
    if (removedIds.length > 0) await tx.delete(matches).where(inArray(matches.id, removedIds));

    const idMap = new Map<string, number>();
    for (const id of keptIds) idMap.set(id, Number(id));

    for (const m of input.matches) {
      if (!m.id.startsWith("new-")) continue;
      const [row] = await tx
        .insert(matches)
        .values({
          containerId: m.containerId,
          round: m.round,
          displayOrder: m.displayOrder,
          label: m.label,
          bestOf: m.bestOf,
          status: "pending",
          entrantAId: m.slotA.type === "entrant" ? m.slotA.entrantId : null,
          entrantBId: m.slotB.type === "entrant" ? m.slotB.entrantId : null,
        })
        .returning({ id: matches.id });
      if (!row) throw new Error(`saveBracketInPlace: insert of match "${m.id}" returned no row`);
      idMap.set(m.id, row.id);
      const seeds: (typeof matchSeeds.$inferInsert)[] = [];
      for (const [slot, source] of [
        ["a", m.slotA],
        ["b", m.slotB],
      ] as const) {
        if (source.type === "entrant") seeds.push({ matchId: row.id, slot, sourceType: "seed", sourceRef: { seed: source.entrantId } });
        if (source.type === "bye") seeds.push({ matchId: row.id, slot, sourceType: "bye", sourceRef: {} });
      }
      if (seeds.length > 0) await tx.insert(matchSeeds).values(seeds);
    }

    for (const m of input.matches) {
      const row = existingById.get(m.id);
      if (!row) continue;
      if (row.status !== "pending") {
        await tx.update(matches).set({ displayOrder: m.displayOrder, label: m.label }).where(eq(matches.id, row.id));
        continue;
      }

      const patch: { entrantAId?: number | null; entrantBId?: number | null } = {};
      for (const slot of ["a", "b"] as const) {
        const next = slot === "a" ? m.slotA : m.slotB;
        const oldEdge = edgeRows.find((e) => e.toMatchId === row.id && e.toSlot === slot);
        const newEdge = input.edges.find((e) => e.toMatchId === m.id && e.toSlot === slot);
        const oldSeed = seedRows.find((s) => s.matchId === row.id && s.slot === slot && (s.sourceType === "seed" || s.sourceType === "bye"));
        const prev = editorSlotSource({
          fedByEdge: oldEdge !== undefined,
          seed: seedRows.find((s) => s.matchId === row.id && s.slot === slot),
          entrantId: slot === "a" ? row.entrantAId : row.entrantBId,
          knownEntrantIds,
        });

        const changed =
          prev.type !== next.type ||
          (prev.type === "entrant" && next.type === "entrant" && prev.entrantId !== next.entrantId) ||
          (next.type === "edge" && (!oldEdge || !newEdge || String(oldEdge.fromMatchId) !== newEdge.fromMatchId || oldEdge.fromResult !== newEdge.fromResult));
        if (!changed) continue;

        if (oldSeed) await tx.delete(matchSeeds).where(eq(matchSeeds.id, oldSeed.id));
        if (next.type === "entrant") await tx.insert(matchSeeds).values({ matchId: row.id, slot, sourceType: "seed", sourceRef: { seed: next.entrantId } });
        if (next.type === "bye") await tx.insert(matchSeeds).values({ matchId: row.id, slot, sourceType: "bye", sourceRef: {} });

        const entrantId = next.type === "entrant" ? next.entrantId : null;
        if (slot === "a") patch.entrantAId = entrantId;
        else patch.entrantBId = entrantId;
      }

      await tx
        .update(matches)
        .set({ round: m.round, displayOrder: m.displayOrder, label: m.label, bestOf: m.bestOf, ...patch })
        .where(eq(matches.id, row.id));
    }

    const goneEdgeIds = edgeRows
      .filter(
        (e) =>
          !newEdgeKeys.has(edgeKey(e.fromMatchId, e.fromResult, e.toMatchId, e.toSlot)) &&
          keptIds.has(String(e.toMatchId)) &&
          keptIds.has(String(e.fromMatchId)),
      )
      .map((e) => e.id);
    if (goneEdgeIds.length > 0) await tx.delete(bracketEdges).where(inArray(bracketEdges.id, goneEdgeIds));

    for (const e of input.edges) {
      if (oldEdgeKeys.has(edgeKey(e.fromMatchId, e.fromResult, e.toMatchId, e.toSlot))) continue;
      const fromId = idMap.get(e.fromMatchId);
      const toId = idMap.get(e.toMatchId);
      if (fromId === undefined || toId === undefined) throw new Error("saveBracketInPlace: unresolved edge endpoint");
      await tx.insert(bracketEdges).values({ fromMatchId: fromId, fromResult: e.fromResult, toMatchId: toId, toSlot: e.toSlot });

      const source = existingById.get(e.fromMatchId);
      // A started target keeps the entrants it was played with.
      if (isStarted(e.toMatchId)) continue;
      if (!source || source.status !== "completed" || source.winnerId === null) continue;
      const loserId = source.winnerId === source.entrantAId ? source.entrantBId : source.entrantAId;
      const entrantId = e.fromResult === "winner" ? source.winnerId : loserId;
      if (entrantId === null) continue;
      await tx
        .update(matches)
        .set(e.toSlot === "a" ? { entrantAId: entrantId } : { entrantBId: entrantId })
        .where(eq(matches.id, toId));
    }
  });

  return { ok: true };
}

// --- Bulk round scheduling -------------------------------------------------

export type SetRoundScheduledAtResult = { ok: true; count: number } | { ok: false; error: string };

/**
 * Sets `scheduledAt` on every match of a given (container, round) at once —
 * the same round is very often played on the same date/time, and doing this
 * one match at a time doesn't scale on a 300-match Swiss or a large bracket
 * (2026-09-11 user request). Purely administrative (like the single-match
 * date field, cf. actions/admin-matches.ts::updateMatchDetails) — allowed
 * regardless of match/container/stage status, never gated on "pending".
 * Only touches matches that already exist in DB (a round the admin hasn't
 * saved yet in the visual editor has no rows to update — `count` reports
 * how many were actually touched so the UI can surface that).
 */
export async function setRoundScheduledAt(
  game: GameSlug,
  containerId: number,
  stageId: number,
  round: number,
  scheduledAtIso: string | null,
): Promise<SetRoundScheduledAtResult> {
  const { stageContainers, matches } = gameTables(game);
  await requireTournamentsActor(game);

  if (!Number.isInteger(round) || round < 1 || round > MAX_NUMBER) return { ok: false, error: "invalidRound" };

  let scheduledAt: Date | null = null;
  if (scheduledAtIso !== null) {
    scheduledAt = parseIsoInstant(scheduledAtIso);
    if (!scheduledAt) return { ok: false, error: "invalidDate" };
  }

  const [container] = await db
    .select({ id: stageContainers.id })
    .from(stageContainers)
    .where(and(eq(stageContainers.id, containerId), eq(stageContainers.stageId, stageId)))
    .limit(1);
  if (!container) return { ok: false, error: "containerNotFound" };

  const updated = await db
    .update(matches)
    .set({ scheduledAt })
    .where(and(eq(matches.containerId, containerId), eq(matches.round, round)))
    .returning({ id: matches.id });

  return { ok: true, count: updated.length };
}
