/**
 * GC-Stats - page
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AlertTriangle, KeyRound, Send, Timer } from "lucide-react";
import { PERMISSIONS } from "@gc-stats/db";
import { StatCard } from "@osthelia/dashboard-ui/components/card";
import { PublicApiKeysTable } from "@/components/admin/public-api-keys-table";
import { ApiKeysTabs } from "@/components/admin/api-keys-tabs";
import { getGlobalApiKeysOverview } from "@/lib/admin-api-keys";
import { listAdminPublicApiKeys, PUBLIC_API_KEY_STATUSES, PUBLIC_API_KEYS_PAGE_SIZE, type PublicApiKeyStatusFilter } from "@/lib/admin-public-api-keys";
import { getPublicApiConfig } from "@/lib/public-api/config";
import { hasAccess, requireAdminPermission } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.publicApiKeys" });
  return { title: t("title") };
}
export default async function AdminPublicApiKeysPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  const access = await requireAdminPermission(locale as AppLocale, PERMISSIONS.apiKeysView);
  const t = await getTranslations({ locale, namespace: "admin.publicApiKeys" });
  const tKeys = await getTranslations({ locale, namespace: "admin.apiKeys" });
  const q = (sp.q ?? "").trim();
  const status = (PUBLIC_API_KEY_STATUSES as readonly string[]).includes(sp.status ?? "") ? (sp.status as PublicApiKeyStatusFilter) : null;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const [{ rows, total }, overview, config] = await Promise.all([
    listAdminPublicApiKeys({ q, status, page }),
    getGlobalApiKeysOverview("public"),
    getPublicApiConfig(),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PUBLIC_API_KEYS_PAGE_SIZE));
  const canManage = hasAccess(access, PERMISSIONS.apiKeysManage);
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">{tKeys("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle", { rate: config.ratePerMinute })}</p>
      </div>
      <ApiKeysTabs active="public" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={tKeys("overviewActiveKeys")} value={overview.activeKeys} icon={KeyRound} tone="info" />
        <StatCard label={tKeys("overviewRequests")} value={overview.requestsThisMonth} icon={Send} tone="primary" />
        <StatCard label={tKeys("overviewAvgResponse")} value={tKeys("msValue", { value: overview.avgResponseMs })} icon={Timer} tone="warning" />
        <StatCard
          label={tKeys("overviewErrorRate")}
          value={`${overview.errorRatePercent}%`}
          icon={AlertTriangle}
          tone={overview.errorRatePercent > 0 ? "destructive" : "success"}
        />
      </div>
      <PublicApiKeysTable
        keys={rows}
        canManage={canManage}
        search={{
          placeholder: t("searchPlaceholder"),
          value: q,
          filters: [
            {
              key: "status",
              value: status ?? "",
              label: t("statusFilter"),
              options: [{ value: "", label: t("statusAll") }, ...PUBLIC_API_KEY_STATUSES.map((value) => ({ value, label: t(`status.${value}`) }))],
            },
          ],
        }}
        pager={{ pathname: "/admin/api-keys/public", page, totalPages, total, query: { q, ...(status ? { status } : {}) } }}
      />
    </div>
  );
}
