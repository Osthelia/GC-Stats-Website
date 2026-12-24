/**
 * GC-Stats - open-coverage apply
 *
 * Writes the reviewed snapshot of a link into the tournament tables, in one
 * transaction. Results are written as the site states them: no bracket is
 * generated or propagated here, the site already tells who plays each match.
 * Team rosters over time are never touched, only the roster of the tournament.
 * Players are not chosen here, they are linked when the maps are fetched (see identity.ts).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, inArray, or } from "drizzle-orm";
// adminDb: these reads must see writes made moments earlier.
import { adminDb as db } from "@gc-stats/db/client";
import { openCoverageLinks as links, openCoverageMappings, valorantTables } from "@gc-stats/db";
import { arrangeBracket, BracketError, type ArrangedGroup, type Snapshot } from "@osthelia/open-coverage";
import { logActivity } from "@/lib/activity-log";
import { applyStatusThresholds, syncGroupRecordsFromMatches } from "@/lib/bracket/group-progression";
import { parseGroupConfig } from "@/lib/bracket/config-types";
import { resolveContainerRankQualifications, resolveMatchQualifications } from "@/lib/bracket/qualification-resolution";
import { fillMatchSlotFromSeed, type Tx } from "@/lib/bracket/repository";
import { ensureGameProfile } from "@/lib/person-service";
import { isStarterRole } from "@/lib/roster-roles";
import { normalizeRegion } from "@/lib/tournament-regions";
import {
  countryCodes,
  entrantRole,
  groupConfig,
  mapValues,
  matchOutcome,
  prizePoolText,
  snapshotTeams,
  socialLinks,
  tournamentDates,
  vetoRows,
  type Side,
} from "./convert";
import { loadMappings, saveMapping, type Mappings } from "./mappings";
import { goneMembers, removableContainers } from "./removals";

const GAME = "valorant" as const;
const {
  teams,
  tournaments,
  stages,
  stageContainers,
  entrants,
  entrantMembers,
  groupEntries,
  matches,
  matchSeeds,
  bracketEdges,
  stageQualifications,
  maps,
  mapPlayerStats,
  mapTeamRoundSummary,
  mapRoundsRaw,
  matchVetos,
} = valorantTables;

export type TeamDecision = { mode: "map"; id: number } | { mode: "create" };

export interface ApplyInput {
  /** The snapshot the admin reviewed. */
  hash: string;
  tournament: { mode: "existing"; id: number } | { mode: "create" };
  teams: Record<string, TeamDecision>;
  importBracket: boolean;
  removeMissingPlayers: boolean;
}

export type ApplyFormError = "notFound" | "revoked" | "outdated" | "tournamentHasBracket" | "invalidBracket";
export type ApplyFieldError = "required" | "notFound" | "duplicate" | "forbidden";

export interface ApplyErrors {
  form?: ApplyFormError;
  tournament?: ApplyFieldError;
  teams: Record<string, ApplyFieldError>;
}

export type ApplyResult = { ok: true; tournamentId: number; matchIds: number[]; newMapIds: number[] } | { ok: false; errors: ApplyErrors };

export interface ApplyRights {
  createTeams: boolean;
}

const validId = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;

/** Checks every choice against the snapshot and the database. */
async function validate(input: ApplyInput, snapshot: Snapshot, rights: ApplyRights): Promise<ApplyErrors> {
  const errors: ApplyErrors = { teams: {} };

  if (input.tournament?.mode === "existing") {
    const { id } = input.tournament;
    const [found] = validId(id) ? await db.select({ id: tournaments.id }).from(tournaments).where(eq(tournaments.id, id)).limit(1) : [];
    if (!found) errors.tournament = validId(id) ? "notFound" : "required";
  } else if (input.tournament?.mode !== "create") errors.tournament = "required";

  async function check(decision: TeamDecision | undefined, used: Set<number>): Promise<ApplyFieldError | null> {
    if (decision?.mode === "create") return rights.createTeams ? null : "forbidden";
    if (decision?.mode !== "map" || !validId(decision.id)) return "required";
    if (used.has(decision.id)) return "duplicate";
    used.add(decision.id);
    const [found] = await db.select({ id: teams.id }).from(teams).where(eq(teams.id, decision.id)).limit(1);
    return found ? null : "notFound";
  }

  const usedTeams = new Set<number>();
  for (const { team } of snapshotTeams(snapshot)) {
    const decision = Object.hasOwn(input.teams, team.id) ? input.teams[team.id] : undefined;
    const error = await check(decision, usedTeams);
    if (error) errors.teams[team.id] = error;
  }
  return errors;
}

