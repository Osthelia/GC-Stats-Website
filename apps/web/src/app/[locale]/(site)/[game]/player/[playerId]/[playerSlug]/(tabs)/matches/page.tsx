/**
 * GC-Stats — page
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { notFound } from "next/navigation";
import { playerNotInGame } from "@/lib/person-games-data";
import { getTranslations } from "next-intl/server";
import { parseEntityId, slugify } from "@/lib/entity-id";
import { getPlayerPageInfo } from "@/lib/player-page-data";
import {
  getEntityMatchesPage,
  getEntityMatchesFilterOptions,
  parseEntityMatchesFilters,
  entityMatchesHref,
  entityMatchesStatusHrefs,
  ENTITY_MATCHES_PAGE_SIZE,
} from "@/lib/entity-matches";
import { MatchesList } from "@/components/matches/matches-list";
import { MatchFiltersBar } from "@/components/matches/match-filters-bar";
import { ListPagination } from "@/components/filters/list-pagination";
import type { Metadata } from "next";
import { playerPageMetadata } from "@/lib/page-metadata";
import { gameFromParams } from "@/lib/game";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; playerId: string; game: string }> }): Promise<Metadata> {
  const game = await gameFromParams(params);
  const { locale, playerId } = await params;
  return playerPageMetadata(game, locale, playerId, "tabMatches");
}

export default async function PlayerMatchesPage({
  params,
  searchParams,
}: {
  params: Promise<{ playerId: string; playerSlug: string; game: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const game = await gameFromParams(params);
  const { playerId } = await params;
  const id = parseEntityId(playerId);
  if (id === null) notFound();

  const sp = await searchParams;
  const filters = parseEntityMatchesFilters(sp);
  const pageParam = Array.isArray(sp.page) ? sp.page[0] : sp.page;
  const page = Math.max(1, Number(pageParam) || 1);

  const [player, { items: matches, counts, total }, filterOptions, t] = await Promise.all([
    getPlayerPageInfo(game, id),
    getEntityMatchesPage(game, { kind: "player", id }, { filters, page }),
    getEntityMatchesFilterOptions(game, { kind: "player", id }),
    getTranslations("playerPage"),
  ]);
  if (!player) return playerNotInGame(game, id);
  const basePath = `${player.id}/${slugify(player.handle)}`;

  const totalPages = Math.max(1, Math.ceil(total / ENTITY_MATCHES_PAGE_SIZE));

  const matchesPath = `/player/${basePath}/matches`;

  return (
    <div>
      <div className="mx-auto max-w-[clamp(1500px,88vw,2400px)] px-6 py-7 pb-[70px]">
        <MatchFiltersBar
          basePath={matchesPath}
          filters={filters}
          options={filterOptions}
          labels={{
            tournamentLabel: t("matchesFilterTournamentLabel"),
            tournamentDefault: t("matchesFilterTournamentDefault"),
            opponentLabel: t("matchesFilterOpponentLabel"),
            opponentDefault: t("matchesFilterOpponentDefault"),
            opponentSearch: t("matchesFilterOpponentSearch"),
            opponentNoResult: t("matchesFilterOpponentNoResult"),
            resultLabel: t("matchesFilterResultLabel"),
            resultDefault: t("matchesFilterResultDefault"),
            resultWin: t("matchesFilterResultWin"),
            resultLoss: t("matchesFilterResultLoss"),
            resultDraw: t("matchesFilterResultDraw"),
          }}
        />

        <MatchesList
          matches={matches}
          emptyLabel={t("noMatches")}
          activeStatus={filters.status ?? "all"}
          statusCounts={counts}
          statusHrefs={entityMatchesStatusHrefs(matchesPath, filters)}
        />

        <ListPagination
          page={page}
          totalPages={totalPages}
          prevHref={entityMatchesHref(matchesPath, filters, page - 1)}
          nextHref={entityMatchesHref(matchesPath, filters, page + 1)}
          previousLabel={t("previous")}
          nextLabel={t("next")}
          pageOfLabel={t("pageOf", { page, total: totalPages })}
        />
      </div>
    </div>
  );
}
