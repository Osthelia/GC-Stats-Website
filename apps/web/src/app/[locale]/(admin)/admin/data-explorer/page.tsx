/**
 * GC-Stats - page
 *
 * Data Explorer usage, errors, impact on the site and settings. Access is
 * granted on the user page.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { AlertTriangle, Send, Users, KeyRound, Wallet } from "lucide-react";
import { PERMISSIONS } from "@gc-stats/db";
import { StatCard } from "@osthelia/dashboard-ui/components/card";
import { Skeleton } from "@osthelia/dashboard-ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { AdminLinkTabs } from "@/components/admin/admin-link-tabs";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import { DataExplorerMonitoring } from "@/components/admin/data-explorer-monitoring";
import { DataExplorerSettingsForm } from "@/components/admin/data-explorer-settings-form";
import { FormattedDate } from "@/components/formatted-date";
import { Link, redirect } from "@/i18n/navigation";
import { DATA_EXPLORER_PAGE_SIZE, getDataExplorerOverview, listDataExplorerErrors, listDataExplorerUsers } from "@/lib/admin-data-explorer";
import { readExplorerConfig } from "@/lib/data-explorer/config";
import { MONITORING_RANGES, type MonitoringRange } from "@/lib/opendata/monitoring";
import { hasAccess, requireAdminAccess } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.dataExplorer" });
  return { title: t("title") };
}

function MonitoringSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-16" />
        ))}
      </div>
      <Skeleton className="h-80 w-full" />
      <Skeleton className="h-80 w-full" />
    </div>
  );
}

export default async function AdminDataExplorerPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ tab?: string; q?: string; page?: string; range?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  const access = await requireAdminAccess(locale as AppLocale);
  const canViewUsers = hasAccess(access, PERMISSIONS.usersView);
  const canManage = hasAccess(access, PERMISSIONS.apiKeysManage);
  if (!canViewUsers && !canManage) redirect({ href: "/admin", locale: locale as AppLocale });
  const t = await getTranslations({ locale, namespace: "admin.dataExplorer" });

  // Settings and monitoring are for the staff who manage the API, users and errors for those who may see users.
  const managed = canManage && (sp.tab === "settings" || sp.tab === "monitoring") ? sp.tab : null;
  const tab = managed ?? (!canViewUsers ? "monitoring" : sp.tab === "errors" ? "errors" : "users");
  const range: MonitoringRange = MONITORING_RANGES.find((r) => r === sp.range) ?? "24h";
  const q = (sp.q ?? "").trim().slice(0, 100);
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  const [overview, userList, errorList] = await Promise.all([
    getDataExplorerOverview(),
    tab === "users" ? listDataExplorerUsers({ q, page }) : null,
    tab === "errors" ? listDataExplorerErrors({ q, page }) : null,
  ]);
  // Uncached: the form must show what is stored.
  const config = tab === "settings" ? await readExplorerConfig() : null;

  const total = (userList ?? errorList)?.total ?? 0;
  const query: Record<string, string> = tab === "errors" ? { tab } : {};
  const userLink = (id: string, username: string | null) => (
    <Link href={`/admin/users/${id}`} className="font-medium underline-offset-4 transition-opacity hover:underline active:opacity-70">
      {username ?? id}
    </Link>
  );

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label={t("enabledUsers")} value={overview.enabledUsers} icon={Users} tone="info" />
        <StatCard label={t("platformRequests")} value={`${overview.platformRequests} / ${overview.budget}`} icon={Send} tone="primary" />
        <StatCard
          label={t("spend")}
          value={`${overview.spend === null ? "-" : overview.spend.toFixed(2)} / ${overview.spendBudget}`}
          icon={Wallet}
          tone={overview.spend !== null && overview.spend >= overview.spendBudget ? "destructive" : "info"}
        />
        <StatCard label={t("personalRequests")} value={overview.personalRequests} icon={KeyRound} tone="warning" />
        <StatCard
          label={t("errorsLastWeek")}
          value={overview.errorsLastWeek}
          icon={AlertTriangle}
          tone={overview.errorsLastWeek > 0 ? "destructive" : "success"}
        />
      </div>

      <AdminLinkTabs
        label={t("title")}
        tabs={[
          ...(canViewUsers
            ? [
                { key: "users", href: "/admin/data-explorer" as const, label: t("tabUsers"), active: tab === "users" },
                {
                  key: "errors",
                  href: { pathname: "/admin/data-explorer" as const, query: { tab: "errors" } },
                  label: t("tabErrors"),
                  active: tab === "errors",
                },
              ]
            : []),
          ...(canManage
            ? (["monitoring", "settings"] as const).map((key) => ({
                key,
                href: { pathname: "/admin/data-explorer" as const, query: { tab: key } },
                label: t(key === "monitoring" ? "tabMonitoring" : "tabSettings"),
                active: tab === key,
              }))
            : []),
        ]}
      />

      {config && <DataExplorerSettingsForm initialConfig={config} />}
      {tab === "monitoring" && (
        // Keyed by range: changing it shows the placeholder again while the statistics run.
        <Suspense key={range} fallback={<MonitoringSkeleton />}>
          <DataExplorerMonitoring range={range} canViewUsers={canViewUsers} />
        </Suspense>
      )}

      {(userList || errorList) && (
        <AdminTableCard
          search={{ searchPlaceholder: t(tab === "users" ? "searchUsers" : "searchErrors"), searchValue: q, query }}
          pager={{
            pathname: "/admin/data-explorer",
            page,
            totalPages: Math.max(1, Math.ceil(total / DATA_EXPLORER_PAGE_SIZE)),
            total,
            query: { ...query, ...(q ? { q } : {}) },
          }}
        >
          {total === 0 && <p className="px-4 py-10 text-center text-sm text-muted-foreground">{t("empty")}</p>}
          {userList && total > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("columnUser")}</TableHead>
                  <TableHead>{t("columnAccess")}</TableHead>
                  <TableHead className="text-right">{t("platformRequests")}</TableHead>
                  <TableHead className="text-right">{t("personalRequests")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {userList.rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>{userLink(row.id, row.username)}</TableCell>
                    <TableCell>
                      <ActiveStatusBadge active={row.enabled} activeLabel={t("accessGranted")} inactiveLabel={t("accessRemoved")} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{row.platform}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.personal}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {errorList && total > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("columnDate")}</TableHead>
                  <TableHead>{t("columnUser")}</TableHead>
                  <TableHead>{t("columnError")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {errorList.rows.map((row) => (
                  <TableRow key={row.id} className="align-top">
                    <TableCell className="text-muted-foreground">
                      <FormattedDate date={row.createdAt} mode="datetime" />
                    </TableCell>
                    <TableCell>{row.userId ? userLink(row.userId, row.username) : "-"}</TableCell>
                    <TableCell className="max-w-xl whitespace-normal">
                      <p className="break-words">{row.message}</p>
                      <p className="font-mono text-xs text-muted-foreground">
                        {row.requestId} · {row.source}
                        {row.httpStatus ? ` · HTTP ${row.httpStatus}` : ""}
                      </p>
                      {row.payload != null && (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-xs text-muted-foreground transition-colors hover:text-foreground active:opacity-70">
                            {t("payload")}
                          </summary>
                          <pre className="mt-1 max-h-60 overflow-auto rounded-md bg-muted p-2 text-xs whitespace-pre-wrap">
                            {JSON.stringify(row.payload, null, 2)}
                          </pre>
                        </details>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </AdminTableCard>
      )}
    </div>
  );
}
