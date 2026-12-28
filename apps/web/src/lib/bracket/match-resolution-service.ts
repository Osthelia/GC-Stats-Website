/**
 * GC-Stats - match-resolution-service
 *
 * The single entry point for reporting a match result: validates it's
 * resolvable, then in one transaction marks it completed and propagates
 * the outcome through the bracket graph, group standings and qualifications.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { MAX_NUMBER } from "@/lib/admin-validation";
import { eq, inArray } from "drizzle-orm";
// adminDb: these reads must see writes made moments earlier.
import { adminDb as db } from "@gc-stats/db/client";
import { gameTables, type valorantTables } from "@gc-stats/db";
import { resolveMatchInGraph } from "@osthelia/bracket-engine";
import { applyDownstreamPatches, hydrateOutgoingSubgraph, getMatch, type Tx } from "./repository";
import { advanceSwissGroup, advanceRoundRobinGroup, type ResolvedGroupMatch } from "./group-progression";
import { resolveContainerRankQualifications, resolveContainerMatchQualifications, resolveMatchQualifications } from "./qualification-resolution";
import { countsForStageScope, parseGroupConfig, usesStageScope } from "./config-types";
import type { GameSlug } from "@gc-stats/db/game";

export class MatchResolutionValidationError extends Error {
  constructor(public readonly fieldErrors: Record<string, string>) {
    super("MatchResolutionValidationError");
  }
}

export interface ResolveMatchInput {
  matchId: number;
  winnerId: number;
  /** A real non-negative score, or the V1 forfeit sentinel `-1` for
   *  whichever side forfeited (mirrors Website's `Matchs`/`GameMap` score
   *  columns — there is no separate boolean field, `-1` on one side *is*
   *  the forfeit). `isForfeit` (stored, feeds the points tiebreaker in
   *  lib/bracket/points.ts) is derived below, never accepted from the caller. */
  scoreA: number;
  scoreB: number;
}

/**
 * The single entry point for reporting a match result. Re-validates the
 * match is actually resolvable before touching anything, with a precise
 * field-level error on failure, then in one transaction:
 *   1. marks the match completed with its score/winner
 *   2. propagates winner/loser across `bracketEdges` into downstream matches
 *      (pure `resolveMatchInGraph`, cf. packages/bracket-engine) — this is
 *      the "auto progress" a single/double-elim bracket needs
 *   3. if the match belongs to a group container, updates that group's
 *      record-keeping (wins/losses, standings) and, for Swiss, either
 *      generates the next round or reports the group as decided
 *   4. resolves the `stage_qualifications` rules anchored on this match's
 *      outcome right away, and once a container is fully decided, the
 *      rank-based ones of a group (the cross-container/cross-stage half
 *      of auto progression)
 */
