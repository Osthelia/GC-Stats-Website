/**
 * GC-Stats - org-switcher
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { Bot, Check, ChevronsUpDown, Newspaper, KeySquare, MessageSquare, UsersRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@osthelia/dashboard-ui/components/dropdown-menu";
import { Link, usePathname } from "@/i18n/navigation";
import { DASHBOARD_AUTHOR_ADMIN_HREF, DASHBOARD_DISCORD_HREF, DASHBOARD_TWITCH_HREF, isDashboardPathIn, stripDashboardGame } from "@/lib/dashboard-nav-items";
import { OrgLogoTile } from "@/components/dashboard/org-logo";

const ITEM = "cursor-pointer gap-2.5 active:brightness-95";

export type DashboardOrgSwitcherItem = {
  organizationId: number;
  organizationName: string;
  logoUrl: string | null;
  darkLogoUrl: string | null;
  isGlobalAdminOverride: boolean;
};

/** Header org switcher, replaces the old sidebar "Vos organisations" list. Reads the active organization from the URL, same pattern as DashboardSidebar. `isAuthor`/`hasApiKey` each add a fixed individual-space entry so a member with several kinds of access can jump between them from anywhere. */
export function OrgSwitcher({
  organizations,
  isAuthor = false,
  hasApiKey = false,
  hasDiscord = false,
  hasTwitch = false,
  isAuthorAdmin = false,
}: {
  organizations: DashboardOrgSwitcherItem[];
  isAuthor?: boolean;
  hasApiKey?: boolean;
  hasDiscord?: boolean;
  hasTwitch?: boolean;
  isAuthorAdmin?: boolean;
}) {
  const t = useTranslations("dashboard.switcher");
  const pathname = stripDashboardGame(usePathname());

  const isAuthorAdminSpace = isDashboardPathIn(pathname, DASHBOARD_AUTHOR_ADMIN_HREF);
  const isAuthorSpace = isDashboardPathIn(pathname, "/dashboard/author");
  const isApiKeySpace = isDashboardPathIn(pathname, "/dashboard/api-keys");
  const isDiscordSpace = isDashboardPathIn(pathname, DASHBOARD_DISCORD_HREF);
  const isTwitchSpace = isDashboardPathIn(pathname, DASHBOARD_TWITCH_HREF);
  const orgMatch = /^\/dashboard\/(\d+)/.exec(pathname);
  const activeId = orgMatch ? Number(orgMatch[1]) : null;
  const active = organizations.find((o) => o.organizationId === activeId) ?? null;

  if (organizations.length === 0 && !isAuthor && !hasApiKey && !hasDiscord && !hasTwitch && !isAuthorAdmin) return null;

  const label = isAuthorAdminSpace
    ? t("authorAdminSpace")
    : isAuthorSpace
      ? t("authorSpace")
      : isApiKeySpace
        ? t("apiKeySpace")
        : isDiscordSpace
          ? t("discordSpace")
          : isTwitchSpace
            ? t("twitchSpace")
            : active
              ? active.organizationName
              : t("selectOrganization");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="px-2.5 has-[>svg]:px-2.5">
          {isAuthorAdminSpace ? (
            <UsersRound className="size-5 rounded-md text-muted-foreground" />
          ) : isAuthorSpace ? (
            <Newspaper className="size-5 rounded-md text-muted-foreground" />
          ) : isApiKeySpace ? (
            <KeySquare className="size-5 rounded-md text-muted-foreground" />
          ) : isDiscordSpace ? (
            <Bot className="size-5 rounded-md text-muted-foreground" />
          ) : isTwitchSpace ? (
            <MessageSquare className="size-5 rounded-md text-muted-foreground" />
          ) : (
            <OrgLogoTile
              name={active?.organizationName ?? null}
              logoUrl={active?.logoUrl ?? null}
              darkLogoUrl={active?.darkLogoUrl ?? null}
              className="size-5 rounded-md"
            />
          )}
          <span className="max-w-40 truncate">{label}</span>
          <ChevronsUpDown className="size-3.5 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" aria-label={t("selectOrganization")} className="max-h-80 w-64">
        {isAuthorAdmin && (
          <DropdownMenuItem asChild className={ITEM}>
            <Link href={DASHBOARD_AUTHOR_ADMIN_HREF}>
              <UsersRound className="size-6 p-1" />
              <span className="min-w-0 flex-1 truncate">{t("authorAdminSpace")}</span>
              {isAuthorAdminSpace && <Check className="size-3.5 text-primary" />}
            </Link>
          </DropdownMenuItem>
        )}
        {isAuthor && (
          <DropdownMenuItem asChild className={ITEM}>
            <Link href="/dashboard/author">
              <Newspaper className="size-6 p-1" />
              <span className="min-w-0 flex-1 truncate">{t("authorSpace")}</span>
              {isAuthorSpace && <Check className="size-3.5 text-primary" />}
            </Link>
          </DropdownMenuItem>
        )}
        {hasApiKey && (
          <DropdownMenuItem asChild className={ITEM}>
            <Link href="/dashboard/api-keys">
              <KeySquare className="size-6 p-1" />
              <span className="min-w-0 flex-1 truncate">{t("apiKeySpace")}</span>
              {isApiKeySpace && <Check className="size-3.5 text-primary" />}
            </Link>
          </DropdownMenuItem>
        )}
        {hasDiscord && (
          <DropdownMenuItem asChild className={ITEM}>
            <Link href={DASHBOARD_DISCORD_HREF}>
              <Bot className="size-6 p-1" />
              <span className="min-w-0 flex-1 truncate">{t("discordSpace")}</span>
              {isDiscordSpace && <Check className="size-3.5 text-primary" />}
            </Link>
          </DropdownMenuItem>
        )}
        {hasTwitch && (
          <DropdownMenuItem asChild className={ITEM}>
            <Link href={DASHBOARD_TWITCH_HREF}>
              <MessageSquare className="size-6 p-1" />
              <span className="min-w-0 flex-1 truncate">{t("twitchSpace")}</span>
              {isTwitchSpace && <Check className="size-3.5 text-primary" />}
            </Link>
          </DropdownMenuItem>
        )}
        {(isAuthorAdmin || isAuthor || hasApiKey || hasDiscord || hasTwitch) && organizations.length > 0 && <DropdownMenuSeparator />}
        {organizations.map((org) => (
          <DropdownMenuItem key={org.organizationId} asChild className={ITEM}>
            <Link href={`/dashboard/${org.organizationId}`}>
              <OrgLogoTile name={org.organizationName} logoUrl={org.logoUrl} darkLogoUrl={org.darkLogoUrl} className="size-6 rounded-md" />
              <span className="min-w-0 flex-1 truncate">{org.organizationName}</span>
              {org.isGlobalAdminOverride && <Badge variant="warning">{t("adminAccess")}</Badge>}
              {org.organizationId === activeId && <Check className="size-3.5 text-primary" />}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
