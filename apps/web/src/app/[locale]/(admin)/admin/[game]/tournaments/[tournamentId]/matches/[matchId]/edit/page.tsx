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
import { PERMISSIONS } from "@gc-stats/db";
import { PageHeader } from "@osthelia/dashboard-ui/components/page-header";
import { getAdminMatch } from "@/lib/admin-matches";
import { listTournamentEntrants } from "@/lib/admin-tournament-detail";
import { requireAdminPermission, hasAccess } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";
import { AdminBackLink } from "@/components/admin/admin-back-link";
import { MatchForm } from "@/components/admin/match-details-panel";
import { MatchWikicodeImport } from "@/components/admin/match-wikicode-import";
import { gameFromParams } from "@/lib/game";
import { MatchLiveDataCard } from "@/components/admin/match-live-data-card";
import { isGridConfigured } from "@/lib/grid/client";
import { getMatchGridSeriesId } from "@/lib/grid/live-data";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; matchId: string; game: string }> }): Promise<Metadata> {
  const game = await gameFromParams(params);
  const { locale, matchId } = await params;
  const id = Number(matchId);
  const match = Number.isInteger(id) ? await getAdminMatch(game, id) : null;
  const t = await getTranslations({ locale, namespace: "admin.tournaments.matches" });
  return { title: match ? `${t("editTitle")} · ${match.containerName}` : t("editTitle") };
}

// The fields form + wikicode import, as its own route separate from the
// read-only overview (show) page.
export default async function AdminMatchEditPage({ params }: { params: Promise<{ locale: string; tournamentId: string; matchId: string; game: string }> }) {
  const game = await gameFromParams(params);
  const { locale, tournamentId, matchId } = await params;
  const tournId = Number(tournamentId);
  const id = Number(matchId);
  if (!Number.isInteger(tournId) || !Number.isInteger(id)) notFound();

  const [access, t, match, entrants] = await Promise.all([
    requireAdminPermission(locale as AppLocale, PERMISSIONS.tournamentsView, game),
    getTranslations("admin.tournaments.matches"),
    getAdminMatch(game, id),
    listTournamentEntrants(game, tournId),
  ]);
  if (!match || match.tournamentId !== tournId) notFound();
  const canManage = hasAccess(access, PERMISSIONS.tournamentsManage);
  const gridSeriesId = await getMatchGridSeriesId(game, id);

  const entrantAName = entrants.find((e) => e.id === match.entrantAId)?.displayName ?? t("entrantNone");
  const entrantBName = entrants.find((e) => e.id === match.entrantBId)?.displayName ?? t("entrantNone");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        variant="plain"
        back={
          <AdminBackLink href={`/admin/tournaments/${tournId}/matches/${id}`} label={t("backToMatch", { entrantA: entrantAName, entrantB: entrantBName })} />
        }
        title={t("editTitle")}
        subtitle={`${entrantAName} ${t("vsLabel")} ${entrantBName}`}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:items-start">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <MatchForm key={`${match.status}:${match.scoreA}:${match.scoreB}`} match={match} entrants={entrants} canManage={canManage} />
          <MatchLiveDataCard key={gridSeriesId} matchId={id} seriesId={gridSeriesId} configured={isGridConfigured()} canManage={canManage} />
        </div>
        <MatchWikicodeImport tournamentId={tournId} matchId={id} canManage={canManage} />
      </div>
    </div>
  );
}