export async function resolveMatch(game: GameSlug, input: ResolveMatchInput): Promise<void> {
  const { matches, stageContainers } = gameTables(game);
  const match = await getMatch(game, input.matchId);
  if (!match) throw new MatchResolutionValidationError({ matchId: "notFound" });
  if (match.status === "completed") throw new MatchResolutionValidationError({ matchId: "alreadyCompleted" });
  // BYE: a single team is set, the empty side carries the -1 forfeit score and the present team wins.
  const isBye = match.entrantAId === null || match.entrantBId === null;
  if (match.entrantAId === null && match.entrantBId === null) {
    throw new MatchResolutionValidationError({ matchId: "notReady" });
  }
  if (isBye && (match.entrantAId === null ? input.scoreA : input.scoreB) !== -1) {
    throw new MatchResolutionValidationError({ score: "byeNeedsForfeitScore" });
  }
  if (input.winnerId !== match.entrantAId && input.winnerId !== match.entrantBId) {
    throw new MatchResolutionValidationError({ winnerId: "mustBeAMatchParticipant" });
  }
  if (
    !Number.isInteger(input.scoreA) ||
    !Number.isInteger(input.scoreB) ||
    input.scoreA < -1 ||
    input.scoreB < -1 ||
    input.scoreA > MAX_NUMBER ||
    input.scoreB > MAX_NUMBER
  ) {
    throw new MatchResolutionValidationError({ score: "mustBeANonNegativeInteger" });
  }
  if (input.scoreA === -1 && input.scoreB === -1) {
    throw new MatchResolutionValidationError({ score: "bothCannotForfeit" });
  }

  // V1 has no forfeit boolean field (Website's Matchs/GameMap): a lone `-1`
  // score IS the forfeit, on either the match or the map. Derived here
  // rather than accepted from the caller so this stays the single source of
  // truth — stored only to feed the optional points tiebreaker
  // (lib/bracket/points.ts), never re-read to decide anything about scoring.
  const isForfeit = input.scoreA === -1 || input.scoreB === -1;

  const loserId = input.winnerId === match.entrantAId ? match.entrantBId : match.entrantAId;

  const hydrated = await hydrateOutgoingSubgraph(game, input.matchId);
  const { downstreamMatches } = hydrated;
  // A BYE has no loser to send down a loser edge.
  const outgoingEdges = loserId === null ? hydrated.outgoingEdges.filter((e) => e.fromResult !== "loser") : hydrated.outgoingEdges;
  const { patches } = resolveMatchInGraph({
    matchId: String(input.matchId),
    winnerId: String(input.winnerId),
    loserId: String(loserId),
    outgoingEdges,
    downstreamMatches,
  });

  await db.transaction(async (tx) => {
    await tx
      .update(matches)
      .set({ status: "completed", scoreA: input.scoreA, scoreB: input.scoreB, winnerId: input.winnerId, isForfeit })
      .where(eq(matches.id, input.matchId));

    await applyDownstreamPatches(game, tx, patches);
    await resolveMatchQualifications(game, tx, input.matchId);

    const [container] = await tx.select().from(stageContainers).where(eq(stageContainers.id, match.containerId));
    if (!container) throw new Error(`resolveMatch: container ${match.containerId} not found`);

    await finishContainerAfterResult(game, tx, container, {
      containerId: container.id,
      round: match.round,
      winnerEntrantId: input.winnerId,
      loserEntrantId: loserId,
    });
  });
}

/**
 * Reports a double forfeit: both teams forfeited, so the match is completed without a winner (scores -1 - -1, the
 * forfeit sentinel on both sides) and counts as a loss for both. Only a group match can end this way, and only one
 * nothing in the bracket depends on (no winner or loser link to another match, no qualification rule). The group then counts the loss for
 * both teams, and finishes when it was its last match.
 */
export async function resolveDoubleForfeit(game: GameSlug, matchId: number): Promise<void> {
  const { matches, stageContainers, stageQualifications } = gameTables(game);
  const match = await getMatch(game, matchId);
  if (!match) throw new MatchResolutionValidationError({ matchId: "notFound" });
  if (match.status === "completed") throw new MatchResolutionValidationError({ matchId: "alreadyCompleted" });
  if (match.entrantAId === null || match.entrantBId === null) throw new MatchResolutionValidationError({ matchId: "notReady" });

  const [container] = await db.select().from(stageContainers).where(eq(stageContainers.id, match.containerId));
  if (!container) throw new Error(`resolveDoubleForfeit: container ${match.containerId} not found`);
  if (container.containerType !== "group") throw new MatchResolutionValidationError({ score: "bothCannotForfeit" });
  const { outgoingEdges } = await hydrateOutgoingSubgraph(game, matchId);
  if (outgoingEdges.length > 0) throw new MatchResolutionValidationError({ score: "doubleForfeitHasNextMatch" });
  // A qualification rule on this match needs a winner or a loser, so it would never resolve.
  const [qualification] = await db
    .select({ id: stageQualifications.id })
    .from(stageQualifications)
    .where(eq(stageQualifications.sourceMatchId, matchId))
    .limit(1);
  if (qualification) throw new MatchResolutionValidationError({ score: "doubleForfeitHasNextMatch" });

  await db.transaction(async (tx) => {
    await tx.update(matches).set({ status: "completed", scoreA: -1, scoreB: -1, winnerId: null, isForfeit: true }).where(eq(matches.id, matchId));
    await finishContainerAfterResult(game, tx, container, {
      containerId: container.id,
      round: match.round,
      winnerEntrantId: match.entrantAId!,
      loserEntrantId: match.entrantBId!,
      doubleForfeit: true,
    });
  });
}

