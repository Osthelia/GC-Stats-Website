/**
 * GC-Stats - reopen-match-result
 *
 * Undoes what `resolveMatch` did for a completed match whose maps were
 * corrected, so the right result can be resolved again. Refuses as soon as
 * anything fed by that result has started.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, gt, inArray, or } from "drizzle-orm";
// adminDb: these reads must see writes made moments earlier.
import { adminDb as db } from "@gc-stats/db/client";
import { gameTables } from "@gc-stats/db";
import type { GameSlug } from "@gc-stats/db/game";
import { countsForStageScope, parseGroupConfig, usesStageScope } from "./config-types";
import { applyStatusThresholds, syncGroupRecordsFromMatches } from "./group-progression";
import { findGroupRankSeeds, findQualificationSeeds, listMatchMapResults } from "./repository";

/** A slot of a later match filled by the result being undone. `onlyOwnEntrants`: clear it only if it holds one of the reopened match's teams. */
type FedSlot = { matchId: number; slot: "a" | "b"; onlyOwnEntrants: boolean };

/**
 * Puts a completed match back to pending, without score or winner, and takes back its propagation (bracket slots,
 * qualifications, group records, container and stage status). Returns false and changes nothing when a match fed by
 * the result (or a later Swiss round) has already started. Pass the transaction to run in when there is one.
 */
export async function reopenMatchResult(game: GameSlug, matchId: number, client: Pick<typeof db, "transaction"> = db): Promise<boolean> {
  const { matches, stages, stageContainers, stageQualifications, qualificationResults, bracketEdges, groupEntries } = gameTables(game);

  return client.transaction(async (tx) => {
    const [match] = await tx.select().from(matches).where(eq(matches.id, matchId));
    if (!match) return false;
    const [container] = await tx.select().from(stageContainers).where(eq(stageContainers.id, match.containerId));
    if (!container) return false;

    // A stage-scoped result also counts in the other stage-scoped groups of its stage.
    const affected = countsForStageScope(container)
      ? (await tx.select().from(stageContainers).where(eq(stageContainers.stageId, container.stageId))).filter(
          (c) => c.id === container.id || (c.containerType === "group" && usesStageScope(c.config)),
        )
      : [container];
    const completedIds = affected.filter((c) => c.status === "completed").map((c) => c.id);

    const rules = await tx
      .select()
      .from(stageQualifications)
      .where(
        or(eq(stageQualifications.sourceMatchId, matchId), completedIds.length ? inArray(stageQualifications.sourceContainerId, completedIds) : undefined),
      );

    const edges = await tx.select().from(bracketEdges).where(eq(bracketEdges.fromMatchId, matchId));
    const fed: FedSlot[] = edges.map((e) => ({ matchId: e.toMatchId, slot: e.toSlot, onlyOwnEntrants: true }));
    for (const rule of rules) {
      if (rule.destinationType !== "container") continue;
      if (rule.sourceMatchId === matchId) {
        for (const seed of await findQualificationSeeds(game, tx, rule.id)) fed.push({ matchId: seed.matchId, slot: seed.slot, onlyOwnEntrants: true });
      } else if (rule.sourceContainerId !== null) {
        const from = rule.rankFrom ?? 1;
        for (let rank = from; rank <= (rule.rankTo ?? from); rank++) {
          for (const seed of await findGroupRankSeeds(game, tx, rule.sourceContainerId, rank)) {
            fed.push({ matchId: seed.matchId, slot: seed.slot, onlyOwnEntrants: false });
          }
        }
      }
    }

    const swissConfig = container.containerType === "group" ? parseGroupConfig(container.config) : null;
    const laterSwissRounds =
      swissConfig?.type === "swiss"
        ? await tx
            .select({ id: matches.id })
            .from(matches)
            .where(and(eq(matches.containerId, container.id), gt(matches.round, match.round)))
        : [];

    const dependentIds = [...new Set([...fed.map((f) => f.matchId), ...laterSwissRounds.map((m) => m.id)])];
    if (dependentIds.length > 0) {
      const dependents = await tx.select().from(matches).where(inArray(matches.id, dependentIds));
      const maps = await listMatchMapResults(game, tx, dependentIds);
      const started = dependents.some((m) => m.status !== "pending" || m.scoreA !== null || m.scoreB !== null);
      if (started || maps.length > 0) return false;
    }

    const ownEntrants = [match.entrantAId, match.entrantBId].filter((id): id is number => id !== null);
    for (const f of fed) {
      const column = f.slot === "a" ? matches.entrantAId : matches.entrantBId;
      await tx
        .update(matches)
        .set(f.slot === "a" ? { entrantAId: null } : { entrantBId: null })
        .where(and(eq(matches.id, f.matchId), f.onlyOwnEntrants ? inArray(column, ownEntrants) : undefined));
    }
    if (rules.length > 0) {
      await tx.delete(qualificationResults).where(
        inArray(
          qualificationResults.qualificationId,
          rules.map((r) => r.id),
        ),
      );
    }

    await tx.update(matches).set({ status: "pending", scoreA: null, scoreB: null, winnerId: null, isForfeit: false }).where(eq(matches.id, matchId));

    if (completedIds.length > 0) {
      await tx.update(stageContainers).set({ status: "active" }).where(inArray(stageContainers.id, completedIds));
      await tx
        .update(stages)
        .set({ status: "active" })
        .where(and(eq(stages.id, container.stageId), eq(stages.status, "completed")));
    }

    if (swissConfig) {
      await syncGroupRecordsFromMatches(game, tx, container.id);
      if (swissConfig.type === "swiss") {
        await tx
          .update(groupEntries)
          .set({ status: "active" })
          .where(and(eq(groupEntries.containerId, container.id), inArray(groupEntries.entrantId, ownEntrants)));
        await applyStatusThresholds(game, tx, container.id, swissConfig);
      }
    }

    return true;
  });
}