class ApplyAbort extends Error {
  constructor(readonly code: ApplyFormError) {
    super(code);
  }
}

interface Context {
  tx: Tx;
  siteId: number;
  tournamentId: number;
  actorUserId: string;
  snapshot: Snapshot;
  mappings: Mappings;
}

async function createTournament(tx: Tx, snapshot: Snapshot, actorUserId: string): Promise<number> {
  const source = snapshot.tournament;
  const { matches: sourceMatches } = snapshot.bracket;
  const status =
    sourceMatches.length > 0 && sourceMatches.every((m) => m.status === "completed")
      ? "finished"
      : sourceMatches.some((m) => m.status === "completed" || m.status === "live")
        ? "live"
        : "upcoming";
  const [row] = await tx
    .insert(tournaments)
    .values({
      name: source.name.slice(0, 255),
      region: normalizeRegion(source.region) === "other" ? null : source.region,
      location: source.location?.slice(0, 255) ?? null,
      prizePool: prizePoolText(source),
      description: source.description?.slice(0, 5000) ?? null,
      ...tournamentDates(source),
      status,
      active: true,
      socials: {},
    })
    .returning({ id: tournaments.id });
  await logActivity(
    { game: GAME, subject: "tournament", subjectId: row!.id, event: "created", description: `Created tournament #${row!.id} (${source.name})`, actorUserId },
    tx,
  );
  return row!.id;
}

/** Teams, their entrant in the tournament and its roster. Returns the entrant of each source team. */
async function applyTeams(ctx: Context, input: ApplyInput): Promise<Map<string, number>> {
  const { tx, siteId, tournamentId, actorUserId, snapshot } = ctx;
  const entrantByTeam = new Map<string, number>();

  for (const { team, roster } of snapshotTeams(snapshot)) {
    const decision = input.teams[team.id]!;
    let teamId: number;
    if (decision.mode === "map") teamId = decision.id;
    else {
      const [row] = await tx
        .insert(teams)
        .values({
          name: team.name.slice(0, 255),
          shortName: team.shortName?.slice(0, 10) ?? null,
          ...countryCodes(team.countries),
          socials: socialLinks(team.socials, "team"),
          isActive: true,
        })
        .returning({ id: teams.id });
      teamId = row!.id;
      await logActivity(
        { game: GAME, subject: "team", subjectId: teamId, event: "created", description: `Created team #${teamId} (${team.name})`, actorUserId },
        tx,
      );
    }
    await saveMapping(tx, siteId, "team", team.id, teamId);

    const [existing] = await tx
      .select({ id: entrants.id })
      .from(entrants)
      .where(and(eq(entrants.tournamentId, tournamentId), eq(entrants.teamId, teamId)))
      .limit(1);
    // A side applied before its team was known is a placeholder, it becomes the entrant of the team
    const sideIds = snapshot.bracket.matches.flatMap((m) => [m.teamA, m.teamB]).flatMap((side) => (side?.teamId === team.id ? [side.entrantId] : []));
    const placeholderId = sideIds.map((id) => ctx.mappings.entrant.get(id)).find((id) => id !== undefined);
    let entrantId = existing?.id;
    if (entrantId === undefined && placeholderId !== undefined) {
      const [converted] = await tx
        .update(entrants)
        .set({ kind: "team", teamId, displayName: team.name.slice(0, 255) })
        .where(and(eq(entrants.id, placeholderId), eq(entrants.tournamentId, tournamentId), eq(entrants.kind, "placeholder")))
        .returning({ id: entrants.id });
      entrantId = converted?.id;
    }
    entrantId ??= (
      await tx
        .insert(entrants)
        .values({ tournamentId, kind: "team", teamId, displayName: team.name.slice(0, 255) })
        .returning({ id: entrants.id })
    )[0]!.id;
    entrantByTeam.set(team.id, entrantId);

    // Only the people already known from this site, the others are added when the maps are fetched
    const members = await tx.select().from(entrantMembers).where(eq(entrantMembers.entrantId, entrantId));
    for (const member of roster) {
      const personId = ctx.mappings.player.get(member.playerId);
      if (personId === undefined) continue;
      await ensureGameProfile(tx, GAME, personId);
      const role = entrantRole(member);
      const current = members.filter((m) => m.personId === personId);
      // The site knows no in-game leader, the one set here stays
      if (current.some((m) => m.role === role || (role === "player" && m.role === "player-igl"))) continue;
      if (current.length > 0) await tx.delete(entrantMembers).where(and(eq(entrantMembers.entrantId, entrantId), eq(entrantMembers.personId, personId)));
      await tx
        .insert(entrantMembers)
        .values({ entrantId, personId, role, isStarter: isStarterRole(role) })
        .onConflictDoNothing();
    }

    if (input.removeMissingPlayers) {
      const gone = goneMembers(snapshot, team.id, ctx.mappings, members).map((m) => m.id);
      if (gone.length > 0) await tx.delete(entrantMembers).where(inArray(entrantMembers.id, gone));
    }
  }
  return entrantByTeam;
}

