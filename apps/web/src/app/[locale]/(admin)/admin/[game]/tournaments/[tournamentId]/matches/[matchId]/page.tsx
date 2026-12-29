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
import { gameHasMaps, gameHasSeriesGames } from "@gc-stats/db/game";
import { CalendarDaysIcon, ExternalLinkIcon, LayersIcon, TagIcon, SwordsIcon, PencilIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { PageHeader, PageHeaderMeta } from "@osthelia/dashboard-ui/components/page-header";
import { getAdminMatch, listLeagueMatchGames, listMatchMaps } from "@/lib/admin-matches";
import { listTournamentEntrants } from "@/lib/admin-tournament-detail";
import { requireAdminPermission, hasAccess } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";
import { AdminBackLink } from "@/components/admin/admin-back-link";
import { MatchScoreTile } from "@/components/admin/match-score-tile";
import { MatchDeleteButton } from "@/components/admin/match-delete-button";
import { MatchMapsPanel } from "@/components/admin/match-maps-panel";
import { MatchGamesPanel, type MatchGameView } from "@/components/admin/match-games-panel";
import { getLeaguepediaLinkStatus, listLeaguepediaGameOptions } from "@/lib/admin-leaguepedia";
import { findMatchEntrants } from "@/lib/lol-import/fetch-league-game";
import { rankLeaguepediaGames } from "@/lib/lol-import/series-entrants";
import { isLolRelayAvailable } from "@/lib/lol-relay-client";
import type { LeagueGameEntrant } from "@/components/admin/league-game-dialog";
import { matchStatusBadgeVariant } from "@/lib/status-colors";
import { FormattedDate } from "@/components/formatted-date";
import { gameFromParams } from "@/lib/game";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; matchId: string; game: string }> }): Promise<Metadata> {
  const game = await gameFromParams(params);
  const { locale, matchId } = await params;
  const id = Number(matchId);
  const match = Number.isInteger(id) ? await getAdminMatch(game, id) : null;
  const t = await getTranslations({ locale, namespace: "admin.tournaments.matches" });
  return { title: match ? match.containerName : t("editTitle") };
}

