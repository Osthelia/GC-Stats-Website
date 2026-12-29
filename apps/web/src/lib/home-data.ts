/**
 * GC-Stats - home-data
 *
 * Home page data: match schedule/results windowed around "now" (past 30d,
 * future 2d) with pagination, home news feed, and active tournament groups.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { desc, eq, asc, and, gte, lt, ne, inArray, isNotNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { unstable_cache } from "next/cache";
import { db } from "@gc-stats/db/client";
import { gameTables } from "@gc-stats/db";
import { newsAuthors, organizations } from "@gc-stats/db";
import { visibleTournament } from "@/lib/ghost-visibility";
import { normalizeRegion, type RegionKey } from "@/lib/tournament-regions";
import { getCurrentLogoUrlsThemed } from "@/lib/admin-logos";
import { buildTeamDisplayResolver } from "@/lib/historical-team-display";
import { slugify } from "@/lib/entity-id";
import { forfeitWinnerId } from "@/lib/forfeit-winner";
import { formatSideScore } from "@/lib/match-score-format";
import { isNewsPublishedCondition } from "@/lib/news-publish-condition";
import { getTranslations } from "next-intl/server";
import { formatTournamentDates } from "@/lib/tournament-dates";
import { HOME_TOURNAMENTS_TAG } from "@/lib/cache-tags";
import type { AppLocale } from "@/i18n/routing";
import type { GameSlug } from "@gc-stats/db/game";

export type MatchStatus = "live" | "upcoming" | "finished";

const MATCH_STATUS: Record<string, MatchStatus> = { pending: "upcoming", live: "live", completed: "finished" };

const INTL_LOCALE: Record<AppLocale, string> = {
  fr: "fr-FR",
  en: "en-US",
  es: "es-ES",
  pt: "pt-BR",
  tr: "tr-TR",
  ja: "ja-JP",
  ko: "ko-KR",
  de: "de-DE",
  zh: "zh-CN",
  it: "it-IT",
  pl: "pl-PL",
  ar: "ar",
  th: "th-TH",
  id: "id-ID",
  vi: "vi-VN",
  fil: "fil-PH",
  "zh-TW": "zh-TW",
};

// Display only — shortens "Game Changers <year>" to "GC <year>" (any year,
// requested explicitly for the home feed, now reused anywhere else a
// tournament name is shown the same way, e.g. the team page). The underlying
// `tournaments.name` rows keep their real migrated V1 names untouched.
export function abbreviateTournamentName(name: string): string {
  return name.replace(/Game Changers (\d{4})/g, "GC $1");
}

export type HomeMatch = {
  id: number;
  status: MatchStatus;
  time: string;
  format: string;
  region: RegionKey;
  aName: string;
  aTag: string;
  aScore: string;
  aLogoUrl: string | null;
  aLogoUrlLight: string | null;
  bName: string;
  bTag: string;
  bScore: string;
  bLogoUrl: string | null;
  bLogoUrlLight: string | null;
  leader: "a" | "b" | null;
  event: string;
  stage: string;
  scheduledAt: Date;
};

export type HomeMatchChunk = { matches: HomeMatch[]; nextOffset: number; hasMore: boolean };
/** First page: the past cursor plus the cursor of the upcoming matches. */
export type HomeMatchPage = HomeMatchChunk & { futureNextOffset: number; futureHasMore: boolean };
export type HomeMatchDirection = "past" | "future";

// `scheduledAt` as ISO string: unstable_cache round-trips through JSON.
type HomeMatchRow = Omit<HomeMatch, "scheduledAt"> & { scheduledAt: string };
type HomeMatchRowPage = { rows: HomeMatchRow[]; nextOffset: number; hasMore: boolean; futureNextOffset: number; futureHasMore: boolean };

// The home feed only ever needs a window around "now" (recent results +
// upcoming schedule), never the full match history.
const HOME_WINDOW_DAYS_PAST = 30;
const HOME_WINDOW_DAYS_FUTURE = 2;
// Safety cap on live matches of the first page (stale "live" statuses must not grow the feed without bound).
const HOME_LIVE_MATCH_CAP = 50;
const HOME_MATCH_PAGE_SIZE = 50;
const HOME_MATCHES_REVALIDATE_SECONDS = 60;

function entrantA(game: GameSlug) {
  const { entrants } = gameTables(game);
  return alias(entrants, "entrant_a");
}
function entrantB(game: GameSlug) {
  const { entrants } = gameTables(game);
  return alias(entrants, "entrant_b");
}

