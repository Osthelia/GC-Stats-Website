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
import { ExternalLinkIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { PageHeader } from "@osthelia/dashboard-ui/components/page-header";
import { AdminBackLink } from "@/components/admin/admin-back-link";
import { getAdminTournament } from "@/lib/admin-tournaments";
import { getTournamentLiquipediaStages, getTournamentLiquipediaPeople, getTournamentLiquipediaBrackets } from "@/lib/admin-liquipedia";
import { requireAdminPermission, hasAccess } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";
import { TournamentLiquipediaSections } from "@/components/admin/tournament-liquipedia-sections";
import { slugify } from "@/lib/entity-id";
import { gameFromParams } from "@/lib/game";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; tournamentId: string; game: string }> }): Promise<Metadata> {
  const game = await gameFromParams(params);
  const { locale, tournamentId } = await params;
  const id = Number(tournamentId);
  const tournament = Number.isInteger(id) ? await getAdminTournament(game, id) : null;
  const t = await getTranslations({ locale, namespace: "admin.tournaments.liquipedia" });
  return { title: tournament ? `${t("title")} · ${tournament.name}` : t("title") };
}

export default async function AdminTournamentLiquipediaPage({ params }: { params: Promise<{ locale: string; tournamentId: string; game: string }> }) {
  const game = await gameFromParams(params);
  const { locale, tournamentId } = await params;
  const id = Number(tournamentId);
  if (!Number.isInteger(id)) notFound();

  const access = await requireAdminPermission(locale as AppLocale, PERMISSIONS.tournamentsView, game);
  const t = await getTranslations({ locale, namespace: "admin.tournaments.liquipedia" });

  const tournament = await getAdminTournament(game, id);
  if (!tournament) notFound();

  const [stages, people, brackets] = await Promise.all([
    getTournamentLiquipediaStages(game, id),
    getTournamentLiquipediaPeople(game, id),
    getTournamentLiquipediaBrackets(game, id),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        variant="plain"
        back={<AdminBackLink href={`/admin/tournaments/${id}`} label={t("backToTournament")} />}
        title={tournament.name}
        subtitle={t("subtitle")}
        actions={
          <Button variant="outline" asChild>
            <Link href={`/tournaments/${id}/${slugify(tournament.name)}/liquipedia`} target="_blank" rel="noopener">
              <ExternalLinkIcon />
              {t("publicWikicodeButton")}
            </Link>
          </Button>
        }
      />

      <TournamentLiquipediaSections
        tournamentId={id}
        stages={stages}
        people={people}
        brackets={brackets}
        canManage={hasAccess(access, PERMISSIONS.tournamentsManage)}
      />
    </div>
  );
}
