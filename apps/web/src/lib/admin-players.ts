/**
 * GC-Stats - admin-players
 *
 * Admin queries for /admin/players: paginated, filterable player list with
 * current team and last activity, profile detail, and full team history.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { sql, eq, or, and, desc, asc, exists, getViewSelectedFields } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { users, gameTables, leagueTablesOf, valorantTablesOf, lolPersonAccounts } from "@gc-stats/db";
import { listEsportsPuuids } from "@/lib/val-esports-accounts";
import { rangeLower, rangeUpper } from "@/lib/daterange";
import { typoVariants } from "@/lib/search-typo";
import { foldedIlike, foldedJsonValuesIlike, qualifiedColumn } from "@/lib/db-search";
import { gameHasLanes, gameHasMaps, gameHasSeriesGames, gameHasVlr, type GameSlug } from "@gc-stats/db/game";
import { resolveEntryLanes, splitEntryLanes, type EntryLanes } from "@/lib/roster-lanes";
import { displayRosterRole, ENTRANT_PLAYER_ROLES } from "@/lib/roster-roles";
import type { LeagueRole } from "@gc-stats/lol-stats-engine";

export type PlayerSort = "name" | "country" | "team" | "lastActivity";
export type SortDirection = "asc" | "desc";
export type ActiveWithin = "" | "60d" | "120d";
export type StatusFilter = "" | "active" | "inactive";

export type AdminPlayerRow = {
  id: number;
  handle: string;
  countryCode: string | null;
  secondaryCountryCode: string | null;
  isActive: boolean;
  isGhost: boolean;
  vlrId: number | null;
  currentTeamId: number | null;
  currentTeamName: string | null;
  lastActivityAt: Date | null;
};

// `people` refers to the outer query's FROM table — same correlated-subquery
// pattern as admin-teams.ts / V1's PlayerController::latestMatchSubquery().
/** Team the person is on today in any role, a playing role winning over a staff one. */
function currentTeamSql(game: GameSlug) {
  const { people, rosterMemberships } = gameTables(game);
  return sql<number | null>`(
  SELECT rm.team_id FROM ${rosterMemberships} rm
  WHERE rm.person_id = ${qualifiedColumn(people, "id")} AND rm.period @> CURRENT_DATE AND NOT (rm.has_left AND upper_inf(rm.period))
  ORDER BY rm.role NOT IN ('player', 'player-igl'), rm.role <> 'sub', lower(rm.period) DESC
  LIMIT 1
)`;
}

// `entrant_members` (tournament-locked roster) was never populated by the V1
// migration, so real per-map stats are the only ground truth for "did this
// person play this match" — same source as getPlayerMatches (player-page-data.ts).
function lastActivitySql(game: GameSlug) {
  const { people, matches, entrantMembers } = gameTables(game);
  // Other games have no map stats: the locked tournament roster is what says the person played a match.
  if (!gameHasMaps(game)) {
    const lockedRoster = sql`(
  SELECT MAX(m.scheduled_at) FROM ${entrantMembers} em
  JOIN ${matches} m ON em.entrant_id IN (m.entrant_a_id, m.entrant_b_id)
  WHERE em.person_id = ${qualifiedColumn(people, "id")} AND em.role IN (${sql.join(
    ENTRANT_PLAYER_ROLES.map((role) => sql`${role}`),
    sql`, `,
  )})
)`;
    if (!gameHasSeriesGames(game)) return sql<string | null>`${lockedRoster}`;
    // A series made of games also has the games the person played (player stats of a stored game): the start of the
    // latest one, or the match's date for a game without a start time. GREATEST ignores the side that has no value.
    const { games, gamePlayerStats } = leagueTablesOf(game);
    return sql<string | null>`GREATEST(${lockedRoster}, (
  SELECT MAX(COALESCE(g.started_at, m.scheduled_at)) FROM ${gamePlayerStats} s
  JOIN ${games} g ON g.id = s.game_id
  JOIN ${matches} m ON m.id = g.match_id
  WHERE s.person_id = ${qualifiedColumn(people, "id")}
))`;
  }
  const { maps, mapPlayerStats } = valorantTablesOf(game);
  return sql<string | null>`(
  SELECT MAX(m.scheduled_at) FROM ${mapPlayerStats} mps
  JOIN ${maps} mp ON mp.id = mps.map_id
  JOIN ${matches} m ON m.id = mp.match_id
  WHERE mps.person_id = ${qualifiedColumn(people, "id")}
)`;
}

