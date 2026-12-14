/**
 * GC-Stats - news-languages
 *
 * News language options (published articles on the public site, site locales
 * in the dashboard) and a viewer's effective language preference outside of /news itself, resolved from the mirrored
 * cookie or the locale + English default.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { unstable_cache } from "next/cache";
import { getLocale } from "next-intl/server";
import { db } from "@gc-stats/db/client";
import { gameTables } from "@gc-stats/db";
import { GAMES, type GameSlug } from "@gc-stats/db/game";
import { NEWS_LANGUAGES_COOKIE, parseNewsLanguagesCookie } from "@/lib/news-languages-cookie";
import { defaultNewsLanguages } from "@/lib/news-languages-default";
import { NEWS_LANGUAGES_TAG } from "@/lib/cache-tags";
import { isSiteLocale, localeDisplay, routing, type AppLocale } from "@/i18n/routing";

export { defaultNewsLanguages } from "@/lib/news-languages-default";

export type NewsLanguageOption = { code: string; name: string };

/** Languages with at least one published article, for one game. */
const listStoredPublishedLanguages = unstable_cache(
  async (game: GameSlug): Promise<string[]> => {
    const { news } = gameTables(game);
    const rows = await db.selectDistinct({ lang: news.lang }).from(news).where(eq(news.status, "published"));
    return rows.map((r) => r.lang.trim());
  },
  ["news-languages-published"],
  { revalidate: 3600, tags: [NEWS_LANGUAGES_TAG] },
);

// Language name in the viewer's locale, falling back to the locale's own name, then to the raw code.
function localizeLanguageName(code: string, locale: string): string {
  const fallback = isSiteLocale(code) ? localeDisplay[code].name : code;
  try {
    // Older codes use underscores, Intl only accepts BCP 47 hyphens.
    const name = new Intl.DisplayNames([locale], { type: "language" }).of(code.replace("_", "-"));
    if (!name || name === code) return fallback;
    return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
  } catch {
    return fallback;
  }
}

async function toOptions(codes: readonly string[]): Promise<NewsLanguageOption[]> {
  const locale = await getLocale();
  return codes.map((code) => ({ code, name: localizeLanguageName(code, locale) }));
}

/** Dashboard pickers (articles, streams, VODs): every language of the site. */
export function listSiteLanguages(): Promise<NewsLanguageOption[]> {
  return toOptions(routing.locales);
}

/** Public filters: only languages with published articles, for one game or (header preference) all of them. Site locales come first, in their usual order. */
export async function listPublishedNewsLanguages(game?: GameSlug): Promise<NewsLanguageOption[]> {
  const codes = new Set((await Promise.all((game ? [game] : GAMES).map((g) => listStoredPublishedLanguages(g)))).flat());
  const known = routing.locales.filter((locale) => codes.has(locale));
  return toOptions([...known, ...[...codes].filter((code) => !isSiteLocale(code)).sort()]);
}

/**
 * A viewer's effective news languages outside of `/news` itself (home feed,
 * team/player/org news tabs, ...) — the stored preference (mirrored into a
 * cookie so it's readable at SSR time, see `news-languages-cookie.ts`) when
 * set, else the site locale + English default. `/news` itself layers the
 * explicit `?languages=` URL param on top of this (see its page component).
 */
export async function resolveNewsLanguages(locale: AppLocale): Promise<string[]> {
  const cookieLanguages = parseNewsLanguagesCookie((await cookies()).get(NEWS_LANGUAGES_COOKIE)?.value);
  return cookieLanguages ?? defaultNewsLanguages(locale);
}
