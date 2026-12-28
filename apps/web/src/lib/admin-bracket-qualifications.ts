/**
 * GC-Stats - admin-bracket-qualifications
 *
 * Resolves qualification rules (rank or match based sources advancing
 * entrants to another container or a final placement) for a tournament's
 * bracket editor.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, asc, eq, inArray, or } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { gameTables } from "@gc-stats/db";
import type { GameSlug } from "@gc-stats/db/game";
import { connectedBrackets, missingThirdPlaceEdges, suggestPlacements, type LeaderboardPlacement } from "@/lib/bracket/leaderboard-suggestions";
import { containerOrderBy } from "@/lib/bracket/container-order";
import { DEFAULT_QUALIFICATION_COLOR, isQualificationColor, type QualificationColor } from "@/lib/qualification-color";

export type AdminQualificationSource =
  | { kind: "rank"; containerId: number; containerName: string; stageName: string; rankFrom: number; rankTo: number; color: QualificationColor }
  | {
      kind: "match";
      matchId: number;
      containerName: string;
      stageName: string;
      round: number;
      label: string | null;
      outcome: "winner" | "loser";
      entrantAName: string | null;
      entrantBName: string | null;
    };

export type AdminQualificationDestination =
  | { kind: "container"; containerId: number | null; containerName: string | null; stageName: string | null; tournamentId: number; tournamentName: string }
  | { kind: "placement"; placement: number; placementTo: number; points: number | null; cashPrizeAmount: string | null; cashPrizeCurrency: string | null };

export type AdminQualificationResolvedResult = { entrantId: number; entrantName: string; rank: number | null };

export type AdminQualificationRule = {
  id: number;
  source: AdminQualificationSource;
  destination: AdminQualificationDestination;
  results: AdminQualificationResolvedResult[];
};

/** Every `stage_qualifications` row anchored (directly or via its source match's container) on one of this tournament's stages — the full set an admin can manage from the tournament's bracket editor hub. */
export async function getAdminQualificationRules(game: GameSlug, tournamentId: number): Promise<AdminQualificationRule[]> {
  const { stageQualifications, qualificationResults, stageContainers, stages, tournaments, entrants, matches } = gameTables(game);
  const tournamentStageIds = db.select({ id: stages.id }).from(stages).where(eq(stages.tournamentId, tournamentId));
  const tournamentContainerIds = db.select({ id: stageContainers.id }).from(stageContainers).where(inArray(stageContainers.stageId, tournamentStageIds));
  const tournamentMatchIds = db.select({ id: matches.id }).from(matches).where(inArray(matches.containerId, tournamentContainerIds));

  const [containerRows, matchRows, rules, entrantRows] = await Promise.all([
    db
      .select({ id: stageContainers.id, name: stageContainers.name, stageName: stages.name })
      .from(stageContainers)
      .innerJoin(stages, eq(stages.id, stageContainers.stageId))
      .where(eq(stages.tournamentId, tournamentId)),
    db
      .select()
      .from(matches)
      .where(inArray(matches.containerId, tournamentContainerIds))
      .orderBy(asc(matches.containerId), asc(matches.round), asc(matches.id)),
    db
      .select()
      .from(stageQualifications)
      .where(or(inArray(stageQualifications.sourceContainerId, tournamentContainerIds), inArray(stageQualifications.sourceMatchId, tournamentMatchIds))),
    db.select({ id: entrants.id, displayName: entrants.displayName }).from(entrants).where(eq(entrants.tournamentId, tournamentId)),
  ]);
  if (rules.length === 0) return [];
  const containerById = new Map(containerRows.map((c) => [c.id, c]));
  const matchById = new Map(matchRows.map((m) => [m.id, m]));
  const entrantNameById = new Map(entrantRows.map((e) => [e.id, e.displayName]));

  const destContainerIds = [...new Set(rules.map((r) => r.destinationContainerId).filter((id): id is number => id !== null))];
  const destTournamentIds = [...new Set(rules.map((r) => r.destinationTournamentId).filter((id): id is number => id !== null))];
  const [destRows, destTournamentRows, resultRows] = await Promise.all([
    destContainerIds.length
      ? db
          .select({
            id: stageContainers.id,
            name: stageContainers.name,
            stageName: stages.name,
            tournamentId: tournaments.id,
            tournamentName: tournaments.name,
          })
          .from(stageContainers)
          .innerJoin(stages, eq(stages.id, stageContainers.stageId))
          .innerJoin(tournaments, eq(tournaments.id, stages.tournamentId))
          .where(inArray(stageContainers.id, destContainerIds))
      : [],
    destTournamentIds.length
      ? db.select({ id: tournaments.id, name: tournaments.name }).from(tournaments).where(inArray(tournaments.id, destTournamentIds))
      : [],
    db
      .select()
      .from(qualificationResults)
      .where(
        inArray(
          qualificationResults.qualificationId,
          rules.map((r) => r.id),
        ),
      ),
  ]);
  const destById = new Map(destRows.map((d) => [d.id, d]));
  const destTournamentById = new Map(destTournamentRows.map((t) => [t.id, t]));

  const otherEntrantIds = [...new Set(resultRows.map((r) => r.entrantId).filter((id) => !entrantNameById.has(id)))];
  if (otherEntrantIds.length) {
    const rows = await db.select({ id: entrants.id, displayName: entrants.displayName }).from(entrants).where(inArray(entrants.id, otherEntrantIds));
    for (const row of rows) entrantNameById.set(row.id, row.displayName);
  }

  const out: AdminQualificationRule[] = [];
  for (const rule of rules) {
    let source: AdminQualificationSource;
    if (rule.sourceContainerId !== null) {
      const container = containerById.get(rule.sourceContainerId);
      if (!container || rule.rankFrom === null || rule.rankTo === null) continue;
      source = {
        kind: "rank",
        containerId: container.id,
        containerName: container.name,
        stageName: container.stageName,
        rankFrom: rule.rankFrom,
        rankTo: rule.rankTo,
        color: isQualificationColor(rule.color) ? rule.color : DEFAULT_QUALIFICATION_COLOR,
      };
    } else if (rule.sourceMatchId !== null) {
      const match = matchById.get(rule.sourceMatchId);
      const container = match ? containerById.get(match.containerId) : undefined;
      if (!match || !container || rule.outcome === null) continue;
      source = {
        kind: "match",
        matchId: match.id,
        containerName: container.name,
        stageName: container.stageName,
        round: match.round,
        label: match.label,
        outcome: rule.outcome,
        entrantAName: match.entrantAId !== null ? (entrantNameById.get(match.entrantAId) ?? null) : null,
        entrantBName: match.entrantBId !== null ? (entrantNameById.get(match.entrantBId) ?? null) : null,
      };
    } else {
      continue;
    }

    let destination: AdminQualificationDestination;
    if (rule.destinationType === "container") {
      const dest = rule.destinationContainerId !== null ? destById.get(rule.destinationContainerId) : undefined;
      if (dest) {
        destination = {
          kind: "container",
          containerId: dest.id,
          containerName: dest.name,
          stageName: dest.stageName,
          tournamentId: dest.tournamentId,
          tournamentName: dest.tournamentName,
        };
      } else {
        // No destination container: only the tournament is known.
        const tournament = rule.destinationTournamentId !== null ? destTournamentById.get(rule.destinationTournamentId) : undefined;
        if (!tournament) continue;
        destination = {
          kind: "container",
          containerId: null,
          containerName: null,
          stageName: null,
          tournamentId: tournament.id,
          tournamentName: tournament.name,
        };
      }
    } else {
      if (rule.placement === null || rule.placementTo === null) continue;
      destination = {
        kind: "placement",
        placement: rule.placement,
        placementTo: rule.placementTo,
        points: rule.points,
        cashPrizeAmount: rule.cashPrizeAmount,
        cashPrizeCurrency: rule.cashPrizeCurrency,
      };
    }

    const results: AdminQualificationResolvedResult[] = resultRows
      .filter((r) => r.qualificationId === rule.id)
      .map((r) => ({ entrantId: r.entrantId, entrantName: entrantNameById.get(r.entrantId) ?? `#${r.entrantId}`, rank: r.rank }))
      .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));

    out.push({ id: rule.id, source, destination, results });
  }

  return out;
}

