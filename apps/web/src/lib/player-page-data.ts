/**
 * GC-Stats - player-page-data
 *
 * Data fetching for the public player profile page: bio/info, team and
 * organization history, matches (derived from real per-map stats), stage
 * achievements, stats filter options, and related press.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { cache } from "react";
import { and, desc, eq, gte, inArray, isNotNull, lte, sql, type SQLWrapper } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { visiblePerson } from "@/lib/ghost-visibility";
import { organizations, newsAuthors, gameTables, leagueTablesOf, valorantTables, valorantTablesOf } from "@gc-stats/db";
import { sortLanes, sortPatchesNewestFirst, type LeagueRole } from "@gc-stats/lol-stats-engine";
import { resolveEntryLanes, type EntryLanes } from "@/lib/roster-lanes";
import { displayRosterRole, ENTRANT_PLAYER_ROLES } from "@/lib/roster-roles";
import { dayBefore, isUnknownDate, rangeLower, rangeUpper } from "@/lib/daterange";
import { rosterPeriodIsDated } from "@/lib/roster-sql";
import { getEntityLogos, themedLogoUrls } from "@/lib/admin-logos";
import { buildTeamDisplayResolver } from "@/lib/historical-team-display";
import { getEntityMatches } from "@/lib/entity-matches";
import type { HomeMatch } from "@/lib/home-data";
import { resolveNewsLanguages } from "@/lib/news-languages";
import { isNewsPublishedCondition } from "@/lib/news-publish-condition";
import type { AppLocale } from "@/i18n/routing";
import type { LeagueStatsFilters, ParsedStatsFilters } from "@/lib/stats-filters";
import { resolveDateBounds } from "@/lib/stats-filters";
import { gameHasLanes, gameHasMaps, type GameSlug } from "@gc-stats/db/game";

export type PlayerPageInfo = {
  id: number;
  handle: string;
  firstName: string | null;
  lastName: string | null;
  aliases: string[];
  countryCode: string | null;
  secondaryCountryCode: string | null;
  pronouns: number | null;
  birthDate: string | null;
  bio: string | null;
  socials: Record<string, string>;
  liquipediaLink: string | null;
  liquipediaSourced: boolean;
  isActive: boolean;
  logoUrl: string | null;
  logoUrlLight: string | null;
};

/** Deduplicated per request: the tabs layout and the page both read it. */
export const getPlayerPageInfo = cache(async (game: GameSlug, id: number): Promise<PlayerPageInfo | null> => {
  const { people } = gameTables(game);
  const [[row], logoEntries] = await Promise.all([
    db
      .select({
        id: people.id,
        handle: people.handle,
        firstName: people.firstName,
        lastName: people.lastName,
        aliases: people.aliases,
        countryCode: people.countryCode,
        secondaryCountryCode: people.secondaryCountryCode,
        pronouns: people.pronouns,
        birthDate: people.birthDate,
        bio: people.bio,
        socials: people.socials,
        liquipediaLink: people.liquipediaLink,
        liquipediaSourced: people.liquipediaSourced,
        isActive: people.isActive,
      })
      .from(people)
      .where(and(eq(people.id, id), visiblePerson(game)))
      .limit(1),
    getEntityLogos("person", id),
  ]);
  if (!row) return null;
  const themed = themedLogoUrls(logoEntries, "person");

  return {
    id: row.id,
    handle: row.handle,
    firstName: row.firstName,
    lastName: row.lastName,
    aliases: Array.isArray(row.aliases) ? (row.aliases as string[]) : [],
    countryCode: row.countryCode,
    secondaryCountryCode: row.secondaryCountryCode,
    pronouns: row.pronouns,
    birthDate: row.birthDate,
    bio: row.bio,
    socials: (row.socials as Record<string, string>) ?? {},
    liquipediaLink: row.liquipediaLink,
    liquipediaSourced: row.liquipediaSourced,
    isActive: row.isActive,
    logoUrl: themed.dark,
    logoUrlLight: themed.light,
  };
});

