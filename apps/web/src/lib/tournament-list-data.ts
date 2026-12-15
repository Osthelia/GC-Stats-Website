/**
 * GC-Stats - tournament-list-data
 *
 * Public tournaments listing page: paginated, filterable (region, category,
 * year) and sortable query, mirroring V1's public TournamentController::index()
 * behavior with a denser per-page card grid.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, asc, desc, eq, sql, type SQL } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { db } from "@gc-stats/db/client";
import { gameTables } from "@gc-stats/db";
import { visibleTournament } from "@/lib/ghost-visibility";
import { qualifiedColumn } from "@/lib/db-search";
import { getCurrentLogoUrlsThemed } from "@/lib/admin-logos";
import { TOURNAMENT_FACETS_TAG } from "@/lib/cache-tags";
import type { GameSlug } from "@gc-stats/db/game";

export type TournamentListSort = "date" | "name";
export type SortDirection = "asc" | "desc";

export type TournamentListRow = {
  id: number;
  name: string;
  region: string | null;
  category: string | null;
  prizePool: string | null;
  location: string | null;
  startDate: string | null;
  endDate: string | null;
  status: string;
  teamsCount: number;
  logoUrl: string | null;
  logoUrlLight: string | null;
};

// V1's index paginates 12 big hero cards/page — V2 uses a denser card grid
// instead (see tournaments/page.tsx), so more fit comfortably per page.
const PAGE_SIZE = 24;

function teamsCountSql(game: GameSlug) {
  const { tournaments, entrants } = gameTables(game);
  return sql<number>`(
  SELECT COUNT(*) FROM ${entrants} e
  WHERE e.tournament_id = ${qualifiedColumn(tournaments, "id")} AND e.kind = 'team' AND NOT e.disqualified
)`;
}

// Filter options only change through the admin tournament actions, which invalidate the tag.
const getTournamentFacets = unstable_cache(
  async (game: GameSlug): Promise<{ regions: string[]; categories: string[]; years: number[] }> => {
    const { tournaments } = gameTables(game);
    const [regionRows, categoryRows, yearRows] = await Promise.all([
      db
        .selectDistinct({ region: tournaments.region })
        .from(tournaments)
        .where(and(eq(tournaments.active, true), visibleTournament(game), sql`${tournaments.region} IS NOT NULL`)),
      db
        .selectDistinct({ category: tournaments.category })
        .from(tournaments)
        .where(and(eq(tournaments.active, true), visibleTournament(game), sql`${tournaments.category} IS NOT NULL`)),
      db
        .selectDistinct({ year: sql<number>`EXTRACT(YEAR FROM ${tournaments.startDate})::int` })
        .from(tournaments)
        .where(and(eq(tournaments.active, true), visibleTournament(game))),
    ]);
    return {
      regions: regionRows.map((r) => r.region!).sort(),
      categories: categoryRows.map((r) => r.category!).sort(),
      years: yearRows
        .map((r) => r.year)
        .filter((y) => y != null)
        .sort((a, b) => b - a),
    };
  },
  ["tournament-facets"],
  { tags: [TOURNAMENT_FACETS_TAG], revalidate: 3600 },
);

export type TournamentListStatus = "live" | "upcoming" | "finished";
export const TOURNAMENT_LIST_STATUSES: TournamentListStatus[] = ["live", "upcoming", "finished"];

// Upcoming tournaments highlighted above the full list on the unfiltered first page.
const UPCOMING_PREVIEW_SIZE = 6;
// Every live tournament is listed; this only bounds a pathological number of stale "live" statuses.
const LIVE_SAFETY_CAP = 200;

// Anything that is neither live nor upcoming counts as finished, so unexpected status values never vanish from the list.
function statusCondition(game: GameSlug, status: TournamentListStatus) {
  const { tournaments } = gameTables(game);
  return status === "finished" ? sql`(${tournaments.status} IS NULL OR ${tournaments.status} NOT IN ('live', 'upcoming'))` : eq(tournaments.status, status);
}

async function selectTournamentRows(game: GameSlug, where: SQL | undefined, orderBy: SQL[], limit: number, offset = 0): Promise<TournamentListRow[]> {
  const { tournaments } = gameTables(game);
  const rows = await db
    .select({
      id: tournaments.id,
      name: tournaments.name,
      region: tournaments.region,
      category: tournaments.category,
      prizePool: tournaments.prizePool,
      location: tournaments.location,
      startDate: tournaments.startDate,
      endDate: tournaments.endDate,
      status: tournaments.status,
      teamsCount: teamsCountSql(game),
    })
    .from(tournaments)
    .where(where)
    .orderBy(...orderBy)
    .limit(limit)
    .offset(offset);

  const logosByTournamentId = await getCurrentLogoUrlsThemed(
    "tournament",
    rows.map((r) => r.id),
    game,
  );
  return rows.map((r) => ({
    ...r,
    teamsCount: Number(r.teamsCount),
    logoUrl: logosByTournamentId.get(r.id)?.dark ?? null,
    logoUrlLight: logosByTournamentId.get(r.id)?.light ?? null,
  }));
}

// Mirrors V1's public TournamentController::index(): only active tournaments
// are listed, region/category are exact matches, year filters on the calendar
// year of start_date, sort is date (start_date) or name. `status` is a V2 addition.
export async function listPublicTournaments(
  game: GameSlug,
  opts: {
    region: string;
    category: string;
    year: string;
    status: TournamentListStatus | "";
    sort: TournamentListSort;
    direction: SortDirection;
    page: number;
  },
): Promise<{ rows: TournamentListRow[]; total: number; regions: string[]; categories: string[]; years: number[] }> {
  const { tournaments } = gameTables(game);
  const conditions = [eq(tournaments.active, true), visibleTournament(game)];
  if (opts.region) conditions.push(eq(tournaments.region, opts.region));
  if (opts.category) conditions.push(eq(tournaments.category, opts.category));
  if (opts.year && /^\d{4}$/.test(opts.year)) {
    conditions.push(sql`EXTRACT(YEAR FROM ${tournaments.startDate}) = ${Number(opts.year)}`);
  }
  if (opts.status) conditions.push(statusCondition(game, opts.status));
  const where = and(...conditions);

  const orderCol = opts.sort === "name" ? tournaments.name : tournaments.startDate;
  const orderFn = opts.direction === "asc" ? asc : desc;

  const [rows, totalRow, facets] = await Promise.all([
    selectTournamentRows(game, where, [orderFn(orderCol), asc(tournaments.id)], PAGE_SIZE, (opts.page - 1) * PAGE_SIZE),
    db
      .select({ count: sql<number>`count(*)` })
      .from(tournaments)
      .where(where),
    getTournamentFacets(game),
  ]);

  return {
    rows,
    total: Number(totalRow[0]?.count ?? 0),
    ...facets,
  };
}

/** Live tournaments (all) and the next upcoming ones, highlighted above the list on the unfiltered first page. */
export async function listFeaturedTournaments(game: GameSlug): Promise<{ live: TournamentListRow[]; upcoming: TournamentListRow[]; upcomingTotal: number }> {
  const { tournaments } = gameTables(game);
  const base = [eq(tournaments.active, true), visibleTournament(game)];
  const liveWhere = and(...base, statusCondition(game, "live"));
  const upcomingWhere = and(...base, statusCondition(game, "upcoming"));

  const [live, upcoming, upcomingTotalRow] = await Promise.all([
    selectTournamentRows(game, liveWhere, [desc(tournaments.startDate), asc(tournaments.id)], LIVE_SAFETY_CAP),
    // Soonest first, tournaments without a date last.
    selectTournamentRows(game, upcomingWhere, [sql`${tournaments.startDate} ASC NULLS LAST`, asc(tournaments.id)], UPCOMING_PREVIEW_SIZE),
    db
      .select({ count: sql<number>`count(*)` })
      .from(tournaments)
      .where(upcomingWhere),
  ]);
  return { live, upcoming, upcomingTotal: Number(upcomingTotalRow[0]?.count ?? 0) };
}

export const TOURNAMENTS_PAGE_SIZE = PAGE_SIZE;