/** Entrant of each side of the source bracket, a placeholder for one that is no registered team. */
async function applyEntrants(ctx: Context, entrantByTeam: Map<string, number>): Promise<Map<string, number>> {
  const { tx, siteId, tournamentId, snapshot, mappings } = ctx;
  const known = new Set((await tx.select({ id: entrants.id }).from(entrants).where(eq(entrants.tournamentId, tournamentId))).map((e) => e.id));
  const result = new Map<string, number>();
  const sides = snapshot.bracket.matches.flatMap((m) => [m.teamA, m.teamB]).filter((side) => side !== null);
  for (const side of sides) {
    if (result.has(side.entrantId)) continue;
    let id = side.teamId ? entrantByTeam.get(side.teamId) : undefined;
    if (id === undefined) {
      const mapped = mappings.entrant.get(side.entrantId);
      id = mapped !== undefined && known.has(mapped) ? mapped : undefined;
    }
    id ??= (
      await tx
        .insert(entrants)
        .values({ tournamentId, kind: "placeholder", displayName: side.name.slice(0, 255) })
        .returning({ id: entrants.id })
    )[0]!.id;
    result.set(side.entrantId, id);
    await saveMapping(tx, siteId, "entrant", side.entrantId, id);
  }
  return result;
}

/** Stages and groups. Returns the stage of each source stage and the container of each source group. */
async function applyStructure(ctx: Context, groups: ArrangedGroup[]) {
  const { tx, siteId, tournamentId, snapshot, mappings } = ctx;
  const ownStages = (await tx.select({ id: stages.id }).from(stages).where(eq(stages.tournamentId, tournamentId))).map((s) => s.id);
  const mappedStages = new Set(mappings.stage.values());
  // A bracket built here would be doubled
  if (ownStages.some((id) => !mappedStages.has(id))) throw new ApplyAbort("tournamentHasBracket");

  const stageIds = new Map<string, number>();
  for (const stage of snapshot.bracket.stages) {
    const values = { name: stage.name.slice(0, 255), sequenceOrder: stage.order, status: stage.status };
    let id = mappings.stage.get(stage.id);
    if (id !== undefined && ownStages.includes(id)) await tx.update(stages).set(values).where(eq(stages.id, id));
    else
      id = (
        await tx
          .insert(stages)
          .values({ tournamentId, ...values })
          .returning({ id: stages.id })
      )[0]!.id;
    stageIds.set(stage.id, id);
    await saveMapping(tx, siteId, "stage", stage.id, id);
  }

  const current = new Map(
    stageIds.size === 0
      ? []
      : (
          await tx
            .select()
            .from(stageContainers)
            .where(inArray(stageContainers.stageId, [...stageIds.values()]))
        ).map((c) => [c.id, c]),
  );
  const containerIds = new Map<string, number>();
  for (const [order, group] of groups.entries()) {
    const mapped = mappings.group.get(group.id);
    const existing = mapped !== undefined ? current.get(mapped) : undefined;
    const values = {
      stageId: stageIds.get(group.stageId)!,
      name: group.name.slice(0, 255),
      containerType: group.type,
      config: group.type === "group" ? groupConfig(group, existing?.config as Record<string, unknown> | undefined) : (existing?.config ?? {}),
      status: group.status,
      displayOrder: order,
    };
    let id = existing?.id;
    if (id !== undefined) await tx.update(stageContainers).set(values).where(eq(stageContainers.id, id));
    else id = (await tx.insert(stageContainers).values(values).returning({ id: stageContainers.id }))[0]!.id;
    containerIds.set(group.id, id);
    await saveMapping(tx, siteId, "group", group.id, id);
  }
  for (const group of groups) {
    await tx
      .update(stageContainers)
      .set({ parentId: group.parentId ? containerIds.get(group.parentId)! : null })
      .where(eq(stageContainers.id, containerIds.get(group.id)!));
  }
  return { stageIds, containerIds };
}

