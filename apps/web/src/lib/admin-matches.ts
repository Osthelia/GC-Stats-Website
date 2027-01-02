/**
 * GC-Stats - admin-matches
 *
 * Admin queries for the tournament bracket/match management pages: match
 * lists and detail, per-match maps, entrant roster, per-map player stats
 * and veto history.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { cache } from "react";
import { and, asc, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { adminDb as db } from "@gc-stats/db/client";
import { qualifiedColumn } from "@/lib/db-search";
import { compareMatchPlayers } from "@/lib/match-player-order";
import { gameTables, leagueTablesOf, valorantTables, valorantTablesOf } from "@gc-stats/db";
import type { GameSlug } from "@gc-stats/db/game";
import { blueEntrantOf, type LeagueSide } from "@gc-stats/lol-stats-engine";
import { buildFromStored, type LeagueLineupStats, type LineupBuild } from "@/lib/league-lineup-rules";
import { forfeitWinnerId } from "@/lib/forfeit-winner";
import { ENTRANT_PLAYER_ROLES } from "@/lib/roster-roles";

export type AdminMatchListRow = {
  id: number;
  containerId: number;
  containerName: string;
  stageName: string;
  round: number;
  label: string | null;
  bestOf: number;
  status: "pending" | "live" | "completed";
  entrantAId: number | null;
  entrantAName: string | null;
  entrantBId: number | null;
  entrantBName: string | null;
  scoreA: number | null;
  scoreB: number | null;
  forfeitWinnerId: number | null;
  scheduledAt: string | null;
  patch: string | null;
};

/** Flat list of every match in a tournament (across all stages/containers) — replaces V1's separate `/admin/tournaments/{t}/matches` page, folded into the bracket management page instead (2026-09-01). */
export async function listTournamentMatches(game: GameSlug, tournamentId: number): Promise<AdminMatchListRow[]> {
  const { matches, entrants, stageContainers, stages } = gameTables(game);
  const entrantA = alias(entrants, "entrant_a");
  const entrantB = alias(entrants, "entrant_b");
  const rows = await db
    .select({
      match: matches,
      forfeitWinnerId: forfeitWinnerId(game),
      containerName: stageContainers.name,
      stageName: stages.name,
      entrantAName: entrantA.displayName,
      entrantBName: entrantB.displayName,
    })
    .from(matches)
    .innerJoin(stageContainers, eq(stageContainers.id, matches.containerId))
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .leftJoin(entrantA, eq(entrantA.id, matches.entrantAId))
    .leftJoin(entrantB, eq(entrantB.id, matches.entrantBId))
    .where(eq(stages.tournamentId, tournamentId))
    .orderBy(asc(matches.containerId), asc(matches.round), asc(matches.id));

  return rows.map(({ match: m, forfeitWinnerId, containerName, stageName, entrantAName, entrantBName }) => ({
    id: m.id,
    containerId: m.containerId,
    containerName,
    stageName,
    round: m.round,
    label: m.label,
    bestOf: m.bestOf,
    status: m.status,
    entrantAId: m.entrantAId,
    entrantAName,
    entrantBId: m.entrantBId,
    entrantBName,
    scoreA: m.scoreA,
    scoreB: m.scoreB,
    forfeitWinnerId,
    scheduledAt: m.scheduledAt ? m.scheduledAt.toISOString() : null,
    patch: m.patch,
  }));
}

export type AdminMatchDetail = {
  id: number;
  tournamentId: number;
  containerId: number;
  containerName: string;
  stageId: number;
  stageName: string;
  round: number;
  label: string | null;
  bestOf: number;
  status: "pending" | "live" | "completed";
  entrantAId: number | null;
  entrantBId: number | null;
  scoreA: number | null;
  scoreB: number | null;
  winnerId: number | null;
  forfeitWinnerId: number | null;
  scheduledAt: string | null;
  patch: string | null;
  isForfeit: boolean;
  /** Whether the match belongs to a group (Swiss, round robin), the only place a double forfeit is allowed. */
  inGroup: boolean;
};