export type PlayerTabAvailability = {
  /** Backs both the Matches and Stats tabs — same underlying signal (`map_player_stats`), a person with one has the other. */
  hasMatches: boolean;
  hasTeamHistory: boolean;
  hasProduction: boolean;
};

/** `PlayerHeader` only shows a tab when it has something to show: existence checks in one round trip. */
export async function getPlayerTabAvailability(game: GameSlug, personId: number): Promise<PlayerTabAvailability> {
  const { people, rosterMemberships, organizationMemberships, productionCredits, entrantMembers } = gameTables(game);
  const exists = (sub: SQLWrapper) => sql<boolean>`exists(${sub})`.mapWith(Boolean);

  // The traces of a match the player played. Valorant: map stats. LoL: game stats, or a locked roster for a match not played yet.
  const matchTraces = (): SQLWrapper[] => {
    if (gameHasMaps(game)) {
      const { mapPlayerStats } = valorantTablesOf(game);
      return [
        db
          .select({ one: sql`1` })
          .from(mapPlayerStats)
          .where(eq(mapPlayerStats.personId, personId)),
      ];
    }
    const { gamePlayerStats } = leagueTablesOf(game);
    return [
      db
        .select({ one: sql`1` })
        .from(gamePlayerStats)
        .where(eq(gamePlayerStats.personId, personId)),
      db
        .select({ one: sql`1` })
        .from(entrantMembers)
        .where(and(eq(entrantMembers.personId, personId), inArray(entrantMembers.role, ENTRANT_PLAYER_ROLES))),
    ];
  };
  const hasMatches = sql<boolean>`${sql.join(
    matchTraces().map((trace) => sql`exists(${trace})`),
    sql` or `,
  )}`.mapWith(Boolean);

  const [row] = await db
    .select({
      hasMatches,
      hasTeamHistory: exists(
        db
          .select({ one: sql`1` })
          .from(rosterMemberships)
          .where(eq(rosterMemberships.personId, personId)),
      ),
      hasOrganization: exists(
        db
          .select({ one: sql`1` })
          .from(organizationMemberships)
          .where(eq(organizationMemberships.personId, personId)),
      ),
      hasCredit: exists(
        db
          .select({ one: sql`1` })
          .from(productionCredits)
          .where(eq(productionCredits.personId, personId)),
      ),
    })
    .from(people)
    .where(eq(people.id, personId));
  if (!row) return { hasMatches: false, hasTeamHistory: false, hasProduction: false };

  return {
    hasMatches: row.hasMatches,
    hasTeamHistory: row.hasTeamHistory,
    hasProduction: row.hasOrganization || row.hasCredit,
  };
}

export type PlayerTeamHistoryEntry = {
  membershipId: number;
  teamId: number;
  teamName: string;
  teamShortName: string | null;
  teamCountryCode: string | null;
  teamSecondaryCountryCode: string | null;
  /** A ghost team has no public page, its name is not a link. */
  teamIsGhost: boolean;
  role: string;
  since: string | null;
  until: string | null;
  inactiveSince: string | null;
  joinSource: string | null;
  leftSource: string | null;
  teamLogoUrl: string | null;
  teamLogoUrlLight: string | null;
  /** League only. */
  lanes: LeagueRole[];
  /** True when the lanes come from imported games and are not saved on the entry. */
  lanesFromGames: boolean;
};

/**
 * Former teams carry the name and logo of the last day there, the live ones when that day is unknown.
 * Deduplicated per request: the overview reads it from two Suspense boundaries.
 */