async function tournamentContainers(tx: Tx, tournamentId: number) {
  return tx
    .select({ id: stageContainers.id, parentId: stageContainers.parentId, stageId: stageContainers.stageId })
    .from(stageContainers)
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .where(eq(stages.tournamentId, tournamentId));
}

/** Returns the match of each source match, and those whose local result was kept. */
async function applyMatches(ctx: Context, containerIds: Map<string, number>, entrantIds: Map<string, number>) {
  const { tx, siteId, tournamentId, snapshot, mappings } = ctx;
  // Every container of the tournament: the site may move a match to another group, or drop a whole group
  const containers = (await tournamentContainers(tx, tournamentId)).map((c) => c.id);
  const current = new Map(
    containers.length === 0 ? [] : (await tx.select().from(matches).where(inArray(matches.containerId, containers))).map((m) => [m.id, m]),
  );
  const results = new Map(snapshot.results.map((r) => [r.match.id, r]));
  const matchIds = new Map<string, number>();
  const keptLocal = new Set<string>();

  for (const match of snapshot.bracket.matches) {
    // The reset of a grand final only exists once it is played
    if (match.ifNecessary && match.status === "pending" && !match.teamA && !match.teamB) continue;
    const result = results.get(match.id);
    const outcome = matchOutcome(match, result?.games ?? []);
    const entrantAId = match.teamA ? entrantIds.get(match.teamA.entrantId)! : null;
    const entrantBId = match.teamB ? entrantIds.get(match.teamB.entrantId)! : null;
    const mapped = mappings.match.get(match.id);
    const existing = mapped !== undefined ? current.get(mapped) : undefined;
    const status = match.status === "ready" ? ("pending" as const) : match.status;
    const values = {
      containerId: containerIds.get(match.groupId)!,
      round: match.round,
      label: match.label.slice(0, 255),
      bestOf: match.bestOf,
      scheduledAt: match.scheduledAt ? new Date(match.scheduledAt) : null,
      entrantAId,
      entrantBId,
    };
    const resultValues = {
      status,
      scoreA: outcome.scoreA,
      scoreB: outcome.scoreB,
      winnerId: outcome.winner === "a" ? entrantAId : outcome.winner === "b" ? entrantBId : null,
      isForfeit: outcome.isForfeit,
    };
    // A result entered here stays until the site has one of its own, or corrects it
    const keepLocal = existing?.status === "completed" && status !== "completed" && !result?.corrections.length;
    if (keepLocal) keptLocal.add(match.id);
    let id = existing?.id;
    if (id !== undefined) {
      await tx
        .update(matches)
        // A kept result stays with the teams that played it
        .set(
          keepLocal
            ? { ...values, entrantAId: existing!.entrantAId ?? entrantAId, entrantBId: existing!.entrantBId ?? entrantBId }
            : { ...values, ...resultValues },
        )
        .where(eq(matches.id, id));
    } else {
      id = (
        await tx
          .insert(matches)
          .values({ ...values, ...resultValues })
          .returning({ id: matches.id })
      )[0]!.id;
    }
    matchIds.set(match.id, id);
    await saveMapping(tx, siteId, "match", match.id, id);
  }

  // Matches the site removed, only those nothing happened in
  const kept = new Set(matchIds.values());
  for (const [externalId, id] of mappings.match) {
    const match = current.get(id);
    if (!match || kept.has(id) || match.status !== "pending") continue;
    const [map] = await tx.select({ id: maps.id }).from(maps).where(eq(maps.matchId, id)).limit(1);
    if (map) continue;
    await tx.delete(matches).where(eq(matches.id, id));
    await tx
      .delete(openCoverageMappings)
      .where(and(eq(openCoverageMappings.siteId, siteId), eq(openCoverageMappings.kind, "match"), eq(openCoverageMappings.externalId, externalId)));
  }
  return { matchIds, keptLocal };
}

