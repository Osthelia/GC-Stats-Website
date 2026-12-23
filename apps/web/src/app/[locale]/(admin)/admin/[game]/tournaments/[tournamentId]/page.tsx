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
import { CalendarDaysIcon, CoinsIcon, ExternalLinkIcon, MapPinIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { PageHeader, PageHeaderLogo, PageHeaderMeta } from "@osthelia/dashboard-ui/components/page-header";
import { PERMISSIONS } from "@gc-stats/db";
import { getAdminTournament, listPointTypeOptions } from "@/lib/admin-tournaments";
import { listTournamentEntrants, listTournamentStages } from "@/lib/admin-tournament-detail";
import { getEntityLogos } from "@/lib/admin-logos";
import { defaultTournamentLogo } from "@/lib/default-logos";
import { formatTournamentDates } from "@/lib/tournament-dates";
import { slugify } from "@/lib/entity-id";
import { tournamentStatusBadgeVariant } from "@/lib/status-colors";
import { requireAdminPermission, hasAccess } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";
import { AdminBackLink } from "@/components/admin/admin-back-link";
import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { GhostBadge } from "@/components/admin/ghost-badge";
import { TournamentHeaderActions } from "@/components/admin/tournament-header-actions";
import { TournamentEntrantsPanel } from "@/components/admin/tournament-entrants-panel";
import { TournamentStagesOverview } from "@/components/admin/tournament-stages-overview";
import { EntityLogoPanel } from "@/components/admin/entity-logo-panel";
import { gameFromParams } from "@/lib/game";
import { TournamentGridCard } from "@/components/admin/tournament-grid-card";
import { getTournamentGridId, listTournamentGridMatches } from "@/lib/grid/auto-link";
import { isGridConfigured } from "@/lib/grid/client";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; tournamentId: string; game: string }> }): Promise<Metadata> {
  const game = await gameFromParams(params);
  const { tournamentId } = await params;
  const id = Number(tournamentId);
  const tournament = Number.isInteger(id) ? await getAdminTournament(game, id) : null;
  return { title: tournament?.name ?? "Tournament" };
}

export default async function AdminTournamentDetailPage({ params }: { params: Promise<{ locale: string; tournamentId: string; game: string }> }) {
  const game = await gameFromParams(params);
  const { locale, tournamentId } = await params;
  const id = Number(tournamentId);
  if (!Number.isInteger(id)) notFound();

  const [access, tournament, entrants, stages, pointTypeOptions, logos, gridId, gridMatches] = await Promise.all([
    requireAdminPermission(locale as AppLocale, PERMISSIONS.tournamentsView, game),
    getAdminTournament(game, id),
    listTournamentEntrants(game, id),
    listTournamentStages(game, id),
    listPointTypeOptions(game),
    getEntityLogos("tournament", id, game),
    getTournamentGridId(game, id),
    listTournamentGridMatches(game, id),
  ]);
  if (!tournament) notFound();
  const canManage = hasAccess(access, PERMISSIONS.tournamentsManage);
  const t = await getTranslations({ locale, namespace: "admin.tournaments" });

  const tDates = await getTranslations({ locale, namespace: "tournamentDates" });
  const dates = formatTournamentDates(locale, tournament.startDate, tournament.endDate, {
    unknownLabel: tDates("unknown"),
    dayFormat: { day: "2-digit", month: "short", year: "numeric" },
  });
  const base = `/admin/tournaments/${id}`;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        back={<AdminBackLink href="/admin/tournaments" label={t("backToList")} />}
        media={<PageHeaderLogo src={tournament.logoUrl} fallback={defaultTournamentLogo(game)} alt={tournament.name} />}
        badges={
          <>
            {tournament.category && <Badge variant="secondary">{tournament.category}</Badge>}
            {tournament.region && <Badge variant="outline">{tournament.region}</Badge>}
            <Badge variant={tournamentStatusBadgeVariant(tournament.status)}>{t(`status.${tournament.status}`)}</Badge>
            <ActiveStatusBadge active={tournament.active} activeLabel={t("activateButton")} inactiveLabel={t("deactivateButton")} />
            {tournament.isGhost && <GhostBadge />}
          </>
        }
        title={tournament.name}
        meta={
          <>
            <PageHeaderMeta icon={<CalendarDaysIcon aria-hidden="true" />}>{dates}</PageHeaderMeta>
            {tournament.location && <PageHeaderMeta icon={<MapPinIcon aria-hidden="true" />}>{tournament.location}</PageHeaderMeta>}
            {tournament.prizePool && (
              <PageHeaderMeta icon={<CoinsIcon aria-hidden="true" />} className="text-warning">
                {tournament.prizePool}
              </PageHeaderMeta>
            )}
          </>
        }
        description={tournament.description ?? undefined}
        footer={
          <div className="flex flex-wrap items-center gap-2">
            <TournamentHeaderActions tournament={tournament} pointTypeOptions={pointTypeOptions} canManage={canManage}>
              {!tournament.isGhost && (
                <Button variant="outline" asChild>
                  <Link href={`/tournaments/${tournament.id}/${slugify(tournament.name)}`} target="_blank" rel="noopener">
                    <ExternalLinkIcon />
                    {t("publicPageButton")}
                  </Link>
                </Button>
              )}
              <Button variant="outline" asChild>
                <Link href={`${base}/bracket`}>{t("bracketViewButton")}</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href={`${base}/bracket-editor`}>{t("bracketManagementButton")}</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href={`${base}/operations`}>{t("operationsButton")}</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href={`${base}/liquipedia`}>{t("liquipediaButton")}</Link>
              </Button>
              {game === "lol" && (
                <Button variant="outline" asChild>
                  <Link href={`${base}/leaguepedia`}>{t("leaguepediaButton")}</Link>
                </Button>
              )}
            </TournamentHeaderActions>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-5">
          <TournamentStagesOverview tournamentId={id} stages={stages} />
          <EntityLogoPanel
            namespace="admin.tournaments.logo"
            entityType="tournament"
            entityId={id}
            displayName={tournament.name}
            entries={logos}
            canEdit={canManage}
          />
          <TournamentGridCard
            key={gridId}
            tournamentId={id}
            gridId={gridId}
            matches={gridMatches.map((m) => ({ id: m.id, teamA: m.teamA[0] ?? null, teamB: m.teamB[0] ?? null, seriesId: m.seriesId }))}
            configured={isGridConfigured()}
            canManage={canManage}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-7">
          <TournamentEntrantsPanel tournamentId={id} entrants={entrants} pointTypeOptions={pointTypeOptions} canManage={canManage} />
        </div>
      </div>
    </div>
  );
}