// Cached per request: generateMetadata and the page both read it.
export const getAdminMatch = cache(async (game: GameSlug, matchId: number): Promise<AdminMatchDetail | null> => {
  const { matches, stageContainers, stages } = gameTables(game);
  const [row] = await db
    .select({
      id: matches.id,
      containerId: matches.containerId,
      containerName: stageContainers.name,
      stageId: stages.id,
      stageName: stages.name,
      tournamentId: stages.tournamentId,
      round: matches.round,
      label: matches.label,
      bestOf: matches.bestOf,
      status: matches.status,
      entrantAId: matches.entrantAId,
      entrantBId: matches.entrantBId,
      scoreA: matches.scoreA,
      scoreB: matches.scoreB,
      winnerId: matches.winnerId,
      forfeitWinnerId: forfeitWinnerId(game),
      scheduledAt: matches.scheduledAt,
      patch: matches.patch,
      isForfeit: matches.isForfeit,
      containerType: stageContainers.containerType,
    })
    .from(matches)
    .innerJoin(stageContainers, eq(stageContainers.id, matches.containerId))
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .where(eq(matches.id, matchId));
  if (!row) return null;
  const { containerType, ...match } = row;
  return { ...match, inGroup: containerType === "group", scheduledAt: row.scheduledAt ? row.scheduledAt.toISOString() : null };
});

export type AdminMapRow = {
  id: number;
  matchId: number;
  apiMatchId: string | null;
  mapName: string | null;
  teamAScore: number | null;
  teamBScore: number | null;
  order: number;
  isCompleted: boolean;
  isForfeit: boolean;
  note: string | null;
};

export async function listMatchMaps(matchId: number): Promise<AdminMapRow[]> {
  const { maps } = valorantTables;
  return db
    .select({
      id: maps.id,
      matchId: maps.matchId,
      apiMatchId: maps.apiMatchId,
      mapName: maps.mapName,
      teamAScore: maps.teamAScore,
      teamBScore: maps.teamBScore,
      order: maps.order,
      isCompleted: maps.isCompleted,
      isForfeit: maps.isForfeit,
      note: maps.note,
    })
    .from(maps)
    .where(eq(maps.matchId, matchId))
    .orderBy(asc(maps.order), asc(maps.id));
}

/** "unplaced": the champions are known (from an import), but some picks have no place in the draft order yet. */
export type LeagueDraftState = "none" | "unplaced" | "set";

export type AdminLeagueGameRow = {
  id: number;
  order: number;
  winnerEntrantId: number | null;
  isCompleted: boolean;
  isForfeit: boolean;
  apiMatchId: string | null;
  /** Where the game came from: "leaguepedia" or "riot". Null for a game entered by hand. */
  source: string | null;
  note: string | null;
  /** A re-import found champions in the import that the saved draft does not have. */
  draftImportDiffers: boolean;
  draftState: LeagueDraftState;
};

/** The games of a LoL series, in order, for the admin match page. */
export async function listLeagueMatchGames(matchId: number): Promise<AdminLeagueGameRow[]> {
  const { games, gameDraft } = leagueTablesOf("lol");
  const gameId = qualifiedColumn(games, "id");
  return db
    .select({
      id: games.id,
      order: games.order,
      winnerEntrantId: games.winnerEntrantId,
      isCompleted: games.isCompleted,
      isForfeit: games.isForfeit,
      apiMatchId: games.apiMatchId,
      source: games.source,
      note: games.note,
      draftImportDiffers: games.draftImportDiffers,
      draftState: sql<LeagueDraftState>`case
        when not exists (select 1 from ${gameDraft} gd where gd.game_id = ${gameId}) then 'none'
        when exists (select 1 from ${gameDraft} gd where gd.game_id = ${gameId} and gd.type = 'pick' and gd."order" is null) then 'unplaced'
        else 'set'
      end`,
    })
    .from(games)
    .where(eq(games.matchId, matchId))
    .orderBy(asc(games.order), asc(games.id));
}