/**
 * One page of the home feed, locale independent so it can be cached once.
 * `first` holds the past window plus the next 2 days, capped separately so a
 * busy live day can never push every past result off that page. `past` and
 * `future` then paginate each side with `offset`, the future one unbounded.
 */
async function fetchHomeMatchRows(game: GameSlug, mode: "first" | "past" | "future", offset: number, limit: number): Promise<HomeMatchRowPage> {
  const { matches, tournaments, stageContainers, stages } = gameTables(game);
  const firstPage = mode === "first";
  const pastOffset = mode === "past" ? offset : 0;
  const futureOffset = mode === "future" ? offset : 0;
  const now = new Date();
  const windowStart = new Date();
  windowStart.setUTCHours(0, 0, 0, 0);
  windowStart.setUTCDate(windowStart.getUTCDate() - HOME_WINDOW_DAYS_PAST);
  const windowEnd = new Date();
  windowEnd.setUTCHours(0, 0, 0, 0);
  windowEnd.setUTCDate(windowEnd.getUTCDate() + HOME_WINDOW_DAYS_FUTURE);

  const baseQuery = () =>
    db
      .select({
        id: matches.id,
        status: matches.status,
        scheduledAt: matches.scheduledAt,
        bestOf: matches.bestOf,
        label: matches.label,
        scoreA: matches.scoreA,
        scoreB: matches.scoreB,
        forfeitWinnerId: forfeitWinnerId(game),
        region: tournaments.region,
        tournamentName: tournaments.name,
        entrantAId: matches.entrantAId,
        entrantBId: matches.entrantBId,
        aDisplayName: entrantA(game).displayName,
        aTeamId: entrantA(game).teamId,
        bDisplayName: entrantB(game).displayName,
        bTeamId: entrantB(game).teamId,
      })
      .from(matches)
      .innerJoin(stageContainers, eq(stageContainers.id, matches.containerId))
      .innerJoin(stages, eq(stages.id, stageContainers.stageId))
      .innerJoin(tournaments, eq(tournaments.id, stages.tournamentId))
      .innerJoin(entrantA(game), eq(entrantA(game).id, matches.entrantAId))
      .innerJoin(entrantB(game), eq(entrantB(game).id, matches.entrantBId));

  // Live matches are always on the first page, whatever their start date, and never counted in the past/future pages.
  const notLive = ne(matches.status, "live");
  // One extra row per side tells whether another page exists.
  const [liveFetched, futureFetched, pastFetched] = await Promise.all([
    firstPage
      ? baseQuery()
          .where(and(eq(matches.status, "live"), isNotNull(matches.scheduledAt), visibleTournament(game)))
          .orderBy(desc(matches.scheduledAt), matches.id)
          .limit(HOME_LIVE_MATCH_CAP)
      : [],
    mode === "past"
      ? []
      : baseQuery()
          .where(and(gte(matches.scheduledAt, now), notLive, visibleTournament(game)))
          .orderBy(asc(matches.scheduledAt), matches.id)
          .limit(limit + 1)
          .offset(futureOffset),
    mode === "future"
      ? []
      : baseQuery()
          .where(and(gte(matches.scheduledAt, windowStart), lt(matches.scheduledAt, now), notLive, visibleTournament(game)))
          .orderBy(desc(matches.scheduledAt), matches.id)
          .limit(limit + 1)
          .offset(pastOffset),
  ]);
  const futureInWindow = firstPage ? futureFetched.filter((m) => m.scheduledAt && m.scheduledAt <= windowEnd) : futureFetched;
  // On the first page the upcoming side takes at most half, so a busy schedule can never push every past result off.
  const futureRows = futureInWindow.slice(0, firstPage ? Math.ceil(limit / 2) : limit);
  const pastLimit = limit - futureRows.length;
  const pastRows = pastFetched.slice(0, pastLimit);
  const all = [...liveFetched, ...pastRows, ...futureRows];

  const teamIds = all.flatMap((m) => [m.aTeamId, m.bTeamId]).filter((id): id is number => id !== null);
  const resolver = await buildTeamDisplayResolver(game, teamIds);

  const side = (teamId: number | null, displayName: string, at: Date) => {
    if (!teamId) return { name: displayName, tag: "?", logoUrl: null, logoUrlLight: null };
    const logos = resolver.logosAt(teamId, at);
    return { name: resolver.nameAt(teamId, at, displayName), tag: resolver.shortNameOf(teamId) ?? "?", logoUrl: logos.dark, logoUrlLight: logos.light };
  };

  const rows: HomeMatchRow[] = [];
  for (const m of all) {
    if (!m.scheduledAt) continue;
    const a = side(m.aTeamId, m.aDisplayName, m.scheduledAt);
    const b = side(m.bTeamId, m.bDisplayName, m.scheduledAt);
    const status = MATCH_STATUS[m.status] ?? "upcoming";
    const leader = status === "upcoming" || m.scoreA == null || m.scoreB == null || m.scoreA === m.scoreB ? null : m.scoreA > m.scoreB ? "a" : "b";
    rows.push({
      id: m.id,
      status,
      time: m.scheduledAt.toISOString().slice(11, 16),
      format: `BO${m.bestOf}`,
      region: normalizeRegion(m.region),
      aName: a.name,
      aTag: a.tag,
      aScore: formatSideScore(m.scoreA, m.entrantAId, m.forfeitWinnerId),
      aLogoUrl: a.logoUrl,
      aLogoUrlLight: a.logoUrlLight,
      bName: b.name,
      bTag: b.tag,
      bScore: formatSideScore(m.scoreB, m.entrantBId, m.forfeitWinnerId),
      bLogoUrl: b.logoUrl,
      bLogoUrlLight: b.logoUrlLight,
      leader,
      event: abbreviateTournamentName(m.tournamentName),
      stage: m.label ?? "",
      scheduledAt: m.scheduledAt.toISOString(),
    });
  }

  const futureNextOffset = futureOffset + futureRows.length;
  const futureHasMore = futureFetched.length > futureRows.length;
  if (mode === "future") return { rows, nextOffset: futureNextOffset, hasMore: futureHasMore, futureNextOffset, futureHasMore };
  return { rows, nextOffset: pastOffset + pastRows.length, hasMore: pastFetched.length > pastLimit, futureNextOffset, futureHasMore };
}

