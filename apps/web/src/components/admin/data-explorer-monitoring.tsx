/**
 * GC-Stats - data-explorer-monitoring
 *
 * Impact of the Data Explorer on the site, the monitoring tab of
 * /admin/data-explorer.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { getTranslations } from "next-intl/server";
import { Activity, AlertTriangle, Ban, Clock, Database, Gauge, Hourglass, Users } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, StatCard } from "@osthelia/dashboard-ui/components/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AdminLinkTabs } from "@/components/admin/admin-link-tabs";
import { AdminRefreshButton } from "@/components/admin/admin-refresh-button";
import { OpenDataPressureChart, OpenDataRequestsChart } from "@/components/admin/opendata-monitoring-charts";
import { Link } from "@/i18n/navigation";
import { getExplorerMonitoring } from "@/lib/data-explorer/monitoring";
import { MONITORING_RANGES, type MonitoringRange } from "@/lib/opendata/monitoring";

export async function DataExplorerMonitoring({ range, canViewUsers }: { range: MonitoringRange; canViewUsers: boolean }) {
  const t = await getTranslations("admin.dataExplorer.monitoring");
  const tRange = await getTranslations("admin.opendataMonitoring");
  const tTiers = await getTranslations("admin.dataExplorer.settings.tiers");
  const { summary, requestTimeline, pressureTimeline, consumers, thresholds } = await getExplorerMonitoring(range);
  const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <AdminLinkTabs
          label={tRange("rangeLabel")}
          tabs={MONITORING_RANGES.map((r) => ({
            key: r,
            href: { pathname: "/admin/data-explorer", query: { tab: "monitoring", range: r } },
            label: tRange(`range.${r}`),
            active: r === range,
          }))}
        />
        <AdminRefreshButton label={tRange("refresh")} />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t("requests")} value={summary.requests} icon={Activity} tone="primary" />
        <StatCard label={t("clients")} value={summary.clients} icon={Users} tone="info" />
        <StatCard label={t("queryTime")} value={seconds(summary.queryMs)} icon={Database} tone="primary" />
        <StatCard label={t("p95")} value={seconds(summary.p95Ms)} icon={Gauge} tone="info" />
        <StatCard label={t("avgQueue")} value={seconds(summary.avgQueueMs)} icon={Hourglass} tone="info" />
        <StatCard label={t("limited")} value={summary.limited} icon={Clock} tone="warning" />
        <StatCard label={t("shed")} value={summary.shed} icon={Ban} tone={summary.shed > 0 ? "destructive" : "success"} />
        <StatCard label={t("errors")} value={summary.errors} icon={AlertTriangle} tone={summary.errors > 0 ? "destructive" : "success"} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("requestsChart")}</CardTitle>
        </CardHeader>
        <CardContent>
          <OpenDataRequestsChart data={requestTimeline} range={range} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("loadChart")}</CardTitle>
          <CardDescription>{t("loadChartHint", { elevated: thresholds.elevatedLagMs, critical: thresholds.criticalLagMs })}</CardDescription>
        </CardHeader>
        <CardContent>
          <OpenDataPressureChart data={pressureTimeline} range={range} elevatedLagMs={thresholds.elevatedLagMs} criticalLagMs={thresholds.criticalLagMs} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("consumers")}</CardTitle>
          <CardDescription>{t("consumersHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          {consumers.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">{t("noRequests")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("columnClient")}</TableHead>
                  <TableHead>{t("columnTier")}</TableHead>
                  <TableHead className="text-right">{t("requests")}</TableHead>
                  <TableHead className="text-right">{t("queryTime")}</TableHead>
                  <TableHead className="text-right">{t("limited")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {consumers.map((row) => (
                  <TableRow key={row.key}>
                    <TableCell>
                      {row.userId && !canViewUsers ? (
                        (row.username ?? row.userId)
                      ) : row.userId ? (
                        <Link
                          href={`/admin/users/${row.userId}`}
                          className="font-medium underline-offset-4 transition-opacity hover:underline active:opacity-70"
                        >
                          {row.username ?? row.userId}
                        </Link>
                      ) : (
                        (row.organizationName ?? t("visitor", { hash: row.key }))
                      )}
                    </TableCell>
                    <TableCell>{tTiers(row.tier)}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.requests}</TableCell>
                    <TableCell className="text-right tabular-nums">{seconds(row.queryMs)}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.limited}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
