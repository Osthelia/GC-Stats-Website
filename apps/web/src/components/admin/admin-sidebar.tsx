/**
 * GC-Stats - admin-sidebar
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { GameMark } from "@/components/game-switch-tabs";
import { GcStatsWordmark } from "@/components/site/gc-stats-wordmark";
import { GAMES, type GameSlug } from "@gc-stats/db/game";
import { withGame } from "@/lib/game-href";
import {
  ADMIN_TOP_ITEMS as TOP_ITEMS,
  ADMIN_NAV_GROUPS as NAV_GROUPS,
  ADMIN_GAME_ITEMS as GAME_ITEMS,
  type AdminNavItem as NavItem,
} from "@/lib/admin-nav-items";
import {
  Sidebar,
  SidebarCollapsibleGroup,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuIcon,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@osthelia/dashboard-ui/components/sidebar";

const ALERT_LABEL_KEYS: Record<string, string> = {
  "/admin/change-requests": "pendingChangeRequests",
  "/admin/discord-images": "pendingDiscordImages",
  "/admin/reports": "pendingReports",
  "/admin/roster-watch": "pendingRosterWatch",
  "/admin/moderation": "pendingModeration",
};

function NavItemLabel({ item, label, hasAlert, alertLabel }: { item: NavItem; label: string; hasAlert: boolean; alertLabel: string }) {
  return (
    <>
      <SidebarMenuIcon className="relative">
        <item.icon />
        {hasAlert && (
          <span role="img" aria-label={alertLabel} className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-destructive ring-2 ring-sidebar" />
        )}
      </SidebarMenuIcon>
      <span>{label}</span>
    </>
  );
}

export type AdminSidebarGame = { game: GameSlug; permissions: string[]; isSuperAdmin: boolean; isGameAdmin: boolean };

export function AdminSidebar({
  permissions,
  isSuperAdmin,
  games,
  alerts,
  gameAlerts,
}: {
  permissions: string[];
  isSuperAdmin: boolean;
  games: AdminSidebarGame[];
  alerts: Record<string, boolean>;
  gameAlerts: Record<GameSlug, Record<string, boolean>>;
}) {
  const t = useTranslations("admin.nav");
  const tGame = useTranslations("game");
  const tHeader = useTranslations("admin.header");
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();

  // The dashboard lives at /admin/{game}.
  const isDashboard = pathname === "/admin" || GAMES.some((game) => pathname === `/admin/${game}`);
  const isActive = (item: NavItem, href = item.href) =>
    item.href === "/admin" ? isDashboard : item.exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  const canSeeWith = (granted: string[], superAdmin: boolean) => (item: NavItem) => {
    if (superAdmin) return !item.hiddenWith;
    if (item.superAdminOnly || (item.hiddenWith && granted.includes(item.hiddenWith))) return false;
    return !item.permission || granted.includes(item.permission) || (item.orPermission !== undefined && granted.includes(item.orPermission));
  };
  const canSee = canSeeWith(permissions, isSuperAdmin);

  // Per game, the items the viewer may open there; a game without any (or without admin access) gets no group.
  const gameGroups = games
    .filter((entry) => entry.isGameAdmin)
    .map((entry) => ({
      game: entry.game,
      items: GAME_ITEMS.filter((item) => !item.games || item.games.includes(entry.game)).filter(canSeeWith(entry.permissions, entry.isSuperAdmin)),
    }))
    .filter((group) => group.items.length > 0);

  const visibleGroups = NAV_GROUPS.map((group) => ({ ...group, items: group.items.filter(canSee) })).filter((group) => group.items.length > 0);

  return (
    <Sidebar collapsible="icon" variant="floating">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild tooltip={`GC Stats, ${tHeader("administration")}`}>
              <Link href="/admin" onClick={() => setOpenMobile(false)}>
                <span className="grid size-9 flex-none place-items-center rounded-xl bg-[#e4ae22] text-sm font-bold text-[#0e0e0e]">GC</span>
                <div className="grid flex-1 text-left leading-tight">
                  <GcStatsWordmark className="truncate text-lg font-bold text-sidebar-foreground" />
                  <span className="truncate text-xs text-muted-foreground">{tHeader("administration")}</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {TOP_ITEMS.map((item) => (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton asChild isActive={isActive(item)} tooltip={t(item.labelKey)}>
                    <Link href={item.href} aria-current={isActive(item) ? "page" : undefined} onClick={() => setOpenMobile(false)}>
                      <SidebarMenuIcon>
                        <item.icon />
                      </SidebarMenuIcon>
                      <span>{t(item.labelKey)}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {gameGroups.map(({ game, items }) => (
          <SidebarCollapsibleGroup key={game} label={tGame(game)} className="group-data-[collapsible=icon]:border-b">
            <SidebarGroupContent>
              <div title={tGame(game)} className="hidden justify-center pb-2 text-muted-foreground group-data-[collapsible=icon]:flex">
                <GameMark game={game} />
              </div>
              <SidebarMenu>
                {items.map((item) => {
                  const href = withGame(item.href, game);
                  const alertKey = ALERT_LABEL_KEYS[item.href];
                  return (
                    <SidebarMenuItem key={href}>
                      <SidebarMenuButton asChild isActive={isActive(item, href)} tooltip={`${tGame(game)}: ${t(item.labelKey)}`}>
                        <Link href={href} aria-current={isActive(item, href) ? "page" : undefined} onClick={() => setOpenMobile(false)}>
                          <NavItemLabel
                            item={item}
                            label={t(item.labelKey)}
                            hasAlert={gameAlerts[game]?.[item.href] === true}
                            alertLabel={alertKey ? t(alertKey) : ""}
                          />
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarCollapsibleGroup>
        ))}

        {visibleGroups.map((group) => (
          <SidebarCollapsibleGroup key={group.key} label={t(group.labelKey)}>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const alertKey = ALERT_LABEL_KEYS[item.href];
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton asChild isActive={isActive(item)} tooltip={t(item.labelKey)}>
                        <Link href={item.href} aria-current={isActive(item) ? "page" : undefined} onClick={() => setOpenMobile(false)}>
                          <NavItemLabel item={item} label={t(item.labelKey)} hasAlert={alerts[item.href] === true} alertLabel={alertKey ? t(alertKey) : ""} />
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarCollapsibleGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip={t("backToSite")}>
              <Link href="/">
                <SidebarMenuIcon>
                  <ArrowLeft />
                </SidebarMenuIcon>
                <span>{t("backToSite")}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