const getCachedHomeMatchRows = unstable_cache(fetchHomeMatchRows, ["home-match-rows"], { revalidate: HOME_MATCHES_REVALIDATE_SECONDS });

/** First page without arguments, then a direction with the previous chunk's `nextOffset`. Days are grouped client side, in the viewer's timezone. */
export async function getHomeMatchPage(game: GameSlug): Promise<HomeMatchPage>;
export async function getHomeMatchPage(game: GameSlug, direction: HomeMatchDirection, offset: number): Promise<HomeMatchChunk>;
export async function getHomeMatchPage(game: GameSlug, direction?: HomeMatchDirection, offset = 0): Promise<HomeMatchPage> {
  const page = await getCachedHomeMatchRows(game, direction ?? "first", offset, HOME_MATCH_PAGE_SIZE);
  return {
    matches: page.rows.map((row) => ({ ...row, scheduledAt: new Date(row.scheduledAt) })),
    nextOffset: page.nextOffset,
    hasMore: page.hasMore,
    futureNextOffset: page.futureNextOffset,
    futureHasMore: page.futureHasMore,
  };
}

export type HomeNewsItem = {
  title: string;
  slug: string;
  excerpt?: string | null;
  publisher: string;
  publisherLogoUrl: string | null;
  publisherLogoUrlLight: string | null;
  date: string;
};

