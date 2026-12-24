/**
 * GC-Stats - page
 *
 * Data Explorer of an organization: usage of the month, access rules and keys.
 * Owners only, once a site admin has granted the organization its access.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Gauge, KeyRound, Send } from "lucide-react";
import { StatCard } from "@osthelia/dashboard-ui/components/card";
import { PageHeader } from "@osthelia/dashboard-ui/components/page-header";
import { AdminInfoHint } from "@/components/admin/admin-info-hint";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { OrgExplorerKeys } from "@/components/dashboard/org-explorer-keys";
import { OrgExplorerRules } from "@/components/dashboard/org-explorer-rules";
import { Link, redirect } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { requireDashboardOrgAccess } from "@/lib/dashboard-rbac";
import { hasAccountEmail, listKeys, listOrgKeyBlocks } from "@/lib/data-explorer/keys";
import { getOrgExplorerSettings, listOrgGrants, listOrgUsage } from "@/lib/data-explorer/org-data";
import { parseEntityId } from "@/lib/entity-id";
import { listOrganizationRoles } from "@/lib/organization-roles-data";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "dashboard.dataExplorer" });
  return { title: t("title") };
}

export default async function DashboardOrganizationDataExplorerPage({ params }: { params: Promise<{ locale: string; organizationId: string }> }) {
  const { locale, organizationId } = await params;
  const id = parseEntityId(organizationId);
  if (id === null) notFound();

  const { access, membership } = await requireDashboardOrgAccess(locale as AppLocale, id);
  const settings = await getOrgExplorerSettings(id);
  if (!membership.isOwner || !settings?.enabled) redirect({ href: `/dashboard/${id}`, locale: locale as AppLocale });

  const [t, tKeys, hasEmail, grants, usage, keys, blocks, roles] = await Promise.all([
    getTranslations({ locale, namespace: "dashboard.dataExplorer" }),
    getTranslations({ locale, namespace: "dataExplorer.keys" }),
    hasAccountEmail(access.userId),
    listOrgGrants(id),
    listOrgUsage(id),
    listKeys({ organizationId: id }),
    listOrgKeyBlocks(id),
    listOrganizationRoles(id),
  ]);
  const platform = usage.reduce((total, row) => total + row.platform, 0);
  const orgKey = usage.reduce((total, row) => total + row.orgKey, 0);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader variant="plain" title={t("title")} subtitle={t("subtitle")} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label={t("quotaUsed")} value={`${platform} / ${settings!.quota}`} icon={Gauge} tone="primary" />
        <StatCard label={t("keyUsed")} value={orgKey} icon={Send} tone="info" />
        <StatCard label={t("linkedKeys")} value={keys.length} icon={KeyRound} tone="warning" />
      </div>

      <OrgExplorerRules organizationId={id} grants={grants} roles={roles} />

      <section className="flex flex-col gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          {t("keysTitle")}
          <AdminInfoHint>{t("keysHint")}</AdminInfoHint>
        </h2>
        {!hasEmail && (
          <p role="alert" className="text-sm text-destructive">
            {tKeys("errors.email")}{" "}
            <Link href="/settings/account" className="font-semibold underline transition-opacity active:opacity-70">
              {tKeys("addEmail")}
            </Link>
          </p>
        )}
        <OrgExplorerKeys organizationId={id} keys={keys} blocks={blocks} />
      </section>

      <AdminSectionCard title={t("usageTitle")}>
        {usage.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("usageEmpty")}</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {usage.map((row) => (
              <li key={row.userId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="font-medium">{row.username ?? "-"}</span>
                <span className="text-muted-foreground tabular-nums">{t("usageRow", { platform: row.platform, orgKey: row.orgKey })}</span>
              </li>
            ))}
          </ul>
        )}
      </AdminSectionCard>
    </div>
  );
}