/** Single map lookup for the dedicated admin map page (`.../matches/{matchId}/maps/{mapId}`). */
export const getAdminMap = cache(async (mapId: number): Promise<AdminMapRow | null> => {
  const { maps } = valorantTables;
  const [row] = await db
    .select({
      id: maps.id,
      matchId: maps.matchId,
      apiMatchId: maps.apiMatchId,
      mapName: maps.mapName,
      teamAScore: maps.teamAScore,
      teamBScore: maps.teamBScore,
      order: maps.order,
      isCompleted: maps.isCompleted,
      isForfeit: maps.isForfeit,
      note: maps.note,
    })
    .from(maps)
    .where(eq(maps.id, mapId))
    .limit(1);
  return row ?? null;
});

export type AdminRosterMember = { id: number; handle: string; isStarter: boolean };

const ROSTER_BENCH_ROLES = ["sub", "stand_in"];

/** Players of this tournament entry: the locked `entrant_members`, else the team roster at the match date (tournament dates when unscheduled). Player pool for the manual scoreboard form. */
export async function getEntrantRoster(game: GameSlug, entrantId: number, playedAt: string | null): Promise<AdminRosterMember[]> {
  const { entrantMembers, people, entrants, rosterMemberships, tournaments } = gameTables(game);
  const locked = await db
    .select({ id: people.id, handle: people.handle, role: entrantMembers.role, isStarter: entrantMembers.isStarter })
    .from(entrantMembers)
    .innerJoin(people, eq(people.id, entrantMembers.personId))
    .where(and(eq(entrantMembers.entrantId, entrantId), inArray(entrantMembers.role, ENTRANT_PLAYER_ROLES)))
    .orderBy(asc(people.handle));

  const rows =
    locked.length > 0
      ? locked.map((r) => ({ ...r, isStarter: r.isStarter && !ROSTER_BENCH_ROLES.includes(r.role) }))
      : (
          await db
            .select({ id: people.id, handle: people.handle, role: rosterMemberships.role })
            .from(entrants)
            .innerJoin(tournaments, eq(tournaments.id, entrants.tournamentId))
            .innerJoin(rosterMemberships, eq(rosterMemberships.teamId, entrants.teamId))
            .innerJoin(people, eq(people.id, rosterMemberships.personId))
            .where(
              and(
                eq(entrants.id, entrantId),
                inArray(rosterMemberships.role, ENTRANT_PLAYER_ROLES),
                playedAt
                  ? sql`${rosterMemberships.period} @> ${playedAt}::timestamptz::date`
                  : sql`${rosterMemberships.period} && daterange(${tournaments.startDate}::date, ${tournaments.endDate}::date, '[]')`,
              ),
            )
            .orderBy(asc(people.handle))
        ).map((r) => ({ ...r, isStarter: !ROSTER_BENCH_ROLES.includes(r.role) }));

  const byPerson = new Map<number, AdminRosterMember>();
  for (const r of rows) {
    const seen = byPerson.get(r.id);
    byPerson.set(r.id, { id: r.id, handle: r.handle, isStarter: (seen?.isStarter ?? false) || r.isStarter });
  }
  return [...byPerson.values()];
}

export type AdminMapPlayerStatRow = {
  personId: number | null;
  /** May belong to someone outside this entrant's locked roster (e.g. resolved by Fetch through an already-linked Riot account) — carried so the scoreboard form can still show a name instead of the raw id. */
  handle: string | null;
  entrantId: number;
  agentName: string | null;
  /** In game name (Riot ID) as played, filled by Fetch. */
  valName: string | null;
  kills: number;
  deaths: number;
  assists: number;
  acs: number;
  adr: number;
  kastPercentage: number;
  firstKills: number;
  firstDeaths: number;
  headshotPercentage: number;
};

