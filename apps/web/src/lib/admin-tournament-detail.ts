/**
 * GC-Stats - admin-tournament-detail
 *
 * Admin queries for a tournament's bracket management page: container
 * options, entrants, and the full stage/container tree with match counts
 * and group entries.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { asc, eq, inArray, sql } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { gameTables } from "@gc-stats/db";
import { buildTree, setChain, type TreeNode, type TreeRow } from "@osthelia/bracket-engine";
import { containerOrderBy } from "@/lib/bracket/container-order";
import { resolveEntrantQualificationSources, type EntrantQualificationSource } from "@/lib/entrant-qualification-source";
import type { GameSlug } from "@gc-stats/db/game";

export type AdminContainerOption = { id: number; name: string; stageName: string; containerType: "bracket" | "group" };

/** Flat list of a tournament's containers (across all its stages), for pickers like the operations page's bulk-create target. */
export async function listTournamentContainerOptions(game: GameSlug, tournamentId: number): Promise<AdminContainerOption[]> {
  const { stages, stageContainers } = gameTables(game);
  const rows = await db
    .select({
      id: stageContainers.id,
      name: stageContainers.name,
      stageName: stages.name,
      containerType: stageContainers.containerType,
      stageOrder: stages.sequenceOrder,
    })
    .from(stageContainers)
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .where(eq(stages.tournamentId, tournamentId))
    .orderBy(asc(stages.sequenceOrder), ...containerOrderBy(game));
  // A set holds containers but is not one a match or an entrant can go in
  return rows.flatMap(({ id, name, stageName, containerType }) => (containerType === "set" ? [] : [{ id, name, stageName, containerType }]));
}

export type AdminEntrantRow = {
  id: number;
  kind: string;
  teamId: number | null;
  displayName: string;
  seed: number | null;
  /** Manual override saved on the entrant (null type with manual on means "no source"). */
  qualificationSourceManual: boolean;
  qualificationSourceType: string | null;
  qualificationSourceTournamentId: number | null;
  qualificationSourcePointTypeId: number | null;
  /** Effective source shown in the table: the manual one, else derived from the qualification rules. */
  qualificationSource: EntrantQualificationSource | null;
  /** Disqualified from the tournament: hidden from its public tables and lists, its matches stay. */
  disqualified: boolean;
};

export async function listTournamentEntrants(game: GameSlug, tournamentId: number): Promise<AdminEntrantRow[]> {
  const { entrants } = gameTables(game);
  const rows = await db
    .select({
      id: entrants.id,
      kind: entrants.kind,
      teamId: entrants.teamId,
      displayName: entrants.displayName,
      seed: entrants.seed,
      qualificationSourceManual: entrants.qualificationSourceManual,
      qualificationSourceType: entrants.qualificationSourceType,
      qualificationSourceTournamentId: entrants.qualificationSourceTournamentId,
      qualificationSourcePointTypeId: entrants.qualificationSourcePointTypeId,
      disqualified: entrants.disqualified,
    })
    .from(entrants)
    .where(eq(entrants.tournamentId, tournamentId))
    .orderBy(asc(entrants.seed), asc(entrants.id));
  const sources = await resolveEntrantQualificationSources(game, db, tournamentId, rows);
  return rows.map((r) => ({ ...r, qualificationSource: sources.get(r.id) ?? null }));
}

export type AdminContainerRow = {
  id: number;
  name: string;
  containerType: "bracket" | "group" | "set";
  /** Sets only. */
  riotClient: "esports" | "region" | null;
  /** Set holding this container, null at the root of the stage (every container of a tournament without sets). */
  parentId: number | null;
  /** Names of the sets above this container, outermost first, joined with " - " (null at the root). */
  setPath: string | null;
  config: unknown;
  status: "pending" | "active" | "completed";
  matchCount: number;
  /** Live or completed matches, the ones a plain delete refuses to wipe. */
  playedMatchCount: number;
  /** group containers only — entrant ids already assigned to `group_entries`. */
  groupEntryEntrantIds: number[];
};

export type AdminStageRow = {
  id: number;
  name: string;
  sequenceOrder: number;
  status: "pending" | "active" | "completed";
  active: boolean;
  /** Explicit, admin-set scheduling window (mirrors V1's `tournament_phases.start_date`/`end_date` —
   *  editable only for the stage itself, never derived from its matches). Either may be set alone. */
  startDate: string | null;
  endDate: string | null;
  liquipediaLink: string | null;
  matchWinPoints: number;
  containers: AdminContainerRow[];
  pickemEnabled: boolean;
  pickemOpensAt: string | null;
  pickemGroupPickMode: "standings" | "matches";
};

