/**
 * GC-Stats - dashboard-sidebar
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { ArrowLeft, Building2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { GcStatsWordmark } from "@/components/site/gc-stats-wordmark";
import { OrgLogoTile } from "@/components/dashboard/org-logo";
import {
  DASHBOARD_ORG_TOP_ITEMS,
  DASHBOARD_ORG_NAV_GROUPS,
  DASHBOARD_AUTHOR_NAV_ITEMS,
  DASHBOARD_AUTHOR_ADMIN_NAV_ITEMS,
  DASHBOARD_AUTHOR_ADMIN_HREF,
  DASHBOARD_ALL_ORGANIZATIONS_HREF,
  DASHBOARD_API_KEY_NAV_ITEMS,
  DASHBOARD_DISCORD_HREF,
  DASHBOARD_DISCORD_NAV_ITEMS,
  DASHBOARD_TWITCH_HREF,
  DASHBOARD_TWITCH_NAV_ITEMS,
  isDashboardPathIn,
  stripDashboardGame,
  type DashboardNavItem,
} from "@/lib/dashboard-nav-items";
import {
  Sidebar,
  SidebarCollapsibleGroup,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuIcon,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@osthelia/dashboard-ui/components/sidebar";

export type DashboardOrgSummary = {
  organizationId: number;
  organizationName: string;
  roleName: string;
  isOwner: boolean;
  permissions: string[];
  isGlobalAdminOverride: boolean;
  isTeamLinked: boolean;
  hasDataExplorer: boolean;
  logoUrl: string | null;
  darkLogoUrl: string | null;
};

type SpaceItem = { href: string; labelKey: string; icon: DashboardNavItem["icon"]; exact?: boolean };

/** Same shell as the admin sidebar (floating, collapsible groups, rail). Cross-organization switching lives in the header (OrgSwitcher), so this sidebar only ever shows the active organization's own nav. */
export function DashboardSidebar({ organizations, isAuthorAdmin = false }: { organizations: DashboardOrgSummary[]; isAuthorAdmin?: boolean }) {
  const t = useTranslations("dashboard.nav");
  const pathname = stripDashboardGame(usePathname());
  const { setOpenMobile } = useSidebar();

  const isAuthorAdminSpace = isDashboardPathIn(pathname, DASHBOARD_AUTHOR_ADMIN_HREF);
  const isAuthorSpace = isDashboardPathIn(pathname, "/dashboard/author");
  const isApiKeySpace = isDashboardPathIn(pathname, "/dashboard/api-keys");
  const isDiscordSpace = isDashboardPathIn(pathname, DASHBOARD_DISCORD_HREF);
  const isTwitchSpace = isDashboardPathIn(pathname, DASHBOARD_TWITCH_HREF);
  const individualSpace: { labelKey: string; items: SpaceItem[] } | null = isAuthorAdminSpace
    ? { labelKey: "authorAdminSpace", items: DASHBOARD_AUTHOR_ADMIN_NAV_ITEMS }
    : isAuthorSpace
      ? { labelKey: "authorSpace", items: DASHBOARD_AUTHOR_NAV_ITEMS }
      : isApiKeySpace
        ? { labelKey: "apiKeySpace", items: DASHBOARD_API_KEY_NAV_ITEMS }
        : isDiscordSpace
          ? { labelKey: "discordSpace", items: DASHBOARD_DISCORD_NAV_ITEMS }
          : isTwitchSpace
            ? { labelKey: "twitchSpace", items: DASHBOARD_TWITCH_NAV_ITEMS }
            : null;
  const orgMatch = /^\/dashboard\/(\d+)/.exec(pathname);
  const activeOrgId = orgMatch ? Number(orgMatch[1]) : null;
  const activeOrg = organizations.find((o) => o.organizationId === activeOrgId) ?? null;

  const canSee = (item: DashboardNavItem) =>
    !!activeOrg &&
    (!item.ownerOnly || activeOrg.isOwner) &&
    (!item.permission || activeOrg.permissions.includes(item.permission)) &&
    !(item.hiddenForTeamLinked && activeOrg.isTeamLinked) &&
    (!item.requiresDataExplorer || activeOrg.hasDataExplorer);
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  const visibleGroups = activeOrg
    ? DASHBOARD_ORG_NAV_GROUPS.map((group) => ({ ...group, items: group.items.filter(canSee) })).filter((group) => group.items.length > 0)
    : [];

  const navButton = (href: string, label: string, Icon: DashboardNavItem["icon"], active: boolean) => (
    <SidebarMenuItem key={href}>
      <SidebarMenuButton asChild isActive={active} tooltip={label}>
        <Link href={href} aria-current={active ? "page" : undefined} onClick={() => setOpenMobile(false)}>
          <SidebarMenuIcon>
            <Icon />
          </SidebarMenuIcon>
          <span>{label}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );

  return (
    <Sidebar collapsible="icon" variant="floating">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild tooltip={activeOrg ? activeOrg.organizationName : `GC Stats, ${t("brand")}`}>
              <Link href={activeOrg ? `/dashboard/${activeOrg.organizationId}` : "/dashboard"} onClick={() => setOpenMobile(false)}>
                {activeOrg ? (
                  <>
                    <OrgLogoTile
                      name={activeOrg.organizationName}
                      logoUrl={activeOrg.logoUrl}
                      darkLogoUrl={activeOrg.darkLogoUrl}
                      className="size-9 flex-none rounded-xl text-sm"
                    />
                    <div className="grid flex-1 text-left leading-tight">
                      <span className="truncate text-base font-bold text-sidebar-foreground">{activeOrg.organizationName}</span>
                      <span className="truncate text-xs text-muted-foreground">{t("brand")}</span>
                    </div>
                  </>
                ) : (
                  <>
                    <span className="grid size-9 flex-none place-items-center rounded-xl bg-[#e4ae22] text-sm font-bold text-[#0e0e0e]">GC</span>
                    <div className="grid flex-1 text-left leading-tight">
                      <GcStatsWordmark className="truncate text-lg font-bold text-sidebar-foreground" />
                      <span className="truncate text-xs text-muted-foreground">{t("brand")}</span>
                    </div>
                  </>
                )}
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {isAuthorAdmin && (
          <SidebarGroup>
            <SidebarGroupLabel className="truncate">{t("groupAdmin")}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {navButton(DASHBOARD_ALL_ORGANIZATIONS_HREF, t("allOrganizations"), Building2, isDashboardPathIn(pathname, DASHBOARD_ALL_ORGANIZATIONS_HREF))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
        {individualSpace ? (
          <SidebarGroup>
            <SidebarGroupLabel className="truncate">{t(individualSpace.labelKey)}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {individualSpace.items.map((item) =>
                  navButton(item.href, t(item.labelKey), item.icon, item.exact ? pathname === item.href : isActive(item.href)),
                )}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ) : activeOrg ? (
          <>
            <SidebarGroup>
              <SidebarGroupLabel className="flex items-center gap-1.5 truncate">
                <span className="truncate">{activeOrg.organizationName}</span>
                {activeOrg.isGlobalAdminOverride && (
                  <span className="flex-none rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium normal-case tracking-normal text-amber-600 dark:text-amber-400">
                    {t("adminAccess")}
                  </span>
                )}
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {DASHBOARD_ORG_TOP_ITEMS.map((item) => {
                    const href = item.href(activeOrg.organizationId);
                    return navButton(href, t(item.labelKey), item.icon, item.exact ? pathname === href : isActive(href));
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>

            {visibleGroups.map((group) => (
              <div key={group.key} data-guide={`nav-${group.key}`}>
                <SidebarCollapsibleGroup label={t(group.labelKey)}>
                  <SidebarGroupContent>
                    <SidebarMenu>
                      {group.items.map((item) => {
                        const href = item.href(activeOrg.organizationId);
                        return navButton(href, t(item.labelKey), item.icon, isActive(href));
                      })}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </SidebarCollapsibleGroup>
              </div>
            ))}
          </>
        ) : (
          <p className="px-4 py-2 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">{t("noOrganizationSelected")}</p>
        )}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>{navButton("/", t("backToSite"), ArrowLeft, false)}</SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
