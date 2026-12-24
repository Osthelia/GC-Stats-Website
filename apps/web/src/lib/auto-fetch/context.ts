/**
 * GC-Stats - context
 *
 * What is known around a map before searching its game: the end of the previous ones, both teams, and who to search by.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, asc, desc, eq, gte, inArray, lt, ne, sql } from "drizzle-orm";
// adminDb: these reads must see writes made moments earlier.
import { adminDb as db } from "@gc-stats/db/client";
import { gameTables, valorantTables } from "@gc-stats/db";
import { recentPlayerIds } from "@/lib/map-fetch/team-side-sources";
import { orderSuggestions, PLAYING_ROLES } from "@/lib/game-search/suggestions";
import { isSaneRoster, type TeamReference } from "./checks";
import { ENTRANT_PLAYER_ROLES } from "@/lib/roster-roles";

const GAME = "valorant" as const;
const RECENT_DAYS = 90;
const SEARCH_PLAYERS_PER_TEAM = 2;
const DAY = 24 * 60 * 60 * 1000;

export type LiveMap = {
  mapId: number;
  mapName: string;
  order: number;
  matchId: number;
  containerId: number;
  containerType: string;
  containerConfig: unknown;
  stageId: number;
  tournamentId: number;
  region: string | null;
  round: number;
  scheduledAt: Date;
  entrantAId: number;
  entrantBId: number;
};

/** The latest finished games of these matches, one end per match. */
async function endsOfMatches(matchIds: number[], endOf: (apiMatchId: string, startedAt: Date | null) => Promise<number | null>): Promise<Map<number, number>> {
  const { maps } = valorantTables;
  const ends = new Map<number, number>();
  if (matchIds.length === 0) return ends;
  const rows = await db
    .select({ matchId: maps.matchId, apiMatchId: maps.apiMatchId, startedAt: maps.startedAt })
    .from(maps)
    .where(and(inArray(maps.matchId, matchIds), sql`${maps.apiMatchId} IS NOT NULL`))
    .orderBy(desc(maps.order));
  for (const row of rows) {
    if (ends.has(row.matchId)) continue;
    const end = await endOf(row.apiMatchId!, row.startedAt);
    if (end !== null) ends.set(row.matchId, end);
  }
  return ends;
}

/**
 * The ends a game of this map can follow: the previous map of the match, or else the earlier matches of the day
 * its format makes it wait for. Empty for the first game of the day.
 */
export async function previousEnds(map: LiveMap, endOf: (apiMatchId: string, startedAt: Date | null) => Promise<number | null>): Promise<number[]> {
  const { matches, stageContainers, stages } = gameTables(GAME);
  const own = await endsOfMatches([map.matchId], endOf);
  if (own.size > 0) return [...own.values()];

  const dayStart = new Date(map.scheduledAt.getTime() - DAY / 2);
  const earlier = await db
    .select({ id: matches.id, round: matches.round, containerId: matches.containerId })
    .from(matches)
    .innerJoin(stageContainers, eq(stageContainers.id, matches.containerId))
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .where(and(eq(stages.id, map.stageId), ne(matches.id, map.matchId), gte(matches.scheduledAt, dayStart), lt(matches.scheduledAt, map.scheduledAt)))
    .orderBy(desc(matches.scheduledAt), desc(matches.id));
  const ends = await endsOfMatches(
    earlier.map((m) => m.id),
    endOf,
  );
  const finished = earlier.filter((m) => ends.has(m.id));
  if (finished.length === 0) return [];

  const lastFinished = Math.max(...finished.map((m) => ends.get(m.id)!));
  const format = map.containerType === "group" ? (map.containerConfig as { type?: string } | null)?.type : "bracket";
  if (format === "swiss") {
    const sameRound = finished.find((m) => m.containerId === map.containerId && m.round === map.round);
    return [sameRound ? ends.get(sameRound.id)! : lastFinished];
  }
  // Bracket: the preceding match. Round robin: the preceding one or the last to finish.
  const preceding = ends.get(finished[0]!.id)!;
  return format === "round_robin" ? [preceding, lastFinished] : [preceding];
}