export type LeaderboardSuggestion = LeaderboardPlacement & { matchLabel: string | null; round: number; containerName: string };
export type LeaderboardBracket = {
  key: string;
  stageName: string;
  /** Ticked when the dialog opens: only the brackets of the last stage that has one decide the final standings. */
  preselected: boolean;
  suggestions: LeaderboardSuggestion[];
};
/** The groups of one set, or the ones of a stage that belong to no set. */
export type GroupSet = { key: string; stageName: string; setName: string | null; groups: { id: number; name: string }[] };
export type AutomaticRuleOptions = { brackets: LeaderboardBracket[]; groupSets: GroupSet[] };

/** What the automatic creation can offer for a tournament. A match outcome that already has a rule is not suggested again. */
export async function getAutomaticRuleOptions(game: GameSlug, tournamentId: number): Promise<AutomaticRuleOptions> {
  const { stages, stageContainers, matches, matchSeeds, bracketEdges, stageQualifications } = gameTables(game);
  const containers = await db
    .select({
      id: stageContainers.id,
      name: stageContainers.name,
      type: stageContainers.containerType,
      parentId: stageContainers.parentId,
      stageId: stages.id,
      stageName: stages.name,
      stageOrder: stages.sequenceOrder,
    })
    .from(stageContainers)
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .where(eq(stages.tournamentId, tournamentId))
    .orderBy(asc(stages.sequenceOrder), ...containerOrderBy(game));
  const containerById = new Map(containers.map((c) => [c.id, c]));

  const groupSets = new Map<string, GroupSet>();
  for (const c of containers) {
    if (c.type !== "group") continue;
    const key = c.parentId !== null ? `set:${c.parentId}` : `stage:${c.stageId}`;
    const set = groupSets.get(key) ?? {
      key,
      stageName: c.stageName,
      setName: c.parentId !== null ? (containerById.get(c.parentId)?.name ?? null) : null,
      groups: [],
    };
    set.groups.push({ id: c.id, name: c.name });
    groupSets.set(key, set);
  }

  const bracketContainerIds = containers.filter((c) => c.type === "bracket").map((c) => c.id);
  const matchRows = bracketContainerIds.length
    ? await db.select().from(matches).where(inArray(matches.containerId, bracketContainerIds)).orderBy(asc(matches.round), asc(matches.id))
    : [];
  if (matchRows.length === 0) return { brackets: [], groupSets: [...groupSets.values()] };

  const matchIds = matchRows.map((m) => m.id);
  const [edges, byeRows, ruleRows] = await Promise.all([
    db.select().from(bracketEdges).where(inArray(bracketEdges.fromMatchId, matchIds)),
    db
      .select({ matchId: matchSeeds.matchId })
      .from(matchSeeds)
      .where(and(inArray(matchSeeds.matchId, matchIds), eq(matchSeeds.sourceType, "bye"))),
    db
      .select({ matchId: stageQualifications.sourceMatchId, outcome: stageQualifications.outcome })
      .from(stageQualifications)
      .where(inArray(stageQualifications.sourceMatchId, matchIds)),
  ]);
  const byes = new Set(byeRows.map((r) => r.matchId));
  const taken = new Set(ruleRows.map((r) => `${r.matchId}:${r.outcome}`));
  const matchById = new Map(matchRows.map((m) => [m.id, m]));
  const stageOfMatch = (id: number) => containerById.get(matchById.get(id)!.containerId)!;
  const perStage = new Map<number, number>();
  for (const m of matchRows) perStage.set(stageOfMatch(m.id).stageId, (perStage.get(stageOfMatch(m.id).stageId) ?? 0) + 1);

  const nodes = matchRows.map((m) => ({ ...m, hasBye: byes.has(m.id) }));
  const links = [
    ...edges,
    ...[...perStage.keys()].flatMap((stageId) =>
      missingThirdPlaceEdges(
        nodes.filter((m) => stageOfMatch(m.id).stageId === stageId),
        edges,
      ),
    ),
  ];

  const found = connectedBrackets(nodes, links).flatMap((bracket) => {
    const stage = stageOfMatch(bracket[0]!.id);
    // A match linked to nothing is only a final when it is the whole stage.
    if (bracket.length === 1 && perStage.get(stage.stageId) !== 1) return [];
    const placements = suggestPlacements(bracket, links);
    if (!placements) return [];
    const suggestions = placements
      .filter((p) => !taken.has(`${p.matchId}:${p.outcome}`))
      .map((p) => {
        const match = matchById.get(p.matchId)!;
        return { ...p, matchLabel: match.label, round: match.round, containerName: stageOfMatch(p.matchId).name };
      });
    return suggestions.length ? [{ key: String(bracket[0]!.id), stageName: stage.stageName, stageOrder: stage.stageOrder, suggestions }] : [];
  });
  const lastStage = Math.max(...found.map((b) => b.stageOrder));

  return {
    brackets: found.sort((a, b) => b.stageOrder - a.stageOrder).map(({ stageOrder, ...bracket }) => ({ ...bracket, preselected: stageOrder === lastStage })),
    groupSets: [...groupSets.values()],
  };
}