/** After a result: the group's bookkeeping, then the container (and its stage) finished once nothing is left to play. */
async function finishContainerAfterResult(
  game: GameSlug,
  tx: Tx,
  container: typeof valorantTables.stageContainers.$inferSelect,
  result: ResolvedGroupMatch,
): Promise<void> {
  if (await isContainerJustCompleted(game, tx, container, result)) {
    await completeContainer(game, tx, container);
  }
  if (countsForStageScope(container)) {
    await completeStageScopedGroups(game, tx, container.stageId);
  }
}

async function isContainerJustCompleted(
  game: GameSlug,
  tx: Tx,
  container: typeof valorantTables.stageContainers.$inferSelect,
  result: ResolvedGroupMatch,
): Promise<boolean> {
  if (container.containerType === "group") {
    const config = parseGroupConfig(container.config);
    if (config.type === "swiss") {
      return (await advanceSwissGroup(game, tx, config, result)).completed;
    }
    await advanceRoundRobinGroup(game, tx, result);
    // A stage-scoped group counts matches stored elsewhere too, so completeStageScopedGroups decides for it.
    return config.matchScope === "container" && (await allMatchesCompleted(game, tx, container.id));
  }
  // Bracket-type container (single/double/triple elim, GSL): done once
  // every match row in it is completed. No reset-match voiding to worry
  // about — the generators never create one (2026-08-31 decision: a
  // bracket reset isn't a concept this project uses), so the grand final
  // is always the true terminal match.
  return allMatchesCompleted(game, tx, container.id);
}

async function allMatchesCompleted(game: GameSlug, tx: Tx, containerId: number): Promise<boolean> {
  const { matches } = gameTables(game);
  const rows = await tx.select().from(matches).where(eq(matches.containerId, containerId));
  return rows.length > 0 && rows.every((r) => r.status === "completed");
}

/**
 * Cross-group play: a group with `matchScope: "stage"` counts the stage's
 * matches (of the stage's stage-scoped groups) that involve its pinned teams,
 * wherever they are stored, plus every match stored in the group itself, so a
 * result in any of them can be the one that finishes it.
 */
async function completeStageScopedGroups(game: GameSlug, tx: Tx, stageId: number): Promise<void> {
  const { stageContainers, groupEntries, matches } = gameTables(game);
  const containers = await tx.select().from(stageContainers).where(eq(stageContainers.stageId, stageId));
  const pending = containers.filter((c) => c.containerType === "group" && c.status !== "completed" && usesStageScope(c.config));
  if (pending.length === 0) return;

  const [stageMatches, pinnedRows] = await Promise.all([
    tx
      .select({ containerId: matches.containerId, entrantAId: matches.entrantAId, entrantBId: matches.entrantBId, status: matches.status })
      .from(matches)
      .where(
        inArray(
          matches.containerId,
          containers.filter(countsForStageScope).map((c) => c.id),
        ),
      ),
    tx
      .select({ containerId: groupEntries.containerId, entrantId: groupEntries.entrantId })
      .from(groupEntries)
      .where(
        inArray(
          groupEntries.containerId,
          pending.map((c) => c.id),
        ),
      ),
  ]);

  for (const group of pending) {
    const pinned = new Set(pinnedRows.filter((r) => r.containerId === group.id).map((r) => r.entrantId));
    const counted = stageMatches.filter(
      (m) => m.containerId === group.id || (m.entrantAId !== null && pinned.has(m.entrantAId)) || (m.entrantBId !== null && pinned.has(m.entrantBId)),
    );
    if (counted.length > 0 && counted.every((m) => m.status === "completed")) {
      await completeContainer(game, tx, group);
    }
  }
}