/** Existing per-player stats for this map (from a prior Fetch or manual save), used to prefill the manual scoreboard form. */
export async function getAdminMapPlayerStats(game: GameSlug, mapId: number): Promise<AdminMapPlayerStatRow[]> {
  const { people } = gameTables(game);
  const { mapPlayerStats } = valorantTablesOf(game);
  const rows = await db
    .select({
      personId: mapPlayerStats.personId,
      handle: people.handle,
      entrantId: mapPlayerStats.entrantId,
      agentName: mapPlayerStats.agentName,
      valName: mapPlayerStats.valName,
      kills: mapPlayerStats.kills,
      deaths: mapPlayerStats.deaths,
      assists: mapPlayerStats.assists,
      acs: mapPlayerStats.acs,
      adr: mapPlayerStats.adr,
      kastPercentage: mapPlayerStats.kastPercentage,
      firstKills: mapPlayerStats.firstKills,
      firstDeaths: mapPlayerStats.firstDeaths,
      headshotPercentage: mapPlayerStats.headshotPercentage,
    })
    .from(mapPlayerStats)
    .leftJoin(people, eq(people.id, mapPlayerStats.personId))
    .where(eq(mapPlayerStats.mapId, mapId));
  return rows.map((r) => ({ ...r, kastPercentage: Number(r.kastPercentage), headshotPercentage: Number(r.headshotPercentage) }));
}

export type AdminVetoRow = {
  id: number;
  entrantId: number;
  mapName: string;
  type: "pick" | "ban" | "decider";
  order: number;
  side: "atk" | "def" | null;
  sidePickedByEntrantId: number | null;
};

export async function listMatchVetos(matchId: number): Promise<AdminVetoRow[]> {
  const { matchVetos } = valorantTables;
  const rows = await db.select().from(matchVetos).where(eq(matchVetos.matchId, matchId)).orderBy(asc(matchVetos.order), asc(matchVetos.id));
  return rows.map((r) => ({
    id: r.id,
    entrantId: r.entrantId,
    mapName: r.mapName,
    type: r.type as "pick" | "ban" | "decider",
    order: r.order,
    side: (r.side as "atk" | "def" | null) ?? null,
    sidePickedByEntrantId: r.sidePickedByEntrantId,
  }));
}

export interface LeagueDraftView {
  gameId: number;
  order: number;
  imported: boolean;
  draftEditedAt: string | null;
  /** Set by a re-import when the imported champions no longer match the saved draft. */
  draftImportDiffers: boolean;
  blueEntrantId: number | null;
  /** The side with the first pick. Blue by default; it can differ from the blue side. */
  firstPick: LeagueSide;
  /** True when the import set the first pick (the side of Riot's first ban): it cannot be edited by hand. */
  firstPickLocked: boolean;
  steps: { step: number; championName: string }[];
  unplacedPicks: { side: LeagueSide; championName: string }[];
}

/** The draft of a game of the series, or null when the game is not part of it. */
export async function getLeagueGameDraft(
  matchId: number,
  gameId: number,
  entrants: { entrantAId: number | null; entrantBId: number | null },
): Promise<LeagueDraftView | null> {
  const { games, gameTeamStats, gameDraft } = leagueTablesOf("lol");
  const [game] = await db
    .select({
      id: games.id,
      order: games.order,
      source: games.source,
      draftEditedAt: games.draftEditedAt,
      draftImportDiffers: games.draftImportDiffers,
      draftFirstPick: games.draftFirstPick,
      draftBlueEntrantId: games.draftBlueEntrantId,
    })
    .from(games)
    .where(and(eq(games.id, gameId), eq(games.matchId, matchId)))
    .limit(1);
  if (!game) return null;

  const rows = await db
    .select({ entrantId: gameDraft.entrantId, type: gameDraft.type, championName: gameDraft.championName, order: gameDraft.order })
    .from(gameDraft)
    .where(eq(gameDraft.gameId, gameId));

  // An import's blue side is Riot's blue team. A game by hand stores its blue entrant with the draft. A draft saved before
  // that was stored has none: then a filled step tells it, since the first pick gives every step its side.
  const firstPick: LeagueSide = game.draftFirstPick === "red" ? "red" : "blue";
  let knownBlueEntrantId: number | null = game.draftBlueEntrantId;
  if (game.source !== null) {
    const [blueTeam] = await db
      .select({ entrantId: gameTeamStats.entrantId })
      .from(gameTeamStats)
      .where(and(eq(gameTeamStats.gameId, gameId), eq(gameTeamStats.side, "blue")))
      .limit(1);
    knownBlueEntrantId = blueTeam?.entrantId ?? null;
  }
  const firstPlaced = rows.find((row): row is typeof row & { order: number } => row.order !== null) ?? null;
  const blueEntrantId = blueEntrantOf({ knownBlueEntrantId, firstPick, entrantAId: entrants.entrantAId, entrantBId: entrants.entrantBId, firstPlaced });
  const sideOf = (entrantId: number): LeagueSide => (entrantId === blueEntrantId ? "blue" : "red");

  return {
    gameId: game.id,
    order: game.order,
    imported: game.source !== null,
    draftEditedAt: game.draftEditedAt?.toISOString() ?? null,
    draftImportDiffers: game.draftImportDiffers,
    blueEntrantId,
    firstPick,
    firstPickLocked: game.source !== null && game.draftFirstPick !== null,
    steps: rows.flatMap((row) => (row.order === null ? [] : [{ step: row.order, championName: row.championName }])),
    unplacedPicks: rows.flatMap((row) => (row.order === null && row.type === "pick" ? [{ side: sideOf(row.entrantId), championName: row.championName }] : [])),
  };
}