/** Deletes the groups and stages the site removed or re-created, unless matches are left in them or qualification rules use them. */
async function removeStaleStructure(ctx: Context, stageIds: Map<string, number>, containerIds: Map<string, number>): Promise<void> {
  const { tx, siteId, tournamentId } = ctx;
  const containers = await tournamentContainers(tx, tournamentId);
  const ids = containers.map((c) => c.id);
  // Only what the import created may go, a group added here stays
  const imported = new Set(ctx.mappings.group.values());
  const occupied = new Set<number | null>(ids.filter((id) => !imported.has(id)));
  if (ids.length > 0) {
    for (const row of await tx.select({ id: matches.containerId }).from(matches).where(inArray(matches.containerId, ids))) occupied.add(row.id);
    const rules = await tx
      .select({ source: stageQualifications.sourceContainerId, destination: stageQualifications.destinationContainerId })
      .from(stageQualifications)
      .where(or(inArray(stageQualifications.sourceContainerId, ids), inArray(stageQualifications.destinationContainerId, ids)));
    for (const rule of rules) occupied.add(rule.source).add(rule.destination);
  }

  const gone = removableContainers(containers, new Set(containerIds.values()), occupied);
  if (gone.length > 0) {
    await tx.delete(stageContainers).where(inArray(stageContainers.id, gone));
    await tx
      .delete(openCoverageMappings)
      .where(and(eq(openCoverageMappings.siteId, siteId), eq(openCoverageMappings.kind, "group"), inArray(openCoverageMappings.localId, gone)));
  }

  const importedStages = new Set(ctx.mappings.stage.values());
  const used = new Set([...stageIds.values(), ...containers.filter((c) => !gone.includes(c.id)).map((c) => c.stageId)]);
  const goneStages = (await tx.select({ id: stages.id }).from(stages).where(eq(stages.tournamentId, tournamentId)))
    .map((s) => s.id)
    .filter((id) => !used.has(id) && importedStages.has(id));
  if (goneStages.length > 0) {
    await tx.delete(stages).where(inArray(stages.id, goneStages));
    await tx
      .delete(openCoverageMappings)
      .where(and(eq(openCoverageMappings.siteId, siteId), eq(openCoverageMappings.kind, "stage"), inArray(openCoverageMappings.localId, goneStages)));
  }
}

