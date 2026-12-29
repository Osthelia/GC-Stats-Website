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
import { ExternalLinkIcon, GitMergeIcon, UsersIcon } from "lucide-react";
import { PERMISSIONS } from "@gc-stats/db";
import { Link } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { PageHeader, PageHeaderLogo, PageHeaderMeta } from "@osthelia/dashboard-ui/components/page-header";
import { getAdminTeam, getAdminTeamRoster, getAdminTeamNameHistory } from "@/lib/admin-teams";
import { getEntityLogos } from "@/lib/admin-logos";
import { DEFAULT_LOL_TEAM_LOGO_DARK, DEFAULT_TEAM_LOGO_DARK } from "@/lib/default-logos";
import { parseEntityId, slugify } from "@/lib/entity-id";
import { requireAdminPermission, hasAccess } from "@/lib/rbac";
import { countryNames } from "@/lib/countries";
import type { AppLocale } from "@/i18n/routing";
import { AdminBackLink } from "@/components/admin/admin-back-link";
import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { CountryFlag } from "@/components/admin/country-flag";
import { TeamEditForm } from "@/components/admin/team-edit-form";
import { TeamRosterPanel } from "@/components/admin/team-roster-panel";
import { TeamNameHistoryPanel } from "@/components/admin/team-name-history-panel";
import { EntityLogoPanel } from "@/components/admin/entity-logo-panel";
import { TeamDeleteButton } from "@/components/admin/team-delete-button";
import { GhostBadge } from "@/components/admin/ghost-badge";
import { GhostPromoteButton } from "@/components/admin/ghost-promote-button";
import { gameFromParams } from "@/lib/game";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; teamId: string; game: string }> }): Promise<Metadata> {
  const game = await gameFromParams(params);
  const { locale, teamId } = await params;
  const id = parseEntityId(teamId);
  const team = id === null ? null : await getAdminTeam(game, id);
  if (team) return { title: team.name };
  const t = await getTranslations({ locale, namespace: "admin.teams" });
  return { title: t("title") };
}

export default async function AdminTeamPage({ params }: { params: Promise<{ locale: string; teamId: string; game: string }> }) {
  const game = await gameFromParams(params);
  const { locale, teamId } = await params;
  const id = parseEntityId(teamId);
  if (id === null) notFound();

  const access = await requireAdminPermission(locale as AppLocale, PERMISSIONS.teamsView, game);
  const t = await getTranslations({ locale, namespace: "admin.teams.edit" });
  const [team, roster, nameHistory, logos] = await Promise.all([
    getAdminTeam(game, id),
    getAdminTeamRoster(game, id),
    getAdminTeamNameHistory(game, id),
    getEntityLogos("team", id, game),
  ]);
  if (!team) notFound();

  const canEdit = hasAccess(access, PERMISSIONS.teamsEdit);
  const currentLogo = logos.find((e) => e.isOngoing && e.isVisible && !e.theme) ?? logos.find((e) => e.isOngoing && e.isVisible) ?? null;
  const country = countryNames(team.countryCode, team.secondaryCountryCode, locale as AppLocale);
  const currentMembers = roster.filter((member) => member.isCurrent).length;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        back={<AdminBackLink href="/admin/teams" label={t("backToList")} />}
        media={
          <PageHeaderLogo src={currentLogo?.thumbnailUrl} fallback={game === "lol" ? DEFAULT_LOL_TEAM_LOGO_DARK : DEFAULT_TEAM_LOGO_DARK} alt={team.name} />
        }
        badges={
          <>
            <ActiveStatusBadge active={team.isActive} activeLabel={t("statusActive")} inactiveLabel={t("statusInactive")} />
            {team.isGhost && <GhostBadge />}
            {team.tags.map((tag) => (
              <Badge key={tag} variant="secondary">
                {tag}
              </Badge>
            ))}
          </>
        }
        title={team.name}
        subtitle={team.shortName ?? undefined}
        meta={
          <>
            {country && (
              <PageHeaderMeta icon={<CountryFlag code={team.countryCode} secondaryCode={team.secondaryCountryCode} className="size-3.5" />}>
                {country}
              </PageHeaderMeta>
            )}
            <PageHeaderMeta icon={<UsersIcon aria-hidden="true" />}>{t("currentMembers", { count: currentMembers })}</PageHeaderMeta>
            {team.organizationName && <PageHeaderMeta>{team.organizationName}</PageHeaderMeta>}
          </>
        }
        description={team.bio ?? undefined}
        actions={
          <>
            {/* A ghost team has no public page. */}
            {!team.isGhost && (
              <Button variant="outline" asChild>
                <Link href={`/team/${team.id}/${slugify(team.name)}`} target="_blank" rel="noopener">
                  <ExternalLinkIcon />
                  {t("viewPublic")}
                </Link>
              </Button>
            )}
            {canEdit && <GhostPromoteButton kind="team" id={team.id} name={team.name} isGhost={team.isGhost} />}
            {hasAccess(access, PERMISSIONS.teamsMerge) && (
              <Button variant="outline" asChild>
                <Link href={`/admin/teams/${team.id}/merge`}>
                  <GitMergeIcon />
                  {t("mergeButton")}
                </Link>
              </Button>
            )}
            {hasAccess(access, PERMISSIONS.teamsDelete) && <TeamDeleteButton teamId={team.id} teamName={team.name} />}
          </>
        }
      />

      {/* disabled on a fieldset cascades to every input/button/select inside it,
          so a view-only admin (teamsView without teamsEdit) gets a fully inert
          form instead of a throw on Save. */}
      <fieldset disabled={!canEdit} className="contents">
        <TeamEditForm team={team} />
      </fieldset>

      <TeamRosterPanel teamId={team.id} members={roster} canEdit={canEdit} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2 xl:items-start">
        <EntityLogoPanel namespace="admin.teams.edit" entityType="team" entityId={team.id} displayName={team.name} entries={logos} canEdit={canEdit} />
        <TeamNameHistoryPanel teamId={team.id} entries={nameHistory} canEdit={canEdit} />
      </div>
    </div>
  );
}
