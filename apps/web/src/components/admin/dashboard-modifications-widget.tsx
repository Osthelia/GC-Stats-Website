/**
 * GC-Stats - dashboard-modifications-widget
 *
 * Recent changes of the teams or the players, one widget shared by both.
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
import type { DashboardModificationRow, DashboardPage } from "@/lib/admin-dashboard";

export async function DashboardModificationsWidget({
  type,
  data,
  query,
}: {
  type: "team" | "player";
  data: DashboardPage<DashboardModificationRow>;
  query: Record<string, string>;
}) {
  const t = await getTranslations(`admin.dashboard.${type === "team" ? "teamModificationsWidget" : "playerModificationsWidget"}`);
  const tCauser = await getTranslations("admin.dashboard");

  return (
    <DashboardWidget
      title={t("title")}
      empty={t("empty")}
      isEmpty={data.rows.length === 0}
      pagination={{
        pathname: "/admin",
        pageParam: type === "team" ? "teamPage" : "playerPage",
        page: data.page,
        totalPages: data.totalPages,
        total: data.total,
        query,
      }}
    >
      {data.rows.map((row) => (
        <DashboardWidgetRow key={row.id} href={row.subjectId != null ? `/admin/${type === "team" ? "teams" : "players"}/${row.subjectId}` : null}>
          <div className="flex min-h-5 items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <AdminEntityLogo src={row.subjectLogoUrl} alt="" sizeClassName="size-5" />
              <span className="truncate text-sm font-medium">{row.subjectName ?? t("deletedSubject")}</span>
            </div>
            <span className="shrink-0 text-xs text-muted-foreground">
              <FormattedDate date={row.createdAt} mode="datetime" />
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <Badge variant="default" className="truncate">
              {row.event ?? "-"}
            </Badge>
            <span className="shrink-0 text-xs text-muted-foreground">{row.causerUsername ?? tCauser("causerSystem")}</span>
          </div>
        </DashboardWidgetRow>
      ))}
    </DashboardWidget>
  );
}