export const getPlayerTeamHistory = cache(
  async (game: GameSlug, personId: number): Promise<{ current: PlayerTeamHistoryEntry[]; formers: PlayerTeamHistoryEntry[] }> => {
    const { teams, rosterMemberships } = gameTables(game);
    const rows = await db
      .select({
        membershipId: rosterMemberships.id,
        teamId: teams.id,
        teamName: teams.name,
        teamShortName: teams.shortName,
        teamCountryCode: teams.countryCode,
        teamSecondaryCountryCode: teams.secondaryCountryCode,
        teamIsGhost: teams.isGhost,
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

    const [resolver, lanesByMembershipId] = await Promise.all([
      buildTeamDisplayResolver(
        game,
        rows.map((r) => r.teamId),
      ),
      gameHasLanes(game) ? resolveEntryLanes(rows.map((r) => ({ ...r, personId }))) : new Map<number, EntryLanes>(),
    ]);

    const currentByTeamId = new Map<number, PlayerTeamHistoryEntry>();
    const formers: PlayerTeamHistoryEntry[] = [];

    for (const r of rows) {
      const until = rangeUpper(r.period);
      const lastDay = r.hasLeft && until && !isUnknownDate(until) ? new Date(dayBefore(until)) : null;
      const logos = lastDay ? resolver.logosAt(r.teamId, lastDay) : themedLogoUrls(resolver.logoEntriesOf(r.teamId), "team");
      const entry: PlayerTeamHistoryEntry = {
        membershipId: r.membershipId,
        teamId: r.teamId,
        teamName: lastDay ? resolver.nameAt(r.teamId, lastDay, r.teamName) : r.teamName,
        teamShortName: r.teamShortName,
        teamCountryCode: r.teamCountryCode,
        teamSecondaryCountryCode: r.teamSecondaryCountryCode,
        teamIsGhost: r.teamIsGhost,
        role: displayRosterRole(game, r.role),
        since: rangeLower(r.period),
        until,
        inactiveSince: r.inactiveSince,
        joinSource: r.joinSource,
        leftSource: r.leftSource,
        teamLogoUrl: logos.dark,
        teamLogoUrlLight: logos.light,
        lanes: lanesByMembershipId.get(r.membershipId)?.lanes ?? [],
        lanesFromGames: lanesByMembershipId.get(r.membershipId)?.fromGames ?? false,
      };
      if (r.hasLeft) {
        formers.push(entry);
        continue;
      }
      // A person can have several open roster_memberships rows for the same
      // team (unclosed migration data) — keep the one with a known "since",
      // or the most recent (rows come ordered by id desc) otherwise.
      const existing = currentByTeamId.get(r.teamId);
      if (existing && (existing.since !== null || entry.since === null)) continue;
      currentByTeamId.set(r.teamId, entry);
    }

    const current = [...currentByTeamId.values()];
    formers.sort((a, b) => (b.until ?? "").localeCompare(a.until ?? ""));

    return { current, formers };
  },
);

export const getPlayerCurrentLanes = cache(async (game: GameSlug, personId: number): Promise<LeagueRole[]> => {
  if (!gameHasLanes(game)) return [];
  const { rosterMemberships } = gameTables(game);
  const rows = await db
    .select({
      membershipId: rosterMemberships.id,
      teamId: rosterMemberships.teamId,
      role: rosterMemberships.role,
      period: rosterMemberships.period,
      hasLeft: rosterMemberships.hasLeft,
    })
    .from(rosterMemberships)
    .where(and(eq(rosterMemberships.personId, personId), eq(rosterMemberships.hasLeft, false)));
  const lanes = await resolveEntryLanes(rows.map((r) => ({ ...r, personId })));
  return sortLanes([...lanes.values()].flatMap((entry) => entry.lanes));
});

/** Handle only, for the `/player/{id}` redirect to the canonical URL. */
export async function getPlayerHandle(game: GameSlug, id: number): Promise<string | null> {
  const { people } = gameTables(game);
  const [row] = await db
    .select({ handle: people.handle })
    .from(people)
    .where(and(eq(people.id, id), visiblePerson(game)))
    .limit(1);
  return row?.handle ?? null;
}

/** Overview tab: only played/in-progress matches, capped short. */
export async function getPlayerRecentMatches(game: GameSlug, personId: number, limit = 10): Promise<HomeMatch[]> {
  return getEntityMatches(game, { kind: "player", id: personId }, { statuses: ["completed", "live"], limit });
}

export type PlayerAchievement = {
  qualificationId: number;
  tournamentId: number;
  tournamentName: string;
  category: string | null;
  teamName: string;
  placement: number;
  endDate: string | null;
};

/**
 * A placement counts for this person when they were on the winning team's
 * roster while the tournament was ongoing (`roster_memberships.period`
 * contains the tournament's end date) — entrant-level attribution isn't
 * possible here, see `getPlayerMatches` for why.
 */
export async function getPlayerAchievements(game: GameSlug, personId: number): Promise<{ items: PlayerAchievement[]; titles: number; podiums: number }> {
  const { teams, rosterMemberships, entrants, matches, tournaments, stages, stageContainers, qualificationResults, stageQualifications } = gameTables(game);
  const rows = await db
    .select({
      qualificationId: stageQualifications.id,
      placement: stageQualifications.placement,
      tournamentId: tournaments.id,
      tournamentName: tournaments.name,
      category: tournaments.category,
      teamName: teams.name,
      endDate: tournaments.endDate,
    })
    .from(qualificationResults)
    .innerJoin(stageQualifications, eq(stageQualifications.id, qualificationResults.qualificationId))
    .innerJoin(entrants, eq(entrants.id, qualificationResults.entrantId))
    .innerJoin(teams, eq(teams.id, entrants.teamId))
    .innerJoin(rosterMemberships, eq(rosterMemberships.teamId, entrants.teamId))
    .leftJoin(matches, eq(matches.id, stageQualifications.sourceMatchId))
    .innerJoin(stageContainers, eq(stageContainers.id, sql`coalesce(${stageQualifications.sourceContainerId}, ${matches.containerId})`))
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .innerJoin(tournaments, eq(tournaments.id, stages.tournamentId))
    .where(
      and(
        eq(rosterMemberships.personId, personId),
        eq(stageQualifications.destinationType, "placement"),
        isNotNull(stageQualifications.placement),
        lte(stageQualifications.placement, 3),
        sql`${rosterMemberships.period} @> ${tournaments.endDate}`,
        rosterPeriodIsDated(game),
      ),
    )
    .orderBy(desc(tournaments.endDate));

  // Same qualification can be reached via more than one roster row if the
  // person had overlapping memberships (e.g. player then briefly also coach)
  // — dedupe by qualification id.
  const seen = new Set<number>();
  const items = rows.filter(
    (r): r is typeof r & { placement: number } => r.placement != null && (seen.has(r.qualificationId) ? false : (seen.add(r.qualificationId), true)),
  );

  return {
    items,
    titles: items.filter((r) => r.placement === 1).length,
    podiums: items.length,
  };
}

/** Distinct agents/maps this person has stats for — feeds the stats page filter dropdowns (always shows every option, independent of the currently applied filters). */
export async function getPlayerStatsFilterOptions(personId: number): Promise<{ agents: string[]; maps: string[] }> {
  const { maps, mapPlayerStats } = valorantTables;
  const [agentRows, mapRows] = await Promise.all([
    db.selectDistinct({ agentName: mapPlayerStats.agentName }).from(mapPlayerStats).where(eq(mapPlayerStats.personId, personId)),
    db
      .selectDistinct({ mapName: maps.mapName })
      .from(mapPlayerStats)
      .innerJoin(maps, eq(maps.id, mapPlayerStats.mapId))
      .where(eq(mapPlayerStats.personId, personId)),
  ]);

  return {
    agents: agentRows
      .map((r) => r.agentName)
      .filter((a): a is string => !!a)
      .sort(),
    maps: mapRows
      .map((r) => r.mapName)
      .filter((m): m is string => !!m)
      .sort(),
  };
}

/** Rows of the player stats page, as a subquery for `aggregateMapPlayerStatsSql`. */
export function playerStatsScope(personId: number, filters: ParsedStatsFilters): SQLWrapper {
  const { maps, mapPlayerStats } = valorantTables;
  const { from, to } = resolveDateBounds(filters);

  const conditions = [eq(mapPlayerStats.personId, personId)];
  if (filters.agent) conditions.push(eq(mapPlayerStats.agentName, filters.agent));
  if (filters.map) conditions.push(eq(maps.mapName, filters.map));
  if (from) conditions.push(gte(maps.startedAt, from));
  if (to) conditions.push(lte(maps.startedAt, to));

  return db
    .select({ id: mapPlayerStats.id })
    .from(mapPlayerStats)
    .innerJoin(maps, eq(maps.id, mapPlayerStats.mapId))
    .where(and(...conditions));
}

/** LoL: the champions and patches this person has played, for the stats page dropdowns (every option, whatever the filters). */
export async function getLeaguePlayerStatsFilterOptions(game: GameSlug, personId: number): Promise<{ champions: string[]; patches: string[] }> {
  const { matches } = gameTables(game);
  const { games, gamePlayerStats } = leagueTablesOf(game);
  const [championRows, patchRows] = await Promise.all([
    db
      .selectDistinct({ value: gamePlayerStats.championName })
      .from(gamePlayerStats)
      .innerJoin(games, eq(games.id, gamePlayerStats.gameId))
      .where(and(eq(gamePlayerStats.personId, personId), eq(games.isCompleted, true))),
    db
      .selectDistinct({ value: matches.patch })
      .from(gamePlayerStats)
      .innerJoin(games, eq(games.id, gamePlayerStats.gameId))
      .innerJoin(matches, eq(matches.id, games.matchId))
      .where(and(eq(gamePlayerStats.personId, personId), eq(games.isCompleted, true), isNotNull(matches.patch))),
  ]);

  return {
    champions: championRows.flatMap((r) => (r.value === null ? [] : [r.value])).sort(),
    patches: sortPatchesNewestFirst(patchRows.map((r) => r.value!)),
  };
}

/** LoL: rows of the player stats page, as a subquery for `aggregateLeaguePlayerStatsSql`. */
export function leaguePlayerStatsScope(game: GameSlug, personId: number, filters: LeagueStatsFilters): SQLWrapper {
  const { matches } = gameTables(game);
  const { games, gamePlayerStats } = leagueTablesOf(game);

  const conditions = [eq(gamePlayerStats.personId, personId), eq(games.isCompleted, true)];
  if (filters.champion) conditions.push(eq(gamePlayerStats.championName, filters.champion));
  if (filters.role) conditions.push(eq(gamePlayerStats.role, filters.role));
  if (filters.patch) conditions.push(eq(matches.patch, filters.patch));

  return db
    .select({ id: gamePlayerStats.id })
    .from(gamePlayerStats)
    .innerJoin(games, eq(games.id, gamePlayerStats.gameId))
    .innerJoin(matches, eq(matches.id, games.matchId))
    .where(and(...conditions));
}

export type PlayerPressItem = {
  title: string;
  slug: string;
  publisher: string;
  publishedAt: Date | null;
  lang: string;
};

/** Not customizable here (only the /news listing page exposes the language filter) — always the site-locale + English default rule. */
export async function getPlayerPress(game: GameSlug, personId: number, locale: AppLocale, limit = 5): Promise<PlayerPressItem[]> {
  const { news, newsRelations } = gameTables(game);
  const languages = await resolveNewsLanguages(locale);
  const rows = await db
    .select({
      title: news.title,
      slug: news.slug,
      publisher: organizations.name,
      authorName: newsAuthors.name,
      publishedAt: news.publishedAt,
      lang: news.lang,
    })
    .from(newsRelations)
    .innerJoin(news, eq(news.id, newsRelations.newsId))
    .leftJoin(organizations, eq(organizations.id, news.organizationId))
    .leftJoin(newsAuthors, eq(newsAuthors.id, news.authorId))
    .where(
      and(eq(newsRelations.relatableType, "person"), eq(newsRelations.relatableId, personId), isNewsPublishedCondition(game), inArray(news.lang, languages)),
    )
    .orderBy(desc(news.publishedAt))
    .limit(limit);

  return rows.map(({ authorName, ...r }) => ({ ...r, publisher: r.publisher ?? authorName ?? "GCS" }));
}
