/**
 * GC-Stats - qualification-resolution
 *
 * Resolves `stage_qualifications` rules once a container/match finishes:
 * records `qualification_results` and fills any waiting `match_seeds`,
 * the group-shaped counterpart to bracket-edge propagation.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, inArray, ne } from "drizzle-orm";
import { gameTables, type valorantTables } from "@gc-stats/db";
import type { Tx } from "./repository";
import { findGroupRankSeeds, findQualificationSeeds, fillMatchSlotFromSeed } from "./repository";
import { computeContainerStandings } from "./standings";
import type { GameSlug } from "@gc-stats/db/game";

/** Records the entrant at a rank of the rule (null for a match rule, which has one result), in place of any other entrant recorded there before. */
async function recordQualification(game: GameSlug, tx: Tx, qualificationId: number, entrantId: number, rank: number | null): Promise<void> {
  const { qualificationResults } = gameTables(game);
  const { qualificationId: ruleId, entrantId: resultEntrantId, rank: resultRank } = qualificationResults;
  await tx
    .delete(qualificationResults)
    .where(and(eq(ruleId, qualificationId), ne(resultEntrantId, entrantId), rank === null ? undefined : eq(resultRank, rank)));
  await tx
    .insert(qualificationResults)
    .values({ qualificationId, entrantId, rank })
    .onConflictDoUpdate({ target: [ruleId, resultEntrantId], set: { rank } });
}

/**
 * Resolves every `stage_qualifications` rule anchored on a container that
 * just finished (rank-based: "top N of this group advance"). For each rank
 * in range, records the `qualification_results` row and, if the rule
 * targets another container, fills any `match_seeds` waiting on that exact
 * (containerId, rank) pair — the group-shaped counterpart to
 * `resolveMatchInGraph`'s bracket-edge propagation.
 */
export async function resolveContainerRankQualifications(game: GameSlug, tx: Tx, container: typeof valorantTables.stageContainers.$inferSelect): Promise<void> {
  const { stageQualifications } = gameTables(game);
  const rules = await tx.select().from(stageQualifications).where(eq(stageQualifications.sourceContainerId, container.id));
  if (rules.length === 0) return;

  const standings = await computeContainerStandings(game, tx, container.id, container.config);

  for (const rule of rules) {
    const from = rule.rankFrom ?? 1;
    const to = rule.rankTo ?? from;
    for (let rank = from; rank <= to; rank++) {
      // By place in the table: a shared rank still has one team per place, listed in seed order.
      const entry = standings.find((s) => s.position === rank);
      if (!entry) continue;
      const entrantId = Number(entry.id);

      await recordQualification(game, tx, rule.id, entrantId, rank);

      if (rule.destinationType === "container") {
        const seeds = await findGroupRankSeeds(game, tx, container.id, rank);
        for (const seed of seeds) {
          await fillMatchSlotFromSeed(game, tx, seed.matchId, seed.slot, entrantId);
        }
      }
    }
  }
}

/**
 * Resolves `stage_qualifications` rules anchored on a specific match
 * outcome (e.g. "loser of the 3rd place decider"). Runs as soon as the
 * match completes, the outcome doesn't depend on the rest of its container.
 */
export async function resolveMatchQualifications(game: GameSlug, tx: Tx, matchId: number): Promise<void> {
  await resolveMatchOutcomeRules(game, tx, [matchId]);
}

/** Same as `resolveMatchQualifications`, for every completed match of a container. */
export async function resolveContainerMatchQualifications(game: GameSlug, tx: Tx, containerId: number): Promise<void> {
  const { matches } = gameTables(game);
  const containerMatches = await tx.select({ id: matches.id }).from(matches).where(eq(matches.containerId, containerId));
  await resolveMatchOutcomeRules(
    game,
    tx,
    containerMatches.map((m) => m.id),
  );
}

async function resolveMatchOutcomeRules(game: GameSlug, tx: Tx, matchIds: number[]): Promise<void> {
  const { stageQualifications, matches } = gameTables(game);
  if (matchIds.length === 0) return;

  const rules = await tx.select().from(stageQualifications).where(inArray(stageQualifications.sourceMatchId, matchIds));
  if (rules.length === 0) return;
  const sourceMatches = await tx.select().from(matches).where(inArray(matches.id, matchIds));

  for (const rule of rules) {
    if (!rule.sourceMatchId || !rule.outcome) continue;
    const match = sourceMatches.find((m) => m.id === rule.sourceMatchId);
    if (!match || match.status !== "completed" || match.winnerId === null) continue;

    const loserId = match.winnerId === match.entrantAId ? match.entrantBId : match.entrantAId;
    const entrantId = rule.outcome === "winner" ? match.winnerId : loserId;
    if (entrantId === null) continue;

    await recordQualification(game, tx, rule.id, entrantId, null);

    if (rule.destinationType === "container") {
      const seeds = await findQualificationSeeds(game, tx, rule.id);
      for (const seed of seeds) {
        await fillMatchSlotFromSeed(game, tx, seed.matchId, seed.slot, entrantId);
      }
    }
  }
}
