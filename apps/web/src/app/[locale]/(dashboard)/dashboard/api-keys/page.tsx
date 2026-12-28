/**
 * GC-Stats — page
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { KeyRound, Send, Timer, AlertTriangle, Gauge } from "lucide-react";
import { requireApiKeyAccess } from "@/lib/dashboard-rbac";
import { listPersonalApiKeys, getPersonalApiKeysOverview } from "@/lib/dashboard-personal-api-keys";
import { getPartnerAccount } from "@/lib/partner-api/accounts";
import type { AppLocale } from "@/i18n/routing";
import { ApiKeysPanel } from "@/components/dashboard/api-keys-panel";
import { StatCard } from "@osthelia/dashboard-ui/components/card";
import { PageHeader } from "@osthelia/dashboard-ui/components/page-header";
import { AdminInfoHint } from "@/components/admin/admin-info-hint";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "dashboard.myApiKeys" });
  return { title: t("title") };
}

export default async function DashboardPersonalApiKeysPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const { userId } = await requireApiKeyAccess(locale as AppLocale);
  const t = await getTranslations({ locale, namespace: "dashboard.myApiKeys" });
  const tShared = await getTranslations({ locale, namespace: "dashboard.apiKeys" });

  const [keys, overview, account] = await Promise.all([
    listPersonalApiKeys(userId),
    getPersonalApiKeysOverview(userId),
    getPartnerAccount({ type: "user", userId }),
  ]);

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
        {account && <StatCard label={tShared("accountLimit")} value={account.rateLimit ?? tShared("unlimited")} icon={Gauge} tone="primary" />}
        <StatCard label={tShared("overviewActiveKeys")} value={overview.activeKeys} icon={KeyRound} tone="info" />
        <StatCard label={tShared("overviewRequests")} value={overview.requestsThisMonth} icon={Send} tone="primary" />
        <StatCard label={tShared("overviewAvgResponse")} value={tShared("msValue", { value: overview.avgResponseMs })} icon={Timer} tone="warning" />
        <StatCard
          label={tShared("overviewErrorRate")}
          value={`${overview.errorRatePercent}%`}
          icon={AlertTriangle}
          tone={overview.errorRatePercent > 0 ? "destructive" : "success"}
        />
      </div>

      <ApiKeysPanel keys={keys} canManage statsBasePath="/dashboard/api-keys" organizationId={null} hasPartnerAccess={!!account} />
    </div>
  );
}
