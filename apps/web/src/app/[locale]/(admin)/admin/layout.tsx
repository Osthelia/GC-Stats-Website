/**
 * GC-Stats — layout
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { GAMES, type GameSlug } from "@gc-stats/db/game";
import { PERMISSIONS } from "@gc-stats/db";
import { getGlobalAccess, requireAdminAccess } from "@/lib/rbac";
import { hasDashboardAccess } from "@/lib/dashboard-rbac";
import { getAdminChangeRequestCounts } from "@/lib/admin-change-requests";
import type { AppLocale } from "@/i18n/routing";
import { SidebarProvider, SidebarInset } from "@osthelia/dashboard-ui/components/sidebar";
import { ThemeProvider } from "@osthelia/dashboard-ui/components/theme-provider";
import { themeInitScript } from "@osthelia/dashboard-ui/lib/theme";
import { densityInitScript } from "@osthelia/dashboard-ui/lib/density";
import { UiLabelsProvider } from "@osthelia/dashboard-ui/components/ui-labels-provider";
import { uiLabels } from "@osthelia/dashboard-ui/lib/labels";
import { AdminSettingsProvider } from "@/components/admin/admin-settings-provider";
import { AdminSidebar } from "@/components/admin/admin-sidebar";
import { AdminHeader } from "@/components/admin/admin-header";
import { countPendingDiscordImages } from "@/lib/admin-discord-image-reviews";
import { getAdminReportCounts } from "@/lib/admin-reports";
import { getRosterWatchTabCounts } from "@/lib/admin-roster-watch";
import { getAdminModerationSuspectCounts } from "@/lib/admin-moderation-suspects";

// Overrides the root layout's "%s — GC-Stats" template for everything under
// /admin — every admin page sets its own short `title` (via generateMetadata
// on that page), resolved into "PageName | GC Stats" here.
export const metadata: Metadata = {
  title: { template: "%s | GC Stats", default: "Admin | GC Stats" },
};

export default async function AdminLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const access = await requireAdminAccess(locale as AppLocale);
  // Each game's sidebar group shows what the viewer may do in that game, and only for a game she can administer.
  // The other sections are not per game: their pages check the every-game permissions, so the sidebar does too.
  const perGame = await Promise.all(GAMES.map((game) => getGlobalAccess(access.userId, game)));
  const gameAccess = GAMES.map((game, i) => ({
    game,
    permissions: [...perGame[i]!.permissions],
    isSuperAdmin: perGame[i]!.isSuperAdmin,
    isGameAdmin: perGame[i]!.isGameAdmin,
  }));

  const can = (permission: string) => access.isSuperAdmin || access.permissions.has(permission);
  // Change requests exist per game: each game's item gets its own dot.
  const pendingChangeRequests = Promise.all(
    gameAccess.map(async ({ game, permissions, isSuperAdmin }) => {
      const canSee = isSuperAdmin || permissions.includes(PERMISSIONS.changeRequestsView);
      return [game, canSee && (await getAdminChangeRequestCounts(game)).pending > 0] as const;
    }),
  ).then((pending) => {
    const byGame = {} as Record<GameSlug, Record<string, boolean>>;
    for (const [game, hasPending] of pending) byGame[game] = { "/admin/change-requests": hasPending };
    return byGame;
  });
  // Roster watch only exists for Valorant, its dot lives in that game's group.
  const pendingRosterWatch = (async () => {
    const valorant = gameAccess.find((entry) => entry.game === "valorant");
    const canSee = valorant && (valorant.isSuperAdmin || valorant.permissions.includes(PERMISSIONS.rosterWatchView));
    if (!canSee) return false;
    const counts = await getRosterWatchTabCounts();
    return counts.roster + counts.unsure > 0;
  })();
  const [gameAlerts, discordImages, reports, rosterWatch, moderation, isDashboard] = await Promise.all([
    pendingChangeRequests,
    can(PERMISSIONS.moderationView) ? countPendingDiscordImages().then((count) => count > 0) : false,
    can(PERMISSIONS.reportsView) ? getAdminReportCounts().then((counts) => counts.pending > 0) : false,
    pendingRosterWatch,
    can(PERMISSIONS.moderationView) ? getAdminModerationSuspectCounts().then((counts) => counts.pending > 0) : false,
    hasDashboardAccess(access.userId),
  ]);
  gameAlerts.valorant["/admin/roster-watch"] = rosterWatch;
  const alerts = {
    "/admin/discord-images": discordImages,
    "/admin/reports": reports,
    "/admin/moderation": moderation,
  };

  return (
    <NextIntlClientProvider>
      <UiLabelsProvider labels={uiLabels[locale as AppLocale]}>
        <ThemeProvider>
          <AdminSettingsProvider>
            <script dangerouslySetInnerHTML={{ __html: themeInitScript + densityInitScript }} />
            <div className="dui-root min-h-svh bg-background text-foreground">
              <SidebarProvider>
                <AdminSidebar
                  permissions={[...access.permissions]}
                  isSuperAdmin={access.isSuperAdmin}
                  games={gameAccess}
                  alerts={alerts}
                  gameAlerts={gameAlerts}
                />
                <SidebarInset className="bg-transparent">
                  <AdminHeader isDashboard={isDashboard} />
                  <div className="flex flex-1 flex-col gap-6 p-4 pt-2 md:p-6 md:pt-2">{children}</div>
                </SidebarInset>
              </SidebarProvider>
            </div>
          </AdminSettingsProvider>
        </ThemeProvider>
      </UiLabelsProvider>
    </NextIntlClientProvider>
  );
}
