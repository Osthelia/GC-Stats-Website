/**
 * GC-Stats — page
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Building2, Users, UsersRound, Clapperboard, KeyRound, ShieldCheck, ShieldAlert } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { requireDashboardOrgAccess } from "@/lib/dashboard-rbac";
import { getAdminOrganization } from "@/lib/admin-organizations";
import { getOrganizationAccessCount } from "@/lib/organization-access-data";
import { getEntityLogos, themedLogoUrls } from "@/lib/admin-logos";
import { parseEntityId } from "@/lib/entity-id";
import type { AppLocale } from "@/i18n/routing";
import { CardIcon, StatCard } from "@osthelia/dashboard-ui/components/card";
import { PageHeader } from "@osthelia/dashboard-ui/components/page-header";
import { OrgLogoTile } from "@/components/dashboard/org-logo";
import { OstheliaOrganizationNotice } from "@/components/dashboard/osthelia-organization-notice";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; organizationId: string }> }): Promise<Metadata> {
  const { organizationId } = await params;
  const id = parseEntityId(organizationId);
  const organization = id === null ? null : await getAdminOrganization(id);
  return { title: organization?.name ?? "Dashboard" };
}

export default async function DashboardOrganizationPage({ params }: { params: Promise<{ locale: string; organizationId: string }> }) {
  const { locale, organizationId } = await params;
  const id = parseEntityId(organizationId);
  if (id === null) notFound();

  const { membership } = await requireDashboardOrgAccess(locale as AppLocale, id);
  const organization = await getAdminOrganization(id);
  if (!organization) notFound();

  const t = await getTranslations({ locale, namespace: "dashboard.overview" });
  const tRole = await getTranslations({ locale, namespace: "admin.organizations.edit.role" });
  const [accessCount, logos] = await Promise.all([getOrganizationAccessCount(id), getEntityLogos("organization", id)]);
  const logoUrls = themedLogoUrls(logos, "organization");

  const quickLinks = [
    ...(membership.isTeamLinked ? [] : [{ href: `/dashboard/${id}/profile`, icon: Building2, labelKey: "goProfile" as const }]),
    { href: `/dashboard/${id}/members`, icon: UsersRound, labelKey: "goRoster" },
    ...(membership.isTeamLinked ? [] : [{ href: `/dashboard/${id}/credits`, icon: Clapperboard, labelKey: "goCredits" as const }]),
    { href: `/dashboard/${id}/access`, icon: Users, labelKey: "goMembers" },
    ...(membership.isOwner ? [{ href: `/dashboard/${id}/permissions`, icon: KeyRound, labelKey: "goPermissions" as const }] : []),
  ];

  const roleLabel = membership.isGlobalAdminOverride ? tRole("admin") : membership.isOwner ? tRole("owner") : membership.roleName;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        variant="plain"
        media={<OrgLogoTile name={organization.name} logoUrl={logoUrls.light} darkLogoUrl={logoUrls.dark} className="size-12 rounded-xl text-lg" />}
        title={organization.name}
        subtitle={t("title")}
      />

      <OstheliaOrganizationNotice locale={locale} />

      {membership.isGlobalAdminOverride && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-400">
          <ShieldAlert className="size-4 shrink-0" />
          <span>{t("adminOverrideNotice")}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label={t("statMembers")} value={accessCount} icon={Users} tone="primary" />
        <StatCard label={t("statRole")} value={roleLabel} icon={ShieldCheck} tone="warning" />
        <StatCard label={t("statPermissions")} value={membership.permissions.size} icon={KeyRound} tone="info" />
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("quickLinksTitle")}</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {quickLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="flex items-center gap-3 rounded-2xl border border-border/60 bg-card p-4 text-card-foreground shadow-soft transition-all outline-none hover:-translate-y-0.5 hover:shadow-soft-lg focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-0 active:scale-[0.99]"
            >
              <CardIcon icon={link.icon} tone="primary" />
              <span className="text-sm font-medium">{t(link.labelKey)}</span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
