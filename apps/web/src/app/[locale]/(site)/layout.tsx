/**
 * GC-Stats — layout
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { SessionProvider } from "next-auth/react";
import { getSession } from "@/lib/session";
import { getGlobalAccess, hasAccess, listViewableGames, ADMIN_ACCESS_PERMISSION } from "@/lib/rbac";
import { hasDashboardAccess } from "@/lib/dashboard-rbac";
import { listPublishedNewsLanguages } from "@/lib/news-languages";
import { SiteHeader } from "@/components/site-header";
import { getPreferredGame } from "@/lib/game";
import { PreferredGameScope } from "@/lib/use-game";
import { SiteFooter } from "@/components/site-footer";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  const userId = session?.user?.id;
  const [isAdmin, isDashboard, newsLanguageOptions, games, preferredGame] = await Promise.all([
    userId ? getGlobalAccess(userId).then((access) => hasAccess(access, ADMIN_ACCESS_PERMISSION)) : false,
    userId ? hasDashboardAccess(userId) : false,
    listPublishedNewsLanguages(),
    listViewableGames(),
    getPreferredGame(),
  ]);

  // Seeds useSession() with the session already read above: without it the
  // header's account menu shows a skeleton until a client-side round trip to
  // /api/auth/session resolves after hydration.
  // SessionProvider only reads its `session` prop on mount, so the key forces a
  // remount (re-seeding it) when login/logout changes the user after a refresh.
  // Never refetched: /api/auth/session only knows Auth.js sessions.
  return (
    <SessionProvider key={userId ?? "anonymous"} session={session} refetchOnWindowFocus={false}>
      {/* Pages without a game (legal, about...) stay on the game the visitor browsed last. */}
      <PreferredGameScope game={preferredGame} viewableGames={games.map((entry) => entry.game)}>
        <SiteHeader isAdmin={isAdmin} isDashboard={isDashboard} newsLanguageOptions={newsLanguageOptions} games={games} />
        <main className="flex-1">{children}</main>
        <SiteFooter />
      </PreferredGameScope>
    </SessionProvider>
  );
}