const ACTIVE_WITHIN_DAYS: Record<Exclude<ActiveWithin, "">, number> = { "60d": 60, "120d": 120 };

export const PLAYERS_PAGE_SIZE = 30;

export async function listAdminPlayers(
  game: GameSlug,
  opts: {
    q: string;
    sort: PlayerSort;
    direction: SortDirection;
    activeWithin: ActiveWithin;
    status: StatusFilter;
    page: number;
  },
): Promise<{ rows: AdminPlayerRow[]; total: number }> {
  const { people, teams } = gameTables(game);
  const { q, sort, direction, activeWithin, status, page } = opts;
  const conditions = [];

  if (q) {
    const numeric = /^\d+$/.test(q);
    const variants = typoVariants(q.toLowerCase());
    const clauses = variants.flatMap((v) => [foldedIlike(people.handle, v), foldedJsonValuesIlike(people.socials, v)]);
    if (numeric) {
      const n = Number(q);
      clauses.push(eq(people.id, n), ...(gameHasVlr(game) ? [eq(people.vlrId, n)] : []));
    }
    // A League player is also found by the Riot ID ("name#tag") of one of the Riot accounts linked to them.
    if (game === "lol") {
      const riotIdMatch = or(...variants.map((v) => foldedIlike(lolPersonAccounts.riotId, v)));
      clauses.push(
        exists(
          db
            .select({ one: sql`1` })
            .from(lolPersonAccounts)
            .where(and(eq(lolPersonAccounts.personId, people.id), riotIdMatch)),
        ),
      );
    }
    conditions.push(or(...clauses));
  }

  if (status === "active") conditions.push(eq(people.isActive, true));
  if (status === "inactive") conditions.push(eq(people.isActive, false));

  if (activeWithin) {
    const days = ACTIVE_WITHIN_DAYS[activeWithin];
    conditions.push(sql`${lastActivitySql(game)} >= NOW() - ${sql.raw(`INTERVAL '${days} days'`)}`);
  }

  const currentTeamNameSql = sql<string | null>`(SELECT t.name FROM ${teams} t WHERE t.id = ${currentTeamSql(game)})`;

  const sortCol =
    sort === "country" ? people.countryCode : sort === "team" ? currentTeamNameSql : sort === "lastActivity" ? lastActivitySql(game) : people.handle;
  const orderBy = direction === "desc" ? desc(sortCol) : asc(sortCol);
  const where = conditions.length ? and(...conditions) : undefined;

  const [rows, totalRows] = await Promise.all([
    db
      .select({
        id: people.id,
        handle: people.handle,
        countryCode: people.countryCode,
        secondaryCountryCode: people.secondaryCountryCode,
        isActive: people.isActive,
        isGhost: people.isGhost,
        vlrId: people.vlrId,
        currentTeamId: currentTeamSql(game),
        currentTeamName: currentTeamNameSql,
        lastActivityAt: lastActivitySql(game),
      })
      .from(people)
      .where(where)
      .orderBy(orderBy)
      .limit(PLAYERS_PAGE_SIZE)
      .offset((page - 1) * PLAYERS_PAGE_SIZE),
    db
      .select({ total: sql<number>`count(*)` })
      .from(people)
      .where(where),
  ]);

  return {
    rows: rows.map((r) => ({
      ...r,
      lastActivityAt: r.lastActivityAt ? new Date(r.lastActivityAt) : null,
    })),
    total: Number(totalRows[0]?.total ?? 0),
  };
}

export type AdminLinkedUser = { id: string; username: string | null; email: string | null };

