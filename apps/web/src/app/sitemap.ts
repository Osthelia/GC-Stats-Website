/**
 * GC-Stats - sitemap
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { MetadataRoute } from "next";
import { and, eq } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { gameTables } from "@gc-stats/db";
import { visibleTeam, visibleTournament } from "@/lib/ghost-visibility";
import { slugify } from "@/lib/entity-id";
import { isNewsPublishedCondition } from "@/lib/news-publish-condition";
import { routing } from "@/i18n/routing";
import type { GameSlug } from "@gc-stats/db/game";
import { publicGames } from "@/lib/public-games";

/**
 * Native Next.js sitemap served on /sitemap.xml (replaces V1's
 * sitemap:generate cron — computed fresh on every crawl request).
 * Mirrors V1's layout: static pages, every active tournament (with its
 * matches/stats tabs) and every active team. Players and individual matches
 * are deliberately excluded, tens of thousands of them would blow crawl
 * budget for no SEO benefit. A single file stays well under Google's
 * 50,000 URL / 50 MB limit without them.
 */

type ChangeFrequency = MetadataRoute.Sitemap[number]["changeFrequency"];

// Pages that exist once per game, listed under /{game}.
const GAME_STATIC_PATHS: Array<{ path: string; priority: number; changeFrequency: ChangeFrequency }> = [
  { path: "", priority: 1, changeFrequency: "daily" },
  { path: "/tournaments", priority: 0.8, changeFrequency: "weekly" },
  { path: "/news", priority: 0.6, changeFrequency: "daily" },
  { path: "/resources", priority: 0.5, changeFrequency: "weekly" },
  { path: "/calendar", priority: 0.5, changeFrequency: "daily" },
  { path: "/forum", priority: 0.4, changeFrequency: "daily" },
  { path: "/opendata", priority: 0.3, changeFrequency: "weekly" },
];

const STATIC_PATHS: Array<{ path: string; priority: number; changeFrequency: ChangeFrequency }> = [
  { path: "/about", priority: 0.5, changeFrequency: "daily" },
  { path: "/calendar", priority: 0.5, changeFrequency: "daily" },
  { path: "/transparency", priority: 0.5, changeFrequency: "daily" },
  { path: "/finance", priority: 0.5, changeFrequency: "daily" },
  { path: "/developers-doc", priority: 0.2, changeFrequency: "yearly" },
  { path: "/developers-doc/guide", priority: 0.2, changeFrequency: "yearly" },
  { path: "/data", priority: 0.2, changeFrequency: "yearly" },
  { path: "/terms", priority: 0.2, changeFrequency: "yearly" },
  { path: "/privacy", priority: 0.2, changeFrequency: "yearly" },
  { path: "/legal", priority: 0.2, changeFrequency: "yearly" },
  { path: "/takedown", priority: 0.2, changeFrequency: "yearly" },
  { path: "/help/add_tournament", priority: 0.2, changeFrequency: "yearly" },
  { path: "/help/edit_page", priority: 0.2, changeFrequency: "yearly" },
];

const TOURNAMENT_TABS = ["", "/matches", "/stats"];

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = process.env.SITE_URL ?? "http://localhost:3100";
  const base = siteUrl.endsWith("/") ? siteUrl.slice(0, -1) : siteUrl;
  const localize = (path: string) => localizedEntry(base, path);
  const perGame = await Promise.all(publicGames().map((game) => gameEntries(game, localize)));
  return [...STATIC_PATHS.map(({ path, priority, changeFrequency }) => ({ ...localize(path), priority, changeFrequency })), ...perGame.flat()];
}

type Localize = (path: string) => ReturnType<typeof localizedEntry>;

async function gameEntries(game: GameSlug, localize: Localize): Promise<MetadataRoute.Sitemap> {
  const { tournaments, teams, news } = gameTables(game);

  const [tournamentRows, teamRows, newsRows] = await Promise.all([
    db
      .select({ id: tournaments.id, name: tournaments.name })
      .from(tournaments)
      .where(and(eq(tournaments.active, true), visibleTournament(game)))
      .orderBy(tournaments.id),
    db
      .select({ id: teams.id, name: teams.name })
      .from(teams)
      .where(and(eq(teams.isActive, true), visibleTeam(game)))
      .orderBy(teams.id),
    db.select({ slug: news.slug, publishedAt: news.publishedAt }).from(news).where(isNewsPublishedCondition(game)).orderBy(news.slug),
  ]);

  return [
    ...GAME_STATIC_PATHS.map(({ path, priority, changeFrequency }) => ({ ...localize(`/${game}${path}`), priority, changeFrequency })),
    ...tournamentRows.flatMap((t) =>
      TOURNAMENT_TABS.map((tab) => ({
        ...localize(`/${game}/tournaments/${t.id}/${slugify(t.name)}${tab}`),
        priority: 0.9,
        changeFrequency: "weekly" as const,
      })),
    ),
    ...teamRows.map((t) => ({ ...localize(`/${game}/team/${t.id}/${slugify(t.name)}`), priority: 0.6, changeFrequency: "weekly" as const })),
    ...newsRows.map((n) => ({
      ...localize(`/${game}/news/${n.slug}`),
      priority: 0.7,
      changeFrequency: "monthly" as const,
      lastModified: n.publishedAt ?? undefined,
    })),
  ];
}

/** One sitemap entry per path, `url` on the default locale plus `alternates.languages` for every other locale (localePrefix is "always", see i18n/routing.ts). */
function localizedEntry(base: string, path: string): { url: string; alternates: { languages: Record<string, string> } } {
  const languages = Object.fromEntries(routing.locales.map((locale) => [locale, `${base}/${locale}${path}`]));
  return { url: `${base}/${routing.defaultLocale}${path}`, alternates: { languages } };
}