/** Display order is kept per parent, so the flat list is walked as a tree (a set is followed by what is inside it). */
function inTreeOrder<T extends { id: number; parentId: number | null; containerType: string }>(rows: T[]): T[] {
  const tree = buildTree(rows.map((row) => ({ id: row.id, parentId: row.parentId, isSet: row.containerType === "set", status: "pending", row })));
  const walk = (nodes: TreeNode<TreeRow<number> & { row: T }>[]): T[] => nodes.flatMap((n) => [n.row.row, ...walk(n.children)]);
  return walk(tree);
}

export async function listTournamentStages(game: GameSlug, tournamentId: number): Promise<AdminStageRow[]> {
  const { stages, stageContainers, matches, groupEntries, pickemStageSettings } = gameTables(game);
  // Everything keyed off the tournament id through subqueries, so it all runs in one round trip.
  const tournamentStageIds = db.select({ id: stages.id }).from(stages).where(eq(stages.tournamentId, tournamentId));
  const tournamentContainerIds = db.select({ id: stageContainers.id }).from(stageContainers).where(inArray(stageContainers.stageId, tournamentStageIds));

  const [stageRows, containerRows, matchCounts, groupEntryRows, pickemRows] = await Promise.all([
    db.select().from(stages).where(eq(stages.tournamentId, tournamentId)).orderBy(asc(stages.sequenceOrder), asc(stages.id)),
    db
      .select()
      .from(stageContainers)
      .where(inArray(stageContainers.stageId, tournamentStageIds))
      .orderBy(...containerOrderBy(game)),
    db
      .select({
        containerId: matches.containerId,
        count: sql<number>`count(*)::int`,
        played: sql<number>`count(*) filter (where ${matches.status} in ('live', 'completed'))::int`,
      })
      .from(matches)
      .where(inArray(matches.containerId, tournamentContainerIds))
      .groupBy(matches.containerId),
    db
      .select({ containerId: groupEntries.containerId, entrantId: groupEntries.entrantId })
      .from(groupEntries)
      .where(inArray(groupEntries.containerId, tournamentContainerIds)),
    db.select().from(pickemStageSettings).where(inArray(pickemStageSettings.stageId, tournamentStageIds)),
  ]);
  if (stageRows.length === 0) return [];

  // Array order is also the bracket layout's lane tie-break (layoutBracket of @osthelia/bracket-engine).
  const countByContainer = new Map(matchCounts.map((r) => [r.containerId, r.count]));
  const playedByContainer = new Map(matchCounts.map((r) => [r.containerId, r.played]));

  const entrantIdsByContainer = new Map<number, number[]>();
  for (const row of groupEntryRows) {
    const list = entrantIdsByContainer.get(row.containerId) ?? [];
    list.push(row.entrantId);
    entrantIdsByContainer.set(row.containerId, list);
  }

  const pickemByStage = new Map(pickemRows.map((r) => [r.stageId, r]));

  const setPathOf = (c: (typeof containerRows)[number], stageRowsOfContainers: typeof containerRows) => {
    const tree = stageRowsOfContainers.map((r) => ({ id: r.id, parentId: r.parentId, isSet: r.containerType === "set", status: r.status }));
    const names = setChain(tree, c.parentId)
      .reverse()
      .map((id) => stageRowsOfContainers.find((r) => r.id === id)!.name);
    return names.length > 0 ? names.join(" - ") : null;
  };

  return stageRows.map((stage) => ({
    id: stage.id,
    name: stage.name,
    sequenceOrder: stage.sequenceOrder,
    status: stage.status,
    active: stage.active,
    startDate: stage.startDate,
    endDate: stage.endDate,
    liquipediaLink: stage.liquipediaLink,
    matchWinPoints: stage.matchWinPoints,
    pickemEnabled: pickemByStage.get(stage.id)?.enabled ?? false,
    pickemOpensAt: pickemByStage.get(stage.id)?.opensAt.toISOString() ?? null,
    pickemGroupPickMode: pickemByStage.get(stage.id)?.groupPickMode ?? "standings",
    containers: inTreeOrder(containerRows.filter((c) => c.stageId === stage.id)).map((c) => ({
      id: c.id,
      name: c.name,
      containerType: c.containerType,
      parentId: c.parentId,
      setPath: setPathOf(
        c,
        containerRows.filter((r) => r.stageId === stage.id),
      ),
      config: c.config,
      status: c.status,
      riotClient: c.riotClient,
      matchCount: countByContainer.get(c.id) ?? 0,
      playedMatchCount: playedByContainer.get(c.id) ?? 0,
      groupEntryEntrantIds: entrantIdsByContainer.get(c.id) ?? [],
    })),
  }));
}
