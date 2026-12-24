/**
 * GC-Stats — page
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { gameHasMaps } from "@gc-stats/db/game";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PERMISSIONS } from "@gc-stats/db";
import { AdminBackLink } from "@/components/admin/admin-back-link";
import { getAdminMatch, getAdminMap, getEntrantRoster, getAdminMapPlayerStats, getTeamPreviousLineup } from "@/lib/admin-matches";
import { listTournamentEntrants } from "@/lib/admin-tournament-detail";
import { requireAdminPermission, hasAccess } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";
import { MapArtBanner } from "@/components/admin/map-art-banner";
import { MapDetailForm } from "@/components/admin/map-detail-form";
import { listFetchCandidates } from "@/lib/auto-fetch/candidates";
import { MapPlayersPanel } from "@/components/admin/map-players-panel";
import { MapScoreboardForm } from "@/components/admin/map-scoreboard-form";
import { MapDangerZone } from "@/components/admin/map-danger-zone";
import { gameFromParams } from "@/lib/game";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; matchId: string; mapId: string; game: string }> }): Promise<Metadata> {
  const game = await gameFromParams(params);
  const { locale, matchId, mapId } = await params;
  const id = Number(matchId);
  const map = Number.isInteger(Number(mapId)) ? await getAdminMap(Number(mapId)) : null;
  const match = Number.isInteger(id) ? await getAdminMatch(game, id) : null;
  const t = await getTranslations({ locale, namespace: "admin.tournaments.matches.maps" });
  return { title: match && map ? `${map.mapName ?? t("mapUnknown")} · ${match.containerName}` : t("heading") };
}

// Dedicated single-map admin page. The match overview only shows lightweight
// map preview cards linking here for full editing/Fetch/Renew/Merge.
export default async function AdminMapDetailPage({
  params,
}: {
  params: Promise<{ locale: string; tournamentId: string; matchId: string; mapId: string; game: string }>;
}) {
  const game = await gameFromParams(params);
  if (!gameHasMaps(game)) notFound();
  const { locale, tournamentId, matchId, mapId } = await params;
  const tournId = Number(tournamentId);
  const id = Number(matchId);
  const mId = Number(mapId);
  if (!Number.isInteger(tournId) || !Number.isInteger(id) || !Number.isInteger(mId)) notFound();

  const [access, t, match, map, entrants] = await Promise.all([
    requireAdminPermission(locale as AppLocale, PERMISSIONS.tournamentsView, game),
    getTranslations("admin.tournaments.matches"),
    getAdminMatch(game, id),
    getAdminMap(mId),
    listTournamentEntrants(game, tournId),
  ]);
  if (!match || match.tournamentId !== tournId) notFound();
  if (!map || map.matchId !== id) notFound();
  const canManage = hasAccess(access, PERMISSIONS.tournamentsManage);
  const suggestions = game === "valorant" && !map.apiMatchId ? await listFetchCandidates(map.id) : [];

  const entrantAName = entrants.find((e) => e.id === match.entrantAId)?.displayName ?? t("entrantNone");
  const entrantBName = entrants.find((e) => e.id === match.entrantBId)?.displayName ?? t("entrantNone");

  const bothEntrantsSet = match.entrantAId !== null && match.entrantBId !== null;
  const [rosterA, rosterB, playerStats] = bothEntrantsSet
    ? await Promise.all([
        getEntrantRoster(game, match.entrantAId!, match.scheduledAt),
        getEntrantRoster(game, match.entrantBId!, match.scheduledAt),
        getAdminMapPlayerStats(game, map.id),
      ])
    : [[], [], []];

  // A map with no stats yet starts from the lineup each team last played
  const previousLineupFor = (entrantId: number | null) => {
    const teamId = entrants.find((e) => e.id === entrantId)?.teamId;
    return teamId == null || playerStats.length > 0
      ? []
      : getTeamPreviousLineup(game, teamId, id, map.order, match.scheduledAt ? new Date(match.scheduledAt) : new Date());
  };
  const [previousLineupA, previousLineupB] = await Promise.all([previousLineupFor(match.entrantAId), previousLineupFor(match.entrantBId)]);

  return (
    <div className="flex flex-col gap-6">
      <div className="text-sm">
        <AdminBackLink href={`/admin/tournaments/${tournId}/matches/${id}`} label={t("backToMatch", { entrantA: entrantAName, entrantB: entrantBName })} />
      </div>

      <MapArtBanner
        entrantAName={entrantAName}
        entrantBName={entrantBName}
        mapName={map.mapName}
        score={{ a: map.teamAScore ?? 0, b: map.teamBScore ?? 0, entrantAId: match.entrantAId, entrantBId: match.entrantBId }}
      />

      <MapDetailForm
        map={map}
        canManage={canManage}
        suggestions={suggestions}
        riotPlayers={
          bothEntrantsSet && (
            <MapPlayersPanel
              entrantAId={match.entrantAId!}
              entrantBId={match.entrantBId!}
              entrantAName={entrantAName}
              entrantBName={entrantBName}
              stats={playerStats}
              previousLineupA={previousLineupA}
              previousLineupB={previousLineupB}
            />
          )
        }
      />

      {bothEntrantsSet && (
        <MapScoreboardForm
          mapId={map.id}
          entrantAId={match.entrantAId!}
          entrantBId={match.entrantBId!}
          entrantAName={entrantAName}
          entrantBName={entrantBName}
          rosterA={rosterA}
          rosterB={rosterB}
          initialStats={playerStats}
          previousLineupA={previousLineupA}
          previousLineupB={previousLineupB}
          canManage={canManage}
        />
      )}

      {canManage && <MapDangerZone mapId={map.id} tournamentId={tournId} matchId={id} />}
    </div>
  );
}
