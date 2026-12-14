/**
 * GC-Stats - page
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PERMISSIONS } from "@gc-stats/db";
import { PageHeader } from "@osthelia/dashboard-ui/components/page-header";
import { AdminBackLink } from "@/components/admin/admin-back-link";
import { requireAdminPermission, hasAccess } from "@/lib/rbac";
import { getAdminTournament } from "@/lib/admin-tournaments";
import { listEntrantRosters } from "@/lib/tournament-roster/admin-data";
import type { AppLocale } from "@/i18n/routing";
import { TournamentRostersPanel } from "@/components/admin/tournament-rosters-panel";
import { gameFromParams } from "@/lib/game";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.tournaments.rosters" });
  return { title: t("title") };
}

export default async function AdminTournamentRostersPage({ params }: { params: Promise<{ locale: string; tournamentId: string; game: string }> }) {
  const game = await gameFromParams(params);
  const { locale, tournamentId } = await params;
  const id = Number(tournamentId);
  if (!Number.isInteger(id)) notFound();

  // Both actions of the page write, so viewing it takes the same permission.
  const access = await requireAdminPermission(locale as AppLocale, PERMISSIONS.tournamentsManage, game);
  const [t, tournament, entrants] = await Promise.all([
    getTranslations({ locale, namespace: "admin.tournaments.rosters" }),
    getAdminTournament(game, id),
    listEntrantRosters(game, id),
  ]);
  if (!tournament) notFound();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader variant="plain" back={<AdminBackLink href={`/admin/tournaments/${id}`} label={t("back", { name: tournament.name })} />} title={t("title")} />
      <TournamentRostersPanel tournamentId={id} entrants={entrants} canCreatePeople={hasAccess(access, PERMISSIONS.playersCreate)} />
    </div>
  );
}