/** Where the entrants of the matches and groups come from. */
async function applyEdges(ctx: Context, containerIds: Map<string, number>, matchIds: Map<string, number>): Promise<void> {
  const { tx, snapshot } = ctx;
  const ids = [...matchIds.values()];
  if (ids.length === 0) return;
  await tx.delete(bracketEdges).where(inArray(bracketEdges.toMatchId, ids));
  await tx.delete(matchSeeds).where(inArray(matchSeeds.matchId, ids));
  for (const { from, to } of snapshot.bracket.edges) {
    // GC Stats has no feed into a whole group, its matches come with their teams
    if (!("matchId" in to)) continue;
    const toMatchId = matchIds.get(to.matchId);
    if (toMatchId === undefined) continue;
    if ("matchId" in from) {
      const fromMatchId = matchIds.get(from.matchId);
      if (fromMatchId !== undefined) await tx.insert(bracketEdges).values({ fromMatchId, fromResult: from.result, toMatchId, toSlot: to.slot });
      continue;
    }
    const seed =
      "groupId" in from
        ? { sourceType: "group_rank" as const, sourceRef: { containerId: containerIds.get(from.groupId)!, rank: from.rank } }
        : "seed" in from
          ? { sourceType: "seed" as const, sourceRef: { seed: from.seed } }
          : { sourceType: "bye" as const, sourceRef: {} };
    await tx.insert(matchSeeds).values({ matchId: toMatchId, slot: to.slot, ...seed });
  }
}

/** Refills the slots fed by a completed match, for a result the site does not have yet. Only empty slots are written. */
async function propagateResults(ctx: Context, matchIds: Map<string, number>): Promise<void> {
  const { tx } = ctx;
  const ids = [...matchIds.values()];
  if (ids.length === 0) return;
  const rows = await tx
    .select({ edge: bracketEdges, source: matches })
    .from(bracketEdges)
    .innerJoin(matches, eq(matches.id, bracketEdges.fromMatchId))
    .where(and(inArray(bracketEdges.toMatchId, ids), eq(matches.status, "completed")));
  for (const { edge, source } of rows) {
    if (source.winnerId === null) continue;
    const loserId = source.winnerId === source.entrantAId ? source.entrantBId : source.entrantAId;
    const entrantId = edge.fromResult === "winner" ? source.winnerId : loserId;
    if (entrantId !== null) await fillMatchSlotFromSeed(GAME, tx, edge.toMatchId, edge.toSlot, entrantId);
  }
}

async function purgeMapStats(tx: Tx, mapIds: number[]): Promise<void> {
  if (mapIds.length === 0) return;
  await tx.delete(mapPlayerStats).where(inArray(mapPlayerStats.mapId, mapIds));
  await tx.delete(mapTeamRoundSummary).where(inArray(mapTeamRoundSummary.mapId, mapIds));
  // Cascades to the kills, loadouts and positions
  await tx.delete(mapRoundsRaw).where(inArray(mapRoundsRaw.mapId, mapIds));
}

const riotId = (game: { refs: Record<string, string> }): string | null => {
  const id = game.refs["riot.matchId"];
  return id && /^[A-Za-z0-9_-]{1,100}$/.test(id) ? id : null;
};