export type AdminPreviousLineupPlayer = {
  personId: number;
  handle: string;
  valName: string | null;
};

/**
 * Players of the last completed map a team played before the given map: an earlier map of the
 * same match, or any map of an earlier match. Prefills the scoreboard of a map with no stats yet.
 */
export async function getTeamPreviousLineup(
  game: GameSlug,
  teamId: number,
  matchId: number,
  mapOrder: number,
  before: Date,
): Promise<AdminPreviousLineupPlayer[]> {
  const { matches, entrants, people } = gameTables(game);
  const { maps, mapPlayerStats } = valorantTablesOf(game);
  const [last] = await db
    .select({ mapId: maps.id })
    .from(maps)
    .innerJoin(matches, eq(matches.id, maps.matchId))
    .where(
      and(
        eq(maps.isCompleted, true),
        or(and(eq(matches.id, matchId), lt(maps.order, mapOrder)), lt(matches.scheduledAt, before)),
        sql`exists (
          select 1 from ${mapPlayerStats}
          inner join ${entrants} on ${entrants.id} = ${mapPlayerStats.entrantId}
          where ${mapPlayerStats.mapId} = ${maps.id} and ${entrants.teamId} = ${teamId}
        )`,
      ),
    )
    .orderBy(desc(matches.scheduledAt), desc(maps.order))
    .limit(1);
  if (!last) return [];

  const rows = await db
    .select({
      personId: mapPlayerStats.personId,
      handle: people.handle,
      valName: mapPlayerStats.valName,
      rating: mapPlayerStats.rating,
      acs: mapPlayerStats.acs,
      kills: mapPlayerStats.kills,
      deaths: mapPlayerStats.deaths,
    })
    .from(mapPlayerStats)
    .innerJoin(entrants, eq(entrants.id, mapPlayerStats.entrantId))
    .innerJoin(people, eq(people.id, mapPlayerStats.personId))
    .where(and(eq(mapPlayerStats.mapId, last.mapId), eq(entrants.teamId, teamId)));

  return rows.sort(compareMatchPlayers).map((r) => ({ personId: r.personId!, handle: r.handle, valName: r.valName }));
}

export type { LeagueLineupStats } from "@/lib/league-lineup-rules";

export type LeagueLineupPlayer = {
  entrantId: number;
  personId: number;
  handle: string;
  role: string | null;
  championName: string | null;
  stats: LeagueLineupStats | null;
  build: LineupBuild | null;
};

export interface LeagueLineupView {
  gameId: number;
  order: number;
  imported: boolean;
  durationSeconds: number | null;
  hasStats: boolean;
  players: LeagueLineupPlayer[];
  fromPreviousGame: boolean;
  draftPicks: Record<number, string[]>;
  suggestions: Record<number, AdminRosterMember[]>;
}