export type AdminPlayerProfile = {
  id: number;
  handle: string;
  aliases: string[];
  firstName: string | null;
  lastName: string | null;
  countryCode: string | null;
  secondaryCountryCode: string | null;
  pronouns: number | null;
  birthDate: string | null;
  bio: string | null;
  vlrId: number | null;
  valId: string | null;
  esportsPuuids: string[];
  liquipediaLink: string | null;
  isActive: boolean;
  isGhost: boolean;
  socials: Record<string, string>;
  linkedUser: AdminLinkedUser | null;
};

// Current team isn't a profile field — it's managed entirely from the
// team-history panel (an open-ended stint *is* "current"), so getAdminPlayer
// doesn't resolve/return one; see PlayerTeamHistoryPanel.
export async function getAdminPlayer(game: GameSlug, id: number): Promise<AdminPlayerProfile | null> {
  const { people } = gameTables(game);
  const [row] = await db
    .select({ person: getViewSelectedFields(people), linkedUserId: users.id, linkedUsername: users.username, linkedEmail: users.email })
    .from(people)
    .leftJoin(users, eq(users.id, people.userId))
    .where(eq(people.id, id))
    .limit(1);
  if (!row) return null;

  return {
    id: row.person.id,
    handle: row.person.handle,
    aliases: Array.isArray(row.person.aliases) ? (row.person.aliases as string[]) : [],
    firstName: row.person.firstName,
    lastName: row.person.lastName,
    countryCode: row.person.countryCode,
    secondaryCountryCode: row.person.secondaryCountryCode,
    pronouns: row.person.pronouns,
    birthDate: row.person.birthDate,
    bio: row.person.bio,
    vlrId: row.person.vlrId,
    valId: row.person.valId,
    esportsPuuids: game === "valorant" ? await listEsportsPuuids(row.person.id) : [],
    liquipediaLink: row.person.liquipediaLink,
    isActive: row.person.isActive,
    isGhost: row.person.isGhost,
    socials: (row.person.socials as Record<string, string>) ?? {},
    linkedUser: row.linkedUserId ? { id: row.linkedUserId, username: row.linkedUsername, email: row.linkedEmail } : null,
  };
}

export type AdminPlayerTeamHistoryEntry = {
  membershipId: number;
  teamId: number;
  teamName: string;
  teamCountryCode: string | null;
  teamSecondaryCountryCode: string | null;
  role: string;
  since: string | null;
  until: string | null;
  isCurrent: boolean;
  hasLeft: boolean;
  inactiveSince: string | null;
  joinSource: string | null;
  leftSource: string | null;
  /** League only. */
  lanes: LeagueRole[];
  /** The lanes played in games, shown when none are saved. */
  gameLanes: LeagueRole[];
};

/** Every stint, not just the current team — same reasoning as admin-teams.ts::getAdminTeamRoster (join/left/inactive dates editable directly on already-listed entries too, current or past). */
export async function getAdminPlayerTeamHistory(game: GameSlug, personId: number): Promise<AdminPlayerTeamHistoryEntry[]> {
  const { teams, rosterMemberships } = gameTables(game);
  const rows = await db
    .select({
      membershipId: rosterMemberships.id,
      teamId: teams.id,
      teamName: teams.name,
      teamCountryCode: teams.countryCode,
      teamSecondaryCountryCode: teams.secondaryCountryCode,
      role: rosterMemberships.role,
      period: rosterMemberships.period,
      hasLeft: rosterMemberships.hasLeft,
      inactiveSince: rosterMemberships.inactiveSince,
      joinSource: rosterMemberships.joinSource,
      leftSource: rosterMemberships.leftSource,
    })
    .from(rosterMemberships)
    .innerJoin(teams, eq(teams.id, rosterMemberships.teamId))
    .where(eq(rosterMemberships.personId, personId))
    .orderBy(desc(rosterMemberships.id));

  const lanes = gameHasLanes(game) ? await resolveEntryLanes(rows.map((r) => ({ ...r, personId }))) : new Map<number, EntryLanes>();

  return rows.map((r) => ({
    ...r,
    role: displayRosterRole(game, r.role),
    since: rangeLower(r.period),
    until: rangeUpper(r.period),
    isCurrent: !r.hasLeft,
    ...splitEntryLanes(lanes.get(r.membershipId)),
  }));
}
