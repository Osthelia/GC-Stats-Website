/**
 * GC-Stats — page
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { Newspaper, KeySquare, UsersRound, Bot, MessageSquare } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { requireDashboardAccess } from "@/lib/dashboard-rbac";
import { getCurrentLogoUrlsThemed } from "@/lib/admin-logos";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { IconTile } from "@osthelia/dashboard-ui/components/icon-tile";
import { OrgLogoTile } from "@/components/dashboard/org-logo";
import { AdminOrgList } from "@/components/dashboard/admin-org-list";
import type { AppLocale } from "@/i18n/routing";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "dashboard.picker" });
  return { title: t("title") };
}

/**
 * Landing spot with no organization selected yet: a single organization
 * skips straight to it, several show a simple picker (no dashboard "home"
 * page otherwise).
 */
export default async function DashboardHomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const access = await requireDashboardAccess(locale as AppLocale);

  const ownMemberships = access.memberships.filter((m) => !m.isGlobalAdminOverride);
  const adminMemberships = access.memberships.filter((m) => m.isGlobalAdminOverride);

  // Only auto-skip the picker when there's a single destination overall
  // (one organization, or one of the individual spaces alone) — with
  // several, the picker stays so every space stays reachable instead of
  // always bouncing straight past it. The global admin override is never
  // counted here: an admin with no organization of their own but the
  // override still lands on the picker, to browse every organization.
  const destinationCount =
    ownMemberships.length + (access.isAuthor ? 1 : 0) + (access.hasApiKey ? 1 : 0) + (access.hasDiscord ? 1 : 0) + (access.hasTwitch ? 1 : 0);
  if (destinationCount === 1) {
    if (ownMemberships.length === 1) redirect({ href: `/dashboard/${ownMemberships[0]!.organizationId}`, locale: locale as AppLocale });
    if (access.isAuthor) redirect({ href: "/dashboard/author", locale: locale as AppLocale });
    if (access.hasApiKey) redirect({ href: "/dashboard/api-keys", locale: locale as AppLocale });
    if (access.hasDiscord) redirect({ href: "/dashboard/discord", locale: locale as AppLocale });
    redirect({ href: "/dashboard/twitch", locale: locale as AppLocale });
  }

  const t = await getTranslations({ locale, namespace: "dashboard.picker" });
  const logoUrls = await getCurrentLogoUrlsThemed(
    "organization",
    access.memberships.map((m) => m.organizationId),
  );

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {access.isAuthorAdmin && (
            <Link
              href="/dashboard/authors"
              className="flex items-center gap-3 border-dashed rounded-2xl border border-border/60 bg-card p-4 shadow-soft transition-all outline-none hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-soft-lg focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-0 active:scale-[0.99]"
            >
              <IconTile>
                <UsersRound />
              </IconTile>
              <span className="min-w-0 flex-1 truncate font-medium">{t("authorAdminSpace")}</span>
              <Badge variant="warning">{t("adminBadge")}</Badge>
            </Link>
          )}
          {access.isAuthor && (
            <Link
              href="/dashboard/author"
              className="flex items-center gap-3 rounded-2xl border border-border/60 bg-card p-4 shadow-soft transition-all outline-none hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-soft-lg focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-0 active:scale-[0.99]"
            >
              <IconTile>
                <Newspaper />
              </IconTile>
              <span className="min-w-0 truncate font-medium">{t("authorSpace")}</span>
            </Link>
          )}
          {access.hasApiKey && (
            <Link
              href="/dashboard/api-keys"
              className="flex items-center gap-3 rounded-2xl border border-border/60 bg-card p-4 shadow-soft transition-all outline-none hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-soft-lg focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-0 active:scale-[0.99]"
            >
              <IconTile>
                <KeySquare />
              </IconTile>
              <span className="min-w-0 truncate font-medium">{t("apiKeySpace")}</span>
            </Link>
          )}
          {access.hasDiscord && (
            <Link
              href="/dashboard/discord"
              className="flex items-center gap-3 rounded-2xl border border-border/60 bg-card p-4 shadow-soft transition-all outline-none hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-soft-lg focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-0 active:scale-[0.99]"
            >
              <IconTile>
                <Bot />
              </IconTile>
              <span className="min-w-0 truncate font-medium">{t("discordSpace")}</span>
            </Link>
          )}
          {access.hasTwitch && (
            <Link
              href="/dashboard/twitch"
              className="flex items-center gap-3 rounded-2xl border border-border/60 bg-card p-4 shadow-soft transition-all outline-none hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-soft-lg focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-0 active:scale-[0.99]"
            >
              <IconTile>
                <MessageSquare />
              </IconTile>
              <span className="min-w-0 truncate font-medium">{t("twitchSpace")}</span>
            </Link>
          )}
          {ownMemberships.map((m) => (
            <Link
              key={m.organizationId}
              href={`/dashboard/${m.organizationId}`}
              className="flex items-center gap-3 rounded-2xl border border-border/60 bg-card p-4 shadow-soft transition-all outline-none hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-soft-lg focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-0 active:scale-[0.99]"
            >
              <OrgLogoTile
                name={m.organizationName}
                logoUrl={logoUrls.get(m.organizationId)?.light ?? null}
                darkLogoUrl={logoUrls.get(m.organizationId)?.dark ?? null}
                className="size-10"
              />
              <span className="min-w-0 truncate font-medium">{m.organizationName}</span>
            </Link>
          ))}
        </div>
      </div>

      {adminMemberships.length > 0 && (
        <div className="flex flex-col gap-3">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{t("allOrganizations")}</h2>
            <p className="text-sm text-muted-foreground">{t("allOrganizationsSubtitle")}</p>
          </div>
          <AdminOrgList
            organizations={adminMemberships.map((m) => ({
              organizationId: m.organizationId,
              organizationName: m.organizationName,
              logoUrl: logoUrls.get(m.organizationId)?.light ?? null,
              darkLogoUrl: logoUrls.get(m.organizationId)?.dark ?? null,
              tags: m.organizationTags,
            }))}
          />
        </div>
      )}
    </div>
  );
}
