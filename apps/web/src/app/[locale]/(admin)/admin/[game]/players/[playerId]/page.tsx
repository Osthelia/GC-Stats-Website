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
import { ExternalLinkIcon, GitMergeIcon } from "lucide-react";
import { PERMISSIONS } from "@gc-stats/db";
import type { GameSlug } from "@gc-stats/db/game";
import { Link } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { PageHeader, PageHeaderMeta } from "@osthelia/dashboard-ui/components/page-header";
import { getAdminPlayer, getAdminPlayerTeamHistory } from "@/lib/admin-players";
import { listPersonAccounts } from "@/lib/lol-accounts";
import { getEntityLogos } from "@/lib/admin-logos";
import { parseEntityId, slugify } from "@/lib/entity-id";
import { requireAdminPermission, hasAccess, getGlobalAccess } from "@/lib/rbac";
import { countryNames } from "@/lib/countries";
import { getPersonGames } from "@/lib/person-games-data";
import type { AppLocale } from "@/i18n/routing";
import { AdminBackLink } from "@/components/admin/admin-back-link";
import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { AdminEntityLogo } from "@/components/admin/admin-entity-logo";
import { CountryFlag } from "@/components/admin/country-flag";
import { PlayerEditForm } from "@/components/admin/player-edit-form";
import { PlayerGameSwitcher } from "@/components/admin/player-game-switcher";
import { PlayerTeamHistoryPanel } from "@/components/admin/player-team-history-panel";
import { EntityLogoPanel } from "@/components/admin/entity-logo-panel";
import { PlayerLinkedAccountCard } from "@/components/admin/player-linked-account-card";
import { PlayerDeleteButton } from "@/components/admin/player-delete-button";
import { PlayerRiotAccountsCard } from "@/components/admin/player-riot-accounts-card";
import { GhostBadge } from "@/components/admin/ghost-badge";
import { GhostPromoteButton } from "@/components/admin/ghost-promote-button";
import { gameFromParams } from "@/lib/game";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; playerId: string; game: string }> }): Promise<Metadata> {
  const game = await gameFromParams(params);
  const { locale, playerId } = await params;
  const id = parseEntityId(playerId);
  const player = id === null ? null : await getAdminPlayer(game, id);
  if (player) return { title: player.handle };
  const t = await getTranslations({ locale, namespace: "admin.players" });
  return { title: t("title") };
}

export default async function AdminPlayerPage({ params }: { params: Promise<{ locale: string; playerId: string; game: string }> }) {
  const game = await gameFromParams(params);
  const { locale, playerId } = await params;
  const id = parseEntityId(playerId);
  if (id === null) notFound();

  const access = await requireAdminPermission(locale as AppLocale, PERMISSIONS.playersView, game);
  const t = await getTranslations({ locale, namespace: "admin.players.edit" });
  const [player, history, logos, personGames, riotAccounts] = await Promise.all([
    getAdminPlayer(game, id),
    getAdminPlayerTeamHistory(game, id),
    getEntityLogos("person", id),
    getPersonGames(id),
    game === "lol" ? listPersonAccounts(id) : Promise.resolve([]),
  ]);
  if (!player) notFound();

  const canEdit = hasAccess(access, PERMISSIONS.playersEdit);
  // Profiles the viewer may delete: this game, and the other games of the person where they hold the permission too.
  const personProfileGames = personGames?.games ?? [game];
  const deletableGames: GameSlug[] = [];
  for (const g of personProfileGames) {
    const gameAccess = g === game ? access : await getGlobalAccess(access.userId, g);
    if (hasAccess(gameAccess, PERMISSIONS.playersDelete)) deletableGames.push(g);
  }
  const currentLogo = logos.find((e) => e.isOngoing && e.isVisible && !e.theme) ?? logos.find((e) => e.isOngoing && e.isVisible) ?? null;
  const country = countryNames(player.countryCode, player.secondaryCountryCode, locale as AppLocale);
  const currentTeam = history.find((entry) => entry.isCurrent && entry.role === "player") ?? history.find((entry) => entry.isCurrent) ?? null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        back={<AdminBackLink href="/admin/players" label={t("backToList")} />}
        media={<AdminEntityLogo src={currentLogo?.thumbnailUrl ?? null} alt={player.handle} sizeClassName="size-16 text-2xl" initial={player.handle} />}
        badges={
          <>
            <ActiveStatusBadge active={player.isActive} activeLabel={t("statusActive")} inactiveLabel={t("statusInactive")} />
            {player.isGhost && <GhostBadge />}
          </>
        }
        title={player.handle}
        subtitle={[player.firstName, player.lastName].filter(Boolean).join(" ") || undefined}
        meta={
          <>
            {country && (
              <PageHeaderMeta icon={<CountryFlag code={player.countryCode} secondaryCode={player.secondaryCountryCode} className="size-3.5" />}>
                {country}
              </PageHeaderMeta>
            )}
            {currentTeam && <PageHeaderMeta>{currentTeam.teamName}</PageHeaderMeta>}
          </>
        }
        actions={
          <div className="flex flex-col gap-2 md:items-end">
            <div className="flex gap-2 md:justify-end">
              <Button variant="outline" size="sm" asChild>
                <Link href={`/player/${player.id}/${slugify(player.handle)}`} target="_blank" rel="noopener">
                  <ExternalLinkIcon />
                  {t("viewPublic")}
                </Link>
              </Button>
              {player.isGhost && canEdit && <GhostPromoteButton kind="player" id={player.id} name={player.handle} isGhost />}
              {hasAccess(access, PERMISSIONS.playersMerge) && (
                <Button variant="outline" size="sm" asChild>
                  <Link href={`/admin/players/${player.id}/merge`}>
                    <GitMergeIcon />
                    {t("mergeButton")}
                  </Link>
                </Button>
              )}
              {hasAccess(access, PERMISSIONS.playersDelete) && <PlayerDeleteButton playerId={player.id} playerHandle={player.handle} games={deletableGames} />}
            </div>
            <PlayerGameSwitcher
              playerId={player.id}
              playerHandle={player.handle}
              currentGame={game}
              games={personGames?.games ?? [game]}
              canAdd={hasAccess(access, PERMISSIONS.playersCreate)}
            />
          </div>
        }
      />

      {/* disabled on a fieldset cascades to every input/button/select inside it,
          so a view-only admin (playersView without playersEdit) gets a fully inert
          form instead of a throw on Save. */}
      <fieldset disabled={!canEdit} className="contents">
        <PlayerEditForm
          player={player}
          rightExtra={
            game === "lol" ? <PlayerRiotAccountsCard playerId={player.id} playerHandle={player.handle} accounts={riotAccounts} canEdit={canEdit} /> : undefined
          }
        />
      </fieldset>

      <PlayerTeamHistoryPanel playerId={player.id} playerHandle={player.handle} entries={history} canEdit={canEdit} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2 xl:items-start">
        <EntityLogoPanel
          namespace="admin.players.edit"
          entityType="person"
          entityId={player.id}
          displayName={player.handle}
          entries={logos}
          canEdit={canEdit}
        />
        <PlayerLinkedAccountCard playerId={player.id} linkedUser={player.linkedUser} canEdit={canEdit} />
      </div>
    </div>
  );
}