/**
 * The containers and stages of a tournament with nothing left to play that aren't marked completed yet. `resolvedIds`
 * are matches about to be completed, so a preview can count them.
 */
export async function findFinishedPhases(game: GameSlug, tx: Tx, tournamentId: number, resolvedIds: ReadonlySet<number> = new Set()) {
  const { stages, stageContainers, matches, groupEntries } = gameTables(game);
  const rows = await tx
    .select({ container: stageContainers, stageStatus: stages.status })
    .from(stageContainers)
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .where(eq(stages.tournamentId, tournamentId));
  // A set only groups other containers, it has nothing to play.
  const containers = rows.map((r) => r.container).filter((c) => c.containerType !== "set");
  if (containers.length === 0) return { containers: [], stageIds: [] };
  const containerIds = containers.map((c) => c.id);
  const [matchRows, entryRows] = await Promise.all([
    tx
      .select({
        id: matches.id,
        containerId: matches.containerId,
        entrantAId: matches.entrantAId,
        entrantBId: matches.entrantBId,
        status: matches.status,
      })
      .from(matches)
      .where(inArray(matches.containerId, containerIds)),
    tx.select().from(groupEntries).where(inArray(groupEntries.containerId, containerIds)),
  ]);

  const finished = containers.filter((container) => {
    if (container.status === "completed") return false;
    let counted = matchRows.filter((m) => m.containerId === container.id);
    if (container.containerType === "group" && usesStageScope(container.config)) {
      const pinned = new Set(entryRows.filter((e) => e.containerId === container.id).map((e) => e.entrantId));
      const scope = new Set(containers.filter((c) => c.stageId === container.stageId && countsForStageScope(c)).map((c) => c.id));
      counted = matchRows.filter(
        (m) =>
          m.containerId === container.id ||
          (scope.has(m.containerId) && ((m.entrantAId !== null && pinned.has(m.entrantAId)) || (m.entrantBId !== null && pinned.has(m.entrantBId)))),
      );
    }
    return counted.length > 0 && counted.every((m) => m.status === "completed" || resolvedIds.has(m.id));
  });

  // Stages whose containers are all completed already but that were left open.
  const stageIds = [...new Set(rows.filter((r) => r.stageStatus !== "completed").map((r) => r.container.stageId))].filter((stageId) => {
    const own = containers.filter((c) => c.stageId === stageId);
    return own.length > 0 && own.every((c) => c.status === "completed");
  });

  return { containers: finished, stageIds };
}

/** Marks them completed, resolving their qualification rules like a result played live does. Returns how many changed. */
export async function completeFinishedPhases(game: GameSlug, tx: Tx, tournamentId: number): Promise<number> {
  const { stages } = gameTables(game);
  const { containers, stageIds } = await findFinishedPhases(game, tx, tournamentId);
  for (const container of containers) await completeContainer(game, tx, container);
  if (stageIds.length > 0) await tx.update(stages).set({ status: "completed" }).where(inArray(stages.id, stageIds));
  return containers.length + stageIds.length;
}

async function completeContainer(game: GameSlug, tx: Tx, container: typeof valorantTables.stageContainers.$inferSelect): Promise<void> {
  const { stageContainers, stages } = gameTables(game);
  await tx.update(stageContainers).set({ status: "completed" }).where(eq(stageContainers.id, container.id));

  if (container.containerType === "group") {
    await resolveContainerRankQualifications(game, tx, container);
  }
  await resolveContainerMatchQualifications(game, tx, container.id);

  const siblingContainers = await tx.select().from(stageContainers).where(eq(stageContainers.stageId, container.stageId));
  // Sets never complete on their own, they must not keep the stage open.
  if (siblingContainers.every((c) => c.containerType === "set" || c.status === "completed")) {
    await tx.update(stages).set({ status: "completed" }).where(eq(stages.id, container.stageId));
  }
}
