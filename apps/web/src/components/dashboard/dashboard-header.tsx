/**
 * GC-Stats - dashboard-header
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import type { GameSlug } from "@gc-stats/db/game";
import { SidebarTrigger } from "@osthelia/dashboard-ui/components/sidebar";
import { AdminSettingsMenu } from "@/components/admin/admin-settings-menu";
import { AdminUserMenu } from "@/components/admin/admin-user-menu";
import { usePathname } from "@/i18n/navigation";
import { matchDashboardNavItemLabel, stripDashboardGame } from "@/lib/dashboard-nav-items";
import { DashboardGuide } from "@/components/dashboard/dashboard-guide";
import { DashboardGameSwitcher } from "@/components/dashboard/dashboard-game-switcher";
import { OrgSwitcher, type DashboardOrgSwitcherItem } from "@/components/dashboard/org-switcher";

export function DashboardHeader({
  organizations,
  isAuthor = false,
  hasApiKey = false,
  hasDiscord = false,
  hasTwitch = false,
  isAuthorAdmin = false,
  isAdmin,
  games,
}: {
  organizations: DashboardOrgSwitcherItem[];
  isAuthor?: boolean;
  hasApiKey?: boolean;
  hasDiscord?: boolean;
  hasTwitch?: boolean;
  isAuthorAdmin?: boolean;
  isAdmin: boolean;
  games: readonly GameSlug[];
}) {
  const t = useTranslations("dashboard.nav");
  const pathname = stripDashboardGame(usePathname());

  return (
    <header data-slot="dashboard-header" className="sticky top-0 z-10 flex h-16 flex-none items-center gap-2 bg-background/80 px-4 backdrop-blur md:px-6">
      <SidebarTrigger />
      <div className="ml-2 min-w-0 w-1/3 truncate">
        <span className="text-sm font-medium">{t(matchDashboardNavItemLabel(pathname))}</span>
      </div>
      <div className="ml-auto flex items-center gap-3">
        <DashboardGuide offer={organizations.length > 0} />
        <div data-guide="game-switcher" className="empty:hidden">
          <DashboardGameSwitcher games={games} />
        </div>
        <div data-guide="org-switcher">
          <OrgSwitcher
            organizations={organizations}
            isAuthor={isAuthor}
            hasApiKey={hasApiKey}
            hasDiscord={hasDiscord}
            hasTwitch={hasTwitch}
            isAuthorAdmin={isAuthorAdmin}
          />
        </div>
        <AdminSettingsMenu />
        <AdminUserMenu isAdmin={isAdmin} isDashboard />
      </div>
    </header>
  );
}