/** The lineup of one League game, or null when the game is not part of the series. */
export async function getLeagueGameLineup(
  matchId: number,
  gameId: number,
  match: { entrantAId: number | null; entrantBId: number | null; scheduledAt: string | null },
): Promise<LeagueLineupView | null> {
  const { games, gameTeamStats, gameDraft, gamePlayerStats } = leagueTablesOf("lol");
  const { people } = gameTables("lol");
  const [game] = await db
    .select({ id: games.id, order: games.order, source: games.source, durationSeconds: games.durationSeconds })
    .from(games)
    .where(and(eq(games.id, gameId), eq(games.matchId, matchId)))
    .limit(1);
  if (!game) return null;

  const entrantIds = [match.entrantAId, match.entrantBId].filter((id): id is number => id !== null);
  const playerColumns = {
    entrantId: gamePlayerStats.entrantId,
    personId: gamePlayerStats.personId,
    handle: people.handle,
    role: gamePlayerStats.role,
    championName: gamePlayerStats.championName,
    hasStats: gamePlayerStats.hasStats,
    kills: gamePlayerStats.kills,
    deaths: gamePlayerStats.deaths,
    assists: gamePlayerStats.assists,
    cs: gamePlayerStats.cs,
    gold: gamePlayerStats.gold,
    damage: gamePlayerStats.damage,
    vision: gamePlayerStats.vision,
    summoners: gamePlayerStats.summoners,
    items: gamePlayerStats.items,
    runes: gamePlayerStats.runes,
  };
  const [teamStats, rows, picks, suggestionLists] = await Promise.all([
    db.select({ id: gameTeamStats.gameId }).from(gameTeamStats).where(eq(gameTeamStats.gameId, gameId)).limit(1),
    db
      .select(playerColumns)
      .from(gamePlayerStats)
      .innerJoin(people, eq(people.id, gamePlayerStats.personId))
      .where(eq(gamePlayerStats.gameId, gameId))
      .orderBy(asc(gamePlayerStats.id)),
    db
      .select({ entrantId: gameDraft.entrantId, championName: gameDraft.championName })
      .from(gameDraft)
      .where(and(eq(gameDraft.gameId, gameId), eq(gameDraft.type, "pick")))
      .orderBy(asc(gameDraft.order)),
    Promise.all(entrantIds.map((entrantId) => getEntrantRoster("lol", entrantId, match.scheduledAt))),
  ]);

  // A game without a lineup starts from the previous game of the series: the same players usually play on.
  let fromPreviousGame = false;
  let lineupRows = rows;
  if (rows.length === 0 && game.order > 1) {
    const [previous] = await db
      .select({ id: games.id })
      .from(games)
      .where(and(eq(games.matchId, matchId), lt(games.order, game.order)))
      .orderBy(desc(games.order))
      .limit(1);
    if (previous) {
      lineupRows = await db
        .select(playerColumns)
        .from(gamePlayerStats)
        .innerJoin(people, eq(people.id, gamePlayerStats.personId))
        .where(eq(gamePlayerStats.gameId, previous.id));
      fromPreviousGame = lineupRows.length > 0;
    }
  }

  const draftPicks: Record<number, string[]> = {};
  for (const pick of picks) (draftPicks[pick.entrantId] ??= []).push(pick.championName);

  return {
    gameId: game.id,
    order: game.order,
    imported: game.source !== null || teamStats.length > 0,
    durationSeconds: game.durationSeconds,
    hasStats: rows.length > 0 && rows.every((row) => row.hasStats),
    fromPreviousGame,
    players: lineupRows.flatMap((row): LeagueLineupPlayer[] =>
      row.personId === null
        ? []
        : [
            {
              entrantId: row.entrantId,
              personId: row.personId,
              handle: row.handle,
              role: row.role,
              championName: fromPreviousGame ? null : row.championName,
              stats:
                fromPreviousGame || !row.hasStats
                  ? null
                  : { kills: row.kills, deaths: row.deaths, assists: row.assists, cs: row.cs, gold: row.gold, damage: row.damage, vision: row.vision },
              // A build belongs to its game: the previous game's is not carried over.
              build: fromPreviousGame ? null : buildFromStored(row.summoners, row.items, row.runes),
            },
          ],
    ),
    draftPicks,
    suggestions: Object.fromEntries(entrantIds.map((entrantId, i) => [entrantId, suggestionLists[i] ?? []])),
  };
}
