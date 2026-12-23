/**
 * GC-Stats - page
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia License v1.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { gameHasSeriesGames } from "@gc-stats/db/game";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PERMISSIONS } from "@gc-stats/db";
import { PageHeader } from "@osthelia/dashboard-ui/components/page-header";
import { getAdminMatch, getLeagueGameLineup } from "@/lib/admin-matches";
import { fetchChampionNamesForPatch, getBuildOptions } from "@/lib/data-dragon-client";
import { listTournamentEntrants } from "@/lib/admin-tournament-detail";
import { requireAdminPermission, hasAccess } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";
import { AdminBackLink } from "@/components/admin/admin-back-link";
import { LeagueGameLineupEditor } from "@/components/admin/league-game-lineup-editor";
import { gameFromParams } from "@/lib/game";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; matchId: string; game: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.tournaments.matches.lineup" });
  return { title: t("metaTitle") };
}

/** The lineup of one LoL game entered by hand (who played, lanes, champions, optional build and scoreboard). Viewing needs tournamentsView, saving needs tournamentsManage. */
export default async function AdminLeagueGameLineupPage({
  params,
}: {
  params: Promise<{ locale: string; tournamentId: string; matchId: string; gameId: string; game: string }>;
}) {
  const game = await gameFromParams(params);
  if (!gameHasSeriesGames(game)) notFound();
  const { locale, tournamentId, matchId, gameId } = await params;
  const tournId = Number(tournamentId);
  const id = Number(matchId);
  const gameNumber = Number(gameId);
  if (!Number.isInteger(tournId) || !Number.isInteger(id) || !Number.isInteger(gameNumber)) notFound();

  const [access, t, match, entrants] = await Promise.all([
    requireAdminPermission(locale as AppLocale, PERMISSIONS.tournamentsView, game),
    getTranslations("admin.tournaments.matches"),
    getAdminMatch(game, id),
    listTournamentEntrants(game, tournId),
  ]);
  if (!match || match.tournamentId !== tournId) notFound();
  const lineup = await getLeagueGameLineup(id, gameNumber, match);
  if (!lineup) notFound();
  const canManage = hasAccess(access, PERMISSIONS.tournamentsManage);
  // Only an editor of a game entered by hand needs the pickers' options: asking Data Dragon (and storing a catalog) is not for a read-only view.
  const [champions, buildOptions] =
    canManage && !lineup.imported ? await Promise.all([fetchChampionNamesForPatch(match.patch), getBuildOptions(match.patch)]) : [[], null];
  const lineupT = await getTranslations("admin.tournaments.matches.lineup");

  const entrantName = (entrantId: number | null) =>
    entrantId === null ? t("entrantNone") : (entrants.find((e) => e.id === entrantId)?.displayName ?? t("entrantNone"));
  const seriesEntrants = [match.entrantAId, match.entrantBId].flatMap((entrantId) =>
    entrantId === null ? [] : [{ id: entrantId, name: entrantName(entrantId) }],
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        variant="plain"
        back={<AdminBackLink href={`/admin/tournaments/${tournId}/matches/${id}`} label={lineupT("backToMatch")} />}
        title={lineupT("title", { order: lineup.order })}
        subtitle={`${entrantName(match.entrantAId)} ${t("vsLabel")} ${entrantName(match.entrantBId)}`}
        description={lineupT("description")}
      />

      {seriesEntrants.length < 2 ? (
        <p className="text-sm text-muted-foreground">{lineupT("error.entrantsUnset")}</p>
      ) : (
        <LeagueGameLineupEditor
          tournamentId={tournId}
          matchId={id}
          entrants={seriesEntrants}
          lineup={lineup}
          champions={champions}
          buildOptions={buildOptions}
          canManage={canManage}
        />
      )}
    </div>
  );
}
