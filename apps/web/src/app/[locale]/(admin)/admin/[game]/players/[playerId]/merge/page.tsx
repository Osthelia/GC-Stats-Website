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
import { getAdminPlayer, getAdminPlayerTeamHistory } from "@/lib/admin-players";
import { countPersonAccounts } from "@/lib/lol-accounts";
import { countEsportsAccounts } from "@/lib/val-esports-accounts";
import { getMergeablePlayerGameStats, getMergeablePlayerMapStats, getMergeablePlayerNews } from "@/lib/admin-player-merge";
import { getPersonOrganizations } from "@/lib/person-organizations-data";
import { getPersonProductionsPage } from "@/lib/production-credits-data";
import { getEntityLogos } from "@/lib/admin-logos";
import { parseEntityId } from "@/lib/entity-id";
import { requireAdminPermission } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";
import { AdminBackLink } from "@/components/admin/admin-back-link";
import { PlayerMergeForm } from "@/components/admin/player-merge-form";
import { getPersonSummary } from "@/lib/admin-player-duplicates";
import { gameFromParams } from "@/lib/game";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; playerId: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.players.merge" });
  return { title: t("title") };
}

export default async function AdminPlayerMergePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; playerId: string; game: string }>;
  searchParams: Promise<{ target?: string }>;
}) {
  const game = await gameFromParams(params);
  const { locale, playerId } = await params;
  const targetId = parseEntityId((await searchParams).target ?? "");
  const id = parseEntityId(playerId);
  if (id === null) notFound();

  await requireAdminPermission(locale as AppLocale, PERMISSIONS.playersMerge, game);
  const t = await getTranslations({ locale, namespace: "admin.players.merge" });

  const [player, teamHistory, organizations, production, newsItems, logoItems, matchStatItems, gameStatItems, initialTarget, riotAccountCount] =
    await Promise.all([
      getAdminPlayer(game, id),
      getAdminPlayerTeamHistory(game, id),
      getPersonOrganizations(game, id),
      getPersonProductionsPage(game, id, { page: 1, sort: "date", direction: "desc", pageSize: 1000 }),
      getMergeablePlayerNews(game, id),
      getEntityLogos("person", id),
      getMergeablePlayerMapStats(game, id),
      getMergeablePlayerGameStats(game, id),
      targetId !== null && targetId !== id ? getPersonSummary(targetId) : Promise.resolve(null),
      game === "lol" ? countPersonAccounts(id) : game === "valorant" ? countEsportsAccounts(id) : Promise.resolve(0),
    ]);
  if (!player) notFound();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        variant="plain"
        back={<AdminBackLink href={`/admin/players/${player.id}`} label={t("backToPlayer")} />}
        title={t("title")}
        subtitle={player.handle}
      />

      <PlayerMergeForm
        playerId={player.id}
        playerHandle={player.handle}
        playerPronouns={player.pronouns}
        hasLinkedAccount={player.linkedUser !== null}
        teamHistoryItems={teamHistory}
        organizationItems={[...organizations.current, ...organizations.formers]}
        productionItems={production.items}
        newsItems={newsItems}
        logoItems={logoItems}
        matchStatItems={matchStatItems}
        gameStatItems={gameStatItems}
        riotAccountCount={riotAccountCount}
        initialTarget={initialTarget}
      />
    </div>
  );
}