/** Maps and veto of each result. Returns the maps with a Riot game whose statistics are still to be fetched. */
async function applyResults(ctx: Context, matchIds: Map<string, number>, keptLocal: Set<string>): Promise<number[]> {
  const { tx, snapshot } = ctx;
  const newMapIds: number[] = [];

  for (const result of snapshot.results) {
    const matchId = matchIds.get(result.match.id);
    if (matchId === undefined || keptLocal.has(result.match.id)) continue;
    const [match] = await tx.select().from(matches).where(eq(matches.id, matchId)).limit(1);
    const entrantOf = (side: Side) => (side === "a" ? match!.entrantAId : match!.entrantBId);

    const veto = vetoRows(result.veto);
    const replaceVeto = veto.length > 0 && match!.entrantAId !== null && match!.entrantBId !== null;
    // A site without a veto says nothing about the one entered here, unless it reset the result
    if (replaceVeto || result.corrections.some((c) => c.code === "reset")) await tx.delete(matchVetos).where(eq(matchVetos.matchId, matchId));
    if (replaceVeto) {
      await tx.insert(matchVetos).values(
        veto.map((row, index) => ({
          matchId,
          entrantId: entrantOf(row.team)!,
          mapName: row.mapName,
          type: row.type,
          order: index + 1,
          side: row.side,
          sidePickedByEntrantId: row.sidePickedBy ? entrantOf(row.sidePickedBy) : null,
        })),
      );
    }

    const current = await tx.select().from(maps).where(eq(maps.matchId, matchId));
    const withStats = new Set(
      current.length === 0
        ? []
        : (
            await tx
              .selectDistinct({ mapId: mapPlayerStats.mapId })
              .from(mapPlayerStats)
              .where(
                inArray(
                  mapPlayerStats.mapId,
                  current.map((m) => m.id),
                ),
              )
          ).map((r) => r.mapId),
    );

    // Maps the site says were linked to the wrong game: what was read from Riot for them is about another one. A merged id
    // ("GCS-...") was built here from the right games.
    const gamesError = result.corrections.some((c) => c.code === "games_error");
    const replaced = new Set(
      current
        .filter((m) => {
          const game = result.games.find((g) => g.number === m.order);
          const id = game && riotId(game);
          return gamesError && !!id && !!m.apiMatchId && id !== m.apiMatchId && !m.apiMatchId.startsWith("GCS-");
        })
        .map((m) => m.id),
    );
    if (replaced.size > 0) {
      await purgeMapStats(tx, [...replaced]);
      // Freed first, so games that only changed places can take each other's id
      await tx
        .update(maps)
        .set({ apiMatchId: null })
        .where(inArray(maps.id, [...replaced]));
    }

    for (const game of result.games) {
      const found = current.find((m) => m.order === game.number);
      const existing = found && replaced.has(found.id) ? { ...found, apiMatchId: null, mapName: null } : found;
      // Statistics read from Riot are the reference
      if (existing && withStats.has(existing.id) && !replaced.has(existing.id)) continue;
      let apiMatchId = riotId(game);
      if (apiMatchId) {
        const [taken] = await tx.select({ id: maps.id }).from(maps).where(eq(maps.apiMatchId, apiMatchId)).limit(1);
        if (taken && taken.id !== existing?.id) apiMatchId = null;
      }
      const values = { ...mapValues(game, existing, result.corrections.length > 0), apiMatchId: apiMatchId ?? existing?.apiMatchId ?? null };
      let id = existing?.id;
      if (id !== undefined) await tx.update(maps).set(values).where(eq(maps.id, id));
      else
        id = (
          await tx
            .insert(maps)
            .values({ matchId, order: game.number, ...values })
            .returning({ id: maps.id })
        )[0]!.id;
      if (values.apiMatchId && values.isCompleted) newMapIds.push(id);
    }

    // A corrected series may have fewer games
    if (result.corrections.length > 0) {
      const numbers = new Set(result.games.map((g) => g.number));
      // Statistics keep a map, unless the site says its games were wrong
      const extra = current.filter((m) => !numbers.has(m.order) && (gamesError || !withStats.has(m.id))).map((m) => m.id);
      await purgeMapStats(tx, extra);
      if (extra.length > 0) await tx.delete(maps).where(inArray(maps.id, extra));
    }
  }
  return newMapIds;
}

async function applyStandings(ctx: Context, groups: ArrangedGroup[], containerIds: Map<string, number>, entrantIds: Map<string, number>) {
  const { tx } = ctx;
  for (const group of groups) {
    if (group.type !== "group") continue;
    const containerId = containerIds.get(group.id)!;
    const sides = group.rounds.flatMap((r) => r.matches).flatMap((m) => [m.teamA?.entrantId, m.teamB?.entrantId]);
    const listed = new Set(
      [...group.standings.map((s) => s.entrantId), ...sides].flatMap((externalId) => {
        const id = externalId ? entrantIds.get(externalId) : undefined;
        return id === undefined ? [] : [id];
      }),
    );
    const current = await tx.select().from(groupEntries).where(eq(groupEntries.containerId, containerId));
    const gone = current.filter((e) => !listed.has(e.entrantId)).map((e) => e.id);
    if (gone.length > 0) await tx.delete(groupEntries).where(inArray(groupEntries.id, gone));
    const present = new Set(current.map((e) => e.entrantId));
    const added = [...listed].filter((id) => !present.has(id));
    if (added.length > 0) await tx.insert(groupEntries).values(added.map((entrantId) => ({ containerId, entrantId })));

    await syncGroupRecordsFromMatches(GAME, tx, containerId);
    const [container] = await tx.select().from(stageContainers).where(eq(stageContainers.id, containerId));
    const config = parseGroupConfig(container!.config);
    if (config.type === "swiss") await applyStatusThresholds(GAME, tx, containerId, config);
    if (container!.status === "completed") await resolveContainerRankQualifications(GAME, tx, container!);
  }
}

