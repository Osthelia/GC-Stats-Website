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
import { KeyRound, Send, Timer, AlertTriangle, Gauge } from "lucide-react";
import { ORGANIZATION_PERMISSIONS } from "@gc-stats/db";
import { requireDashboardOrgAccess, hasOrgPermission } from "@/lib/dashboard-rbac";
import { getAdminOrganization } from "@/lib/admin-organizations";
import { listOrganizationApiKeys, getOrganizationApiKeysOverview } from "@/lib/dashboard-api-keys";
import { parseEntityId } from "@/lib/entity-id";
import type { AppLocale } from "@/i18n/routing";
import { ApiKeysPanel } from "@/components/dashboard/api-keys-panel";
import { getPartnerAccount } from "@/lib/partner-api/accounts";
import { StatCard } from "@osthelia/dashboard-ui/components/card";
import { PageHeader } from "@osthelia/dashboard-ui/components/page-header";
import { AdminInfoHint } from "@/components/admin/admin-info-hint";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "dashboard.apiKeys" });
  return { title: t("title") };
}

export default async function DashboardOrganizationApiKeysPage({ params }: { params: Promise<{ locale: string; organizationId: string }> }) {
  const { locale, organizationId } = await params;
  const id = parseEntityId(organizationId);
  if (id === null) notFound();

  const { membership } = await requireDashboardOrgAccess(locale as AppLocale, id);
  const t = await getTranslations({ locale, namespace: "dashboard.apiKeys" });
  const canManage = hasOrgPermission(membership, ORGANIZATION_PERMISSIONS.apiKeysManage);

  if (!canManage) {
    const organization = await getAdminOrganization(id);
    if (!organization) notFound();
    return (
      <div className="flex flex-col gap-6">
        <PageHeader variant="plain" title={t("title")} subtitle={t("subtitle")} />
        <p className="rounded-lg border border-dashed bg-muted/30 px-3 py-2 text-sm text-muted-foreground">{t("readOnlyHint")}</p>
      </div>
    );
  }

  const [organization, keys, overview, account] = await Promise.all([
    getAdminOrganization(id),
    listOrganizationApiKeys(id),
    getOrganizationApiKeysOverview(id),
    getPartnerAccount({ type: "organization", organizationId: id }),
  ]);
  if (!organization) notFound();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        variant="plain"
        title={
          <span className="flex items-center gap-2">
            {t("title")}
            <AdminInfoHint>{t("createHint")}</AdminInfoHint>
          </span>
        }
        subtitle={t("subtitle")}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {account && <StatCard label={t("accountLimit")} value={account.rateLimit ?? t("unlimited")} icon={Gauge} tone="primary" />}
        <StatCard label={t("overviewActiveKeys")} value={overview.activeKeys} icon={KeyRound} tone="info" />
        <StatCard label={t("overviewRequests")} value={overview.requestsThisMonth} icon={Send} tone="primary" />
        <StatCard label={t("overviewAvgResponse")} value={t("msValue", { value: overview.avgResponseMs })} icon={Timer} tone="warning" />
        <StatCard
          label={t("overviewErrorRate")}
          value={`${overview.errorRatePercent}%`}
          icon={AlertTriangle}
          tone={overview.errorRatePercent > 0 ? "destructive" : "success"}
        />
      </div>

      <ApiKeysPanel keys={keys} canManage={canManage} statsBasePath={`/dashboard/${id}/api-keys`} organizationId={id} hasPartnerAccess={!!account} />
    </div>
  );
}