/** `languages`: the viewer's news languages (see `resolveNewsLanguages`). */
export async function getHomeNews(game: GameSlug, locale: AppLocale, languages: string[]): Promise<{ featured: HomeNewsItem | null; items: HomeNewsItem[] }> {
  const { news } = gameTables(game);
  const rows = await db
    .select({
      title: news.title,
      slug: news.slug,
      excerpt: news.excerpt,
      isFeatured: news.isFeatured,
      publishedAt: news.publishedAt,
      organizationId: news.organizationId,
      publisher: organizations.name,
      authorId: newsAuthors.id,
      authorName: newsAuthors.name,
    })
    .from(news)
    .leftJoin(organizations, eq(organizations.id, news.organizationId))
    .leftJoin(newsAuthors, eq(newsAuthors.id, news.authorId))
    .where(and(isNewsPublishedCondition(game), eq(news.showOnHome, true), inArray(news.lang, languages)))
    .orderBy(desc(news.publishedAt))
    .limit(6);

  const logosByOrgId = await getCurrentLogoUrlsThemed(
    "organization",
    rows.map((r) => r.organizationId).filter((id): id is number => id !== null),
  );
  const logosByAuthorId = await getCurrentLogoUrlsThemed(
    "news-author",
    rows.map((r) => (r.organizationId === null ? r.authorId : null)).filter((id): id is number => id !== null),
  );

  const toItem = (r: (typeof rows)[number]): HomeNewsItem => ({
    title: r.title,
    slug: r.slug,
    excerpt: r.excerpt,
    publisher: r.publisher ?? r.authorName ?? "GCS",
    publisherLogoUrl: (r.organizationId ? logosByOrgId.get(r.organizationId) : r.authorId ? logosByAuthorId.get(r.authorId) : undefined)?.dark ?? null,
    publisherLogoUrlLight: (r.organizationId ? logosByOrgId.get(r.organizationId) : r.authorId ? logosByAuthorId.get(r.authorId) : undefined)?.light ?? null,
    date: r.publishedAt ? r.publishedAt.toLocaleDateString(INTL_LOCALE[locale], { day: "numeric", month: "short", year: "numeric" }) : "",
  });

  const featuredRow = rows.find((r) => r.isFeatured);
  const rest = rows.filter((r) => !r.isFeatured).slice(0, 4);

  return { featured: featuredRow ? toItem(featuredRow) : null, items: rest.map(toItem) };
}

export type HomeTournament = {
  id: number;
  slug: string;
  name: string;
  region: string;
  regionColor: string;
  dates: string;
  logoUrl: string | null;
  logoUrlLight: string | null;
};

// Plain objects only (no Map): unstable_cache stores JSON.
const getActiveHomeTournaments = unstable_cache(
  async (game: GameSlug) => {
    const { tournaments } = gameTables(game);
    const rows = await db
      .select({
        id: tournaments.id,
        name: tournaments.name,
        region: tournaments.region,
        status: tournaments.status,
        startDate: tournaments.startDate,
        endDate: tournaments.endDate,
      })
      .from(tournaments)
      .where(and(eq(tournaments.active, true), visibleTournament(game), inArray(tournaments.status, ["live", "upcoming"])))
      .orderBy(asc(tournaments.startDate));
    const logosByTournamentId = await getCurrentLogoUrlsThemed(
      "tournament",
      rows.map((t) => t.id),
      game,
    );
    return rows.map((t) => ({ ...t, logoUrl: logosByTournamentId.get(t.id)?.dark ?? null, logoUrlLight: logosByTournamentId.get(t.id)?.light ?? null }));
  },
  ["home-tournaments"],
  { revalidate: 300, tags: [HOME_TOURNAMENTS_TAG] },
);

export async function getHomeTournamentGroups(
  game: GameSlug,
  regions: Record<RegionKey, { label: string; color: string }>,
  locale: AppLocale,
): Promise<{ label: "ongoing" | "upcomingGroup"; items: HomeTournament[] }[]> {
  const allRows = await getActiveHomeTournaments(game);
  // Upcoming tournaments are only shown when they start within the next 3 months (live ones always show).
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() + 3);
  const cutoffIso = cutoff.toISOString().slice(0, 10);
  const rows = allRows.filter((t) => t.status === "live" || (t.startDate !== null && t.startDate.slice(0, 10) <= cutoffIso));
  const unknownDatesLabel = (await getTranslations({ locale, namespace: "tournamentDates" }))("unknown");

  const toTournament = (t: (typeof rows)[number]): HomeTournament => {
    // normalizeRegion always returns a key of REGIONS ("other" when unknown).
    const region = regions[normalizeRegion(t.region)];
    // Slug from the real name, same as the tournament page's basePath.
    return {
      id: t.id,
      slug: slugify(t.name),
      name: abbreviateTournamentName(t.name),
      region: region.label,
      regionColor: region.color,
      dates: formatTournamentDates(INTL_LOCALE[locale], t.startDate, t.endDate, {
        unknownLabel: unknownDatesLabel,
        dayFormat: { day: "numeric", month: "short" },
        separator: " – ",
      }),
      logoUrl: t.logoUrl,
      logoUrlLight: t.logoUrlLight,
    };
  };

  return [
    { label: "ongoing", items: rows.filter((t) => t.status === "live").map(toTournament) },
    { label: "upcomingGroup", items: rows.filter((t) => t.status === "upcoming").map(toTournament) },
  ];
}
