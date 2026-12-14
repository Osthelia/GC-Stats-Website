/**
 * GC-Stats - tournament-stages-overview
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { stageContainerStatusBadgeVariant } from "@/lib/status-colors";
import type { AdminStageRow } from "@/lib/admin-tournament-detail";

/**
 * Read only overview of the stages and containers of a tournament, with their status and match count.
 * The bracket management page holds the editing.
 */
export async function TournamentStagesOverview({ tournamentId, stages }: { tournamentId: number; stages: AdminStageRow[] }) {
  const t = await getTranslations("admin.tournaments.stages");
  const tPage = await getTranslations("admin.tournaments");

  return (
    <AdminSectionCard
      title={t("heading")}
      actions={
        <Button variant="outline" size="sm" asChild>
          <Link href={`/admin/tournaments/${tournamentId}/bracket-editor`}>{tPage("bracketManagementButton")}</Link>
        </Button>
      }
    >
      {stages.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{t("empty")}</p>}

      <div className="flex flex-col gap-5">
        {stages.map((stage) => (
          <div key={stage.id} className="relative border-l border-border pl-4">
            <span className="absolute top-1.5 -left-[4px] size-[7px] rounded-full bg-primary" aria-hidden="true" />
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold">{stage.name}</h3>
              <Badge variant={stageContainerStatusBadgeVariant(stage.status)}>{t(`stageStatus.${stage.status}`)}</Badge>
              <ActiveStatusBadge active={stage.active} activeLabel={t("activateButton")} inactiveLabel={t("deactivateButton")} />
            </div>
            {stage.containers.length === 0 ? (
              <p className="mt-1 text-xs text-muted-foreground">{t("noContainers")}</p>
            ) : (
              <div className="mt-2 grid grid-cols-1 gap-2">
                {stage.containers.map((container) => (
                  <div key={container.id} className="flex items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2">
                    <span className="truncate text-sm font-medium">{container.name}</span>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge variant={stageContainerStatusBadgeVariant(container.status)}>{t(`containerStatus.${container.status}`)}</Badge>
                      <span className="text-xs text-muted-foreground">{t("matchCount", { count: container.matchCount })}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </AdminSectionCard>
  );
}
