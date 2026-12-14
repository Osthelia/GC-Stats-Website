/**
 * GC-Stats - dashboard-tournaments-widget
 *
 * Live, upcoming and inactive tournaments of the game, tab and page kept in the URL.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { getTranslations } from "next-intl/server";
import { AdminLinkTabs } from "@/components/admin/admin-link-tabs";
import { DashboardWidget, DashboardWidgetRow } from "@/components/admin/dashboard-widget";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { REGIONS, normalizeRegion } from "@/lib/tournament-regions";
import { cn } from "@/lib/utils";
import type { DashboardPage, DashboardTournamentRow, DashboardTournamentTab } from "@/lib/admin-dashboard";

const TABS: DashboardTournamentTab[] = ["live", "upcoming", "inactive"];

export async function DashboardTournamentsWidget({
  tab,
  data,
  query,
}: {
  tab: DashboardTournamentTab;
  data: DashboardPage<DashboardTournamentRow>;
  query: Record<string, string>;
}) {
  const t = await getTranslations("admin.dashboard.tournamentsWidget");
  const tDashboard = await getTranslations("admin.dashboard");
  const { tournamentPage: _page, tournamentTab: _tab, ...otherQuery } = query;

  return (
    <DashboardWidget
      header={
        <AdminLinkTabs
          label={tDashboard("tournaments")}
          tabs={TABS.map((key) => ({ key, href: { pathname: "/admin", query: { ...otherQuery, tournamentTab: key } }, label: t(key), active: tab === key }))}
        />
      }
      empty={t("empty")}
      isEmpty={data.rows.length === 0}
      pagination={{
        pathname: "/admin",
        pageParam: "tournamentPage",
        page: data.page,
        totalPages: data.totalPages,
        total: data.total,
        query: { ...otherQuery, tournamentTab: tab },
      }}
    >
      {data.rows.map((tournament) => {
        const region = REGIONS[normalizeRegion(tournament.region)];
        return (
          <DashboardWidgetRow key={tournament.id} href={`/admin/tournaments/${tournament.id}`}>
            <div className="flex min-h-5 items-center justify-between gap-2">
              <span className="truncate text-sm font-medium">{tournament.name}</span>
              <span className="flex shrink-0 items-center gap-1.5">
                <span aria-hidden="true" className={cn("size-1.5 rounded-full", tournament.active ? "bg-success" : "bg-destructive")} />
                <span className="text-xs text-muted-foreground tabular-nums">{tournament.startDate ?? "-"}</span>
              </span>
            </div>
            <Badge variant="outline" className="self-start" style={{ color: region.color, borderColor: `${region.color}40`, background: `${region.color}15` }}>
              {tournament.region ?? region.label}
            </Badge>
          </DashboardWidgetRow>
        );
      })}
    </DashboardWidget>
  );
}
