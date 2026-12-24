/**
 * GC-Stats - dashboard-matches-widget
 *
 * Live matches, then upcoming ones (future or less than 7 days old), paginated through matchPage.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { getTranslations } from "next-intl/server";
import { DashboardWidget, DashboardWidgetRow } from "@/components/admin/dashboard-widget";
import { AdminEntityLogo } from "@/components/admin/admin-entity-logo";
import { FormattedDate } from "@/components/formatted-date";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import type { DashboardMatchRow, DashboardPage } from "@/lib/admin-dashboard";

export async function DashboardMatchesWidget({ data, query }: { data: DashboardPage<DashboardMatchRow>; query: Record<string, string> }) {
  const t = await getTranslations("admin.dashboard.matchesWidget");

  return (
    <DashboardWidget
      title={t("title")}
      empty={t("empty")}
      isEmpty={data.rows.length === 0}
      pagination={{ pathname: "/admin", pageParam: "matchPage", page: data.page, totalPages: data.totalPages, total: data.total, query }}
    >
      {data.rows.map((match) => (
        <DashboardWidgetRow key={match.id} href={`/admin/tournaments/${match.tournamentId}/matches/${match.id}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <AdminEntityLogo src={match.aLogoUrl} alt="" sizeClassName="size-5" />
              <span className="truncate text-sm font-medium">{match.aName}</span>
            </div>
            <span className="shrink-0 px-1 text-xs font-semibold text-muted-foreground tabular-nums">
              {match.scoreA != null && match.scoreB != null ? `${match.scoreA} - ${match.scoreB}` : t("vs")}
            </span>
            <div className="flex min-w-0 items-center justify-end gap-1.5">
              <span className="truncate text-right text-sm font-medium">{match.bName}</span>
              <AdminEntityLogo src={match.bLogoUrl} alt="" sizeClassName="size-5" />
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <Badge variant={match.status === "live" ? "destructive" : "success"}>{match.status === "live" ? t("statusLive") : t("statusPending")}</Badge>
            <span className="text-xs text-muted-foreground">{match.scheduledAt ? <FormattedDate date={match.scheduledAt} mode="datetime" /> : "-"}</span>
          </div>
        </DashboardWidgetRow>
      ))}
    </DashboardWidget>
  );
}