export type TeamContext = TeamReference & { searchPlayers: number[]; eligible: Set<number> };

export async function loadTeamContext(map: LiveMap, entrantId: number, now: Date): Promise<TeamContext> {
  const { entrants, entrantMembers, rosterMemberships } = gameTables(GAME);
  const [entrant] = await db.select({ teamId: entrants.teamId }).from(entrants).where(eq(entrants.id, entrantId)).limit(1);
  const teamId = entrant?.teamId ?? null;
  const since = new Date(map.scheduledAt.getTime() - RECENT_DAYS * DAY);

  const current = and(inArray(rosterMemberships.role, PLAYING_ROLES), eq(rosterMemberships.hasLeft, false), sql`${rosterMemberships.period} @> CURRENT_DATE`);
  const [lastGame, latest, members, roster] = await Promise.all([
    teamId === null ? new Set<number>() : recentPlayerIds(GAME, teamId, map.mapId, map.scheduledAt, 1),
    teamId === null ? new Set<number>() : recentPlayerIds(GAME, teamId, map.mapId, map.scheduledAt),
    db
      .select({ personId: entrantMembers.personId, role: entrantMembers.role, isStarter: entrantMembers.isStarter })
      .from(entrantMembers)
      .where(and(eq(entrantMembers.entrantId, entrantId), inArray(entrantMembers.role, ENTRANT_PLAYER_ROLES)))
      .orderBy(asc(entrantMembers.id)),
    teamId === null
      ? []
      : db
          .select({
            personId: rosterMemberships.personId,
            role: rosterMemberships.role,
            joinedOn: sql<string | null>`lower(${rosterMemberships.period})::text`,
          })
          .from(rosterMemberships)
          .where(and(eq(rosterMemberships.teamId, teamId), current)),
  ]);
  const playedLately = teamId === null ? false : await hasPlayedSince(teamId, since);

  // In this team only, and for less than a year
  const memberIds = roster.map((r) => r.personId);
  const elsewhere = memberIds.length
    ? await db
        .select({ personId: rosterMemberships.personId })
        .from(rosterMemberships)
        .where(and(inArray(rosterMemberships.personId, memberIds), ne(rosterMemberships.teamId, teamId!), current))
    : [];
  const busy = new Set(elsewhere.map((r) => r.personId));
  const yearAgo = new Date(now.getTime() - 365 * DAY);
  const newHere = roster.filter((r) => !busy.has(r.personId) && r.joinedOn !== null && new Date(r.joinedOn) > yearAgo).map((r) => r.personId);

  const eligible = new Set([...lastGame, ...newHere]);
  const ordered = orderSuggestions(lastGame, members.length > 0 ? members : roster.map((r) => ({ ...r, isStarter: true })), Number.MAX_SAFE_INTEGER);
  // Eligible players first, the others only serve when none is: their games then need an admin.
  const searchPlayers = [...ordered.filter((id) => eligible.has(id)), ...ordered.filter((id) => !eligible.has(id))].slice(0, SEARCH_PLAYERS_PER_TEAM);

  const players = roster.filter((r) => r.role === "player" || r.role === "player-igl" || r.role === "sub");
  const saneRoster =
    players.every((r) => r.joinedOn !== null) &&
    isSaneRoster(
      players.map((r) => new Date(r.joinedOn!)),
      now,
    )
      ? new Set(players.map((r) => r.personId))
      : null;

  return { recent: playedLately ? latest : new Set(), saneRoster, searchPlayers, eligible };
}

async function hasPlayedSince(teamId: number, since: Date): Promise<boolean> {
  const { matches, entrants } = gameTables(GAME);
  const { maps, mapPlayerStats } = valorantTables;
  const [row] = await db
    .select({ id: maps.id })
    .from(mapPlayerStats)
    .innerJoin(entrants, eq(entrants.id, mapPlayerStats.entrantId))
    .innerJoin(maps, eq(maps.id, mapPlayerStats.mapId))
    .innerJoin(matches, eq(matches.id, maps.matchId))
    .where(and(eq(entrants.teamId, teamId), gte(matches.scheduledAt, since)))
    .limit(1);
  return !!row;
}