// Read-only overview (score, header info, maps preview) that links out to
// the dedicated edit/veto/maps pages, rather than being the edit form itself.
export default async function AdminMatchShowPage({ params }: { params: Promise<{ locale: string; tournamentId: string; matchId: string; game: string }> }) {
  const game = await gameFromParams(params);
  const { locale, tournamentId, matchId } = await params;
  const tournId = Number(tournamentId);
  const id = Number(matchId);
  if (!Number.isInteger(tournId) || !Number.isInteger(id)) notFound();

  // Maps are Valorant rows and LoL games are lol_games rows: each query only runs for the game that has it.
  const [access, t, match, entrants, mapRows, gameRows, tournamentLeaguepediaGames, leaguepediaStatus, relayAvailable, seriesEntrants] = await Promise.all([
    requireAdminPermission(locale as AppLocale, PERMISSIONS.tournamentsView, game),
    getTranslations("admin.tournaments.matches"),
    getAdminMatch(game, id),
    listTournamentEntrants(game, tournId),
    gameHasMaps(game) ? listMatchMaps(id) : Promise.resolve([]),
    gameHasSeriesGames(game) ? listLeagueMatchGames(id) : Promise.resolve([]),
    gameHasSeriesGames(game) ? listLeaguepediaGameOptions(tournId) : Promise.resolve([]),
    gameHasSeriesGames(game) ? getLeaguepediaLinkStatus(tournId) : Promise.resolve(null),
    gameHasSeriesGames(game) ? isLolRelayAvailable() : Promise.resolve(false),
    gameHasSeriesGames(game) ? findMatchEntrants(id) : Promise.resolve(null),
  ]);
  if (!match || match.tournamentId !== tournId) notFound();
  const canManage = hasAccess(access, PERMISSIONS.tournamentsManage);
  // The series' own games first (its two teams, played closest to its scheduled time), so the add game dialog opens on them.
  const leaguepediaGames = rankLeaguepediaGames(
    tournamentLeaguepediaGames,
    seriesEntrants?.entrants ?? [],
    match.scheduledAt ? new Date(match.scheduledAt).toISOString() : null,
  );
  const leaguepediaLink = leaguepediaStatus && {
    linked: leaguepediaStatus.overviewPage !== null,
    fetchedAt: leaguepediaStatus.gamesFetchedAt?.toISOString() ?? null,
  };

  const entrantAName = entrants.find((e) => e.id === match.entrantAId)?.displayName ?? t("entrantNone");
  const entrantBName = entrants.find((e) => e.id === match.entrantBId)?.displayName ?? t("entrantNone");
  const games: MatchGameView[] = gameRows.map((g) => ({ ...g, winnerName: entrants.find((e) => e.id === g.winnerEntrantId)?.displayName ?? null }));
  const matchEntrants: LeagueGameEntrant[] = [match.entrantAId, match.entrantBId]
    .filter((entrantId): entrantId is number => entrantId !== null)
    .map((entrantId) => ({ id: entrantId, name: entrants.find((e) => e.id === entrantId)?.displayName ?? t("entrantNone") }));

  const base = `/admin/tournaments/${tournId}/matches/${id}`;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        back={<AdminBackLink href={`/admin/tournaments/${tournId}/bracket${match.stageId ? `?stage=${match.stageId}` : ""}`} label={t("backToBracket")} />}
        media={
          <MatchScoreTile
            a={match.scoreA ?? 0}
            b={match.scoreB ?? 0}
            entrantAId={match.entrantAId}
            entrantBId={match.entrantBId}
            forfeitWinnerId={match.forfeitWinnerId}
          />
        }
        badges={
          <>
            <Badge variant={matchStatusBadgeVariant(match.status)}>{t(`status.${match.status}`)}</Badge>
            <Badge variant="outline">BO{match.bestOf}</Badge>
          </>
        }
        title={`${entrantAName} ${t("vsLabel")} ${entrantBName}`}
        meta={
          <>
            <PageHeaderMeta icon={<LayersIcon aria-hidden="true" />}>
              {match.stageName} · {match.containerName}
            </PageHeaderMeta>
            {match.scheduledAt && (
              <PageHeaderMeta icon={<CalendarDaysIcon aria-hidden="true" />}>
                <FormattedDate date={match.scheduledAt} mode="datetime" />
              </PageHeaderMeta>
            )}
            {match.patch && <PageHeaderMeta icon={<TagIcon aria-hidden="true" />}>{`${t("fieldPatch")} ${match.patch}`}</PageHeaderMeta>}
            {match.label && <PageHeaderMeta>{match.label}</PageHeaderMeta>}
          </>
        }
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href={`/match/${id}`} target="_blank" rel="noopener">
                <ExternalLinkIcon />
                {t("publicPageButton")}
              </Link>
            </Button>
            {!gameHasSeriesGames(game) && (
              <Button variant="outline" asChild>
                <Link href={`${base}/veto`}>
                  <SwordsIcon />
                  {t("vetoNavButton")}
                </Link>
              </Button>
            )}
            <Button variant="outline" asChild>
              <Link href={`${base}/edit`}>
                <PencilIcon />
                {t("editButton")}
              </Link>
            </Button>
            {canManage && <MatchDeleteButton matchId={id} tournamentId={tournId} />}
          </>
        }
      />

      {/* Preview cards only, linking to the dedicated .../maps/{mapId} page for full editing/Fetch/Renew/Merge. */}
      {gameHasMaps(game) && <MatchMapsPanel tournamentId={tournId} matchId={id} maps={mapRows} canManage={canManage} />}
      {gameHasSeriesGames(game) && leaguepediaLink && (
        <MatchGamesPanel
          tournamentId={tournId}
          matchId={id}
          games={games}
          entrants={matchEntrants}
          leaguepediaGames={leaguepediaGames}
          leaguepediaLink={leaguepediaLink}
          relayAvailable={relayAvailable}
          canManage={canManage}
        />
      )}
    </div>
  );
}