export async function applyLink(linkId: number, input: ApplyInput, rights: ApplyRights, actorUserId: string): Promise<ApplyResult> {
  const fail = (form: ApplyFormError): ApplyResult => ({ ok: false, errors: { form, teams: {} } });
  const [link] = await db.select().from(links).where(eq(links.id, linkId)).limit(1);
  if (!link?.snapshot) return fail("notFound");
  if (link.status !== "active") return fail("revoked");
  if (link.snapshotHash !== input.hash) return fail("outdated");
  const snapshot = link.snapshot as Snapshot;

  // Once applied, a link keeps its tournament
  const choice = link.tournamentId ? ({ mode: "existing", id: link.tournamentId } as const) : input.tournament;
  const errors = await validate({ ...input, tournament: choice }, snapshot, rights);
  if (errors.tournament || Object.keys(errors.teams).length > 0) return { ok: false, errors };

  let groups: ArrangedGroup[] = [];
  if (input.importBracket) {
    try {
      groups = arrangeBracket(snapshot.bracket);
    } catch (error) {
      if (error instanceof BracketError) return fail("invalidBracket");
      throw error;
    }
  }

  try {
    return await db.transaction(async (tx): Promise<ApplyResult> => {
      // Two admins applying the same link wait for each other, the second one sees what the first wrote
      const [locked] = await tx.select().from(links).where(eq(links.id, linkId)).for("update");
      if (!locked) throw new ApplyAbort("notFound");
      if (locked.status !== "active") throw new ApplyAbort("revoked");
      if (locked.snapshotHash !== input.hash) throw new ApplyAbort("outdated");
      const tournamentId = locked.tournamentId ?? (choice.mode === "existing" ? choice.id : await createTournament(tx, snapshot, actorUserId));
      const ctx: Context = { tx, siteId: link.siteId, tournamentId, actorUserId, snapshot, mappings: await loadMappings(link.siteId, tx) };

      const entrantByTeam = await applyTeams(ctx, input);
      let matchIds = new Map<string, number>();
      let newMapIds: number[] = [];
      if (input.importBracket) {
        const entrantIds = await applyEntrants(ctx, entrantByTeam);
        const { stageIds, containerIds } = await applyStructure(ctx, groups);
        const applied = await applyMatches(ctx, containerIds, entrantIds);
        matchIds = applied.matchIds;
        await removeStaleStructure(ctx, stageIds, containerIds);
        await applyEdges(ctx, containerIds, matchIds);
        await propagateResults(ctx, matchIds);
        newMapIds = await applyResults(ctx, matchIds, applied.keptLocal);
        await applyStandings(ctx, groups, containerIds, entrantIds);
        // Does nothing for a match that is not completed, one completed only here included
        for (const id of matchIds.values()) await resolveMatchQualifications(GAME, tx, id);
      }

      await tx
        .update(links)
        // Without the bracket, the link keeps its changes to apply
        .set({ tournamentId, appliedAt: new Date(), ...(input.importBracket ? { appliedHash: input.hash } : {}) })
        .where(eq(links.id, linkId));
      await logActivity(
        {
          game: GAME,
          subject: "tournament",
          subjectId: tournamentId,
          event: "updated",
          description: `Applied coverage data of "${snapshot.tournament.name}" to tournament #${tournamentId}`,
          actorUserId,
          properties: { section: "coverage", linkId, importBracket: input.importBracket, removeMissingPlayers: input.removeMissingPlayers },
        },
        tx,
      );
      return { ok: true, tournamentId, matchIds: [...matchIds.values()], newMapIds };
    });
  } catch (error) {
    if (error instanceof ApplyAbort) return fail(error.code);
    throw error;
  }
}
