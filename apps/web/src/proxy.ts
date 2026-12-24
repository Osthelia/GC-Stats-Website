/**
 * GC-Stats - Proxy utilities
 *
 * i18n routing middleware (Next.js 16 renamed the "middleware" file
 * convention to "proxy"), matches all routes except API, internal Next.js
 * assets, and files with an extension. Also completes game-less URLs of
 * per-game pages: an entity ("/team/3") goes to the default game, the other
 * pages ("/search") to the game the visitor browsed last. Remembers the game
 * of the page being visited (public games only, see PUBLIC_GAMES).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { DEFAULT_GAME, isGameSlug } from "@gc-stats/db/game";
import { routing } from "./i18n/routing";
import { isLegacyEntityPath, withGame } from "./lib/game-href";
import { fallbackPublicGame, isGamePublic } from "./lib/public-games";
import { upgradeOldSession } from "./lib/session-upgrade";
import { recordVisit } from "./lib/visit-count";

const GAME_COOKIE = "gcs-game";
const GAME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

const intlMiddleware = createMiddleware(routing);

export default async function proxy(request: NextRequest, event: NextFetchEvent) {
  // Forwarded to Osthelia ID by next.config: no locale, no visit. It requires the client's address, which only
  // development, without an ingress, lacks.
  if (request.nextUrl.pathname.startsWith("/o-id/")) {
    const headers = new Headers(request.headers);
    if (process.env.NODE_ENV === "development" && !headers.has("x-forwarded-for")) headers.set("x-forwarded-for", "127.0.0.1");
    return NextResponse.next({ request: { headers } });
  }

  // An old login cookie from before Osthelia ID: exchanged for a session (the page loads again with it) or cleared.
  const upgrade = await upgradeOldSession(request);
  if (upgrade?.redirect) return upgrade.apply(NextResponse.redirect(request.nextUrl, 307));
  const response = routedResponse(request, event);
  return upgrade ? upgrade.apply(response) : response;
}

function routedResponse(request: NextRequest, event: NextFetchEvent) {
  // Runs after the response, a visit never slows a page down.
  if (request.method === "GET") event.waitUntil(recordVisit(request.headers));

  const { pathname, search } = request.nextUrl;
  const parts = pathname.split("/").filter(Boolean);
  const locale = parts[0] && (routing.locales as readonly string[]).includes(parts[0]) ? parts[0] : null;
  const segments = locale ? parts.slice(1) : parts;
  const rest = "/" + segments.join("/");

  const cookieGame = request.cookies.get(GAME_COOKIE)?.value;
  // A visitor is never sent into a game that is not public yet, whatever the cookie says.
  const preferred = fallbackPublicGame(isGameSlug(cookieGame) ? cookieGame : DEFAULT_GAME);
  const completed = withGame(rest, isLegacyEntityPath(rest) ? fallbackPublicGame(DEFAULT_GAME) : preferred);
  if (completed !== rest) {
    const url = request.nextUrl.clone();
    url.pathname = (locale ? `/${locale}` : "") + completed;
    url.search = search;
    return NextResponse.redirect(url, 307);
  }

  const response = intlMiddleware(request);
  const visited = segments[0] === "admin" ? segments[1] : segments[0];
  // Only public games are remembered: an admin previewing a hidden game doesn't get redirected into it later.
  if (isGameSlug(visited) && visited !== cookieGame && isGamePublic(visited)) {
    response.cookies.set(GAME_COOKIE, visited, { path: "/", maxAge: GAME_COOKIE_MAX_AGE, sameSite: "lax" });
  }
  return response;
}

export const config = {
  matcher: ["/((?!api|_next|.*\\..*).*)", "/o-id/:path*"],
};
