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
import { getAdminTeam, getAdminTeamRoster } from "@/lib/admin-teams";
import { getMergeableTeamTournaments, getMergeableTeamNews } from "@/lib/admin-team-merge";
import { getEntityLogos } from "@/lib/admin-logos";
import { parseEntityId } from "@/lib/entity-id";
import { requireAdminPermission } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";
import { AdminBackLink } from "@/components/admin/admin-back-link";
import { TeamMergeForm } from "@/components/admin/team-merge-form";
import { gameFromParams } from "@/lib/game";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; teamId: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.teams.merge" });
  return { title: t("title") };
}

export default async function AdminTeamMergePage({ params }: { params: Promise<{ locale: string; teamId: string; game: string }> }) {
  const game = await gameFromParams(params);
  const { locale, teamId } = await params;
  const id = parseEntityId(teamId);
  if (id === null) notFound();

  await requireAdminPermission(locale as AppLocale, PERMISSIONS.teamsMerge, game);
  const t = await getTranslations({ locale, namespace: "admin.teams.merge" });

  const [team, roster, tournamentItems, newsItems, logoItems] = await Promise.all([
    getAdminTeam(game, id),
    getAdminTeamRoster(game, id),
    getMergeableTeamTournaments(game, id),
    getMergeableTeamNews(game, id),
    getEntityLogos("team", id, game),
  ]);
  if (!team) notFound();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader variant="plain" back={<AdminBackLink href={`/admin/teams/${team.id}`} label={t("backToTeam")} />} title={t("title")} subtitle={team.name} />

      <TeamMergeForm teamId={team.id} teamName={team.name} rosterItems={roster} tournamentItems={tournamentItems} newsItems={newsItems} logoItems={logoItems} />
    </div>
  );
}
