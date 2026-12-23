/**
 * GC-Stats - team-side-sources
 *
 * Who belongs to each entrant of a map: the players of their latest games, then their roster.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, desc, eq, inArray, lte, ne, sql } from "drizzle-orm";
// adminDb: these reads must see writes made moments earlier.
import { adminDb as db } from "@gc-stats/db/client";
import { gameTables, valorantTablesOf } from "@gc-stats/db";
import type { GameSlug } from "@gc-stats/db/game";
import type { SideSource } from "./team-side";
import { ENTRANT_PLAYER_ROLES } from "@/lib/roster-roles";

const RECENT_MAPS = 5;

/** Who played for a team in its latest maps before `before`, up to `limit` of them, the map itself aside. */
export async function recentPlayerIds(game: GameSlug, teamId: number, mapId: number, before: Date | null, limit = RECENT_MAPS): Promise<Set<number>> {
  const { matches, entrants } = gameTables(game);
  const { maps, mapPlayerStats } = valorantTablesOf(game);

  const teamEntrantIds = db.select({ id: entrants.id }).from(entrants).where(eq(entrants.teamId, teamId));
  const latest = await db
    .select({ id: maps.id })
    .from(maps)
    .innerJoin(matches, eq(matches.id, maps.matchId))
    .innerJoin(mapPlayerStats, eq(mapPlayerStats.mapId, maps.id))
    .where(and(inArray(mapPlayerStats.entrantId, teamEntrantIds), ne(maps.id, mapId), before ? lte(matches.scheduledAt, before) : undefined))
    .groupBy(maps.id, matches.scheduledAt)
    .orderBy(sql`${matches.scheduledAt} DESC NULLS LAST`, desc(maps.order))
    .limit(limit);
  if (latest.length === 0) return new Set();

  const rows = await db
    .select({ personId: mapPlayerStats.personId })
    .from(mapPlayerStats)
    .where(
      and(
        inArray(
          mapPlayerStats.mapId,
          latest.map((m) => m.id),
        ),
        inArray(mapPlayerStats.entrantId, teamEntrantIds),
      ),
    );
  return new Set(rows.flatMap((r) => (r.personId === null ? [] : [r.personId])));
}

async function rosterIds(game: GameSlug, entrantId: number, teamId: number | null): Promise<Set<number>> {
  const { entrantMembers, rosterMemberships } = gameTables(game);
  const members = await db
    .select({ personId: entrantMembers.personId })
    .from(entrantMembers)
    .where(and(eq(entrantMembers.entrantId, entrantId), inArray(entrantMembers.role, ENTRANT_PLAYER_ROLES)));
  if (members.length > 0 || teamId === null) return new Set(members.map((r) => r.personId));

  const current = await db
    .select({ personId: rosterMemberships.personId })
    .from(rosterMemberships)
    .where(and(eq(rosterMemberships.teamId, teamId), eq(rosterMemberships.hasLeft, false), sql`${rosterMemberships.period} @> CURRENT_DATE`));
  return new Set(current.map((r) => r.personId));
}

/** The sources of a map, by priority. */
export async function loadSideSources(game: GameSlug, mapId: number, entrantAId: number, entrantBId: number): Promise<SideSource[]> {
  const { matches, entrants } = gameTables(game);
  const { maps } = valorantTablesOf(game);

  const [[match], entrantRows] = await Promise.all([
    db.select({ scheduledAt: matches.scheduledAt }).from(maps).innerJoin(matches, eq(matches.id, maps.matchId)).where(eq(maps.id, mapId)).limit(1),
    db
      .select({ id: entrants.id, teamId: entrants.teamId })
      .from(entrants)
      .where(inArray(entrants.id, [entrantAId, entrantBId])),
  ]);
  const teamIdOf = (entrantId: number) => entrantRows.find((e) => e.id === entrantId)?.teamId ?? null;
  const recent = (teamId: number | null) =>
    teamId === null ? Promise.resolve(new Set<number>()) : recentPlayerIds(game, teamId, mapId, match?.scheduledAt ?? null);

  const [recentA, recentB, rosterA, rosterB] = await Promise.all([
    recent(teamIdOf(entrantAId)),
    recent(teamIdOf(entrantBId)),
    rosterIds(game, entrantAId, teamIdOf(entrantAId)),
    rosterIds(game, entrantBId, teamIdOf(entrantBId)),
  ]);
  return [
    { a: recentA, b: recentB },
    { a: rosterA, b: rosterB },
  ];
}
