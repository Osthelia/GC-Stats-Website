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
import { PageHeader } from "@osthelia/dashboard-ui/components/page-header";
import { getAdminMatch, listMatchVetos } from "@/lib/admin-matches";
import { listTournamentEntrants } from "@/lib/admin-tournament-detail";
import { requireAdminPermission, hasAccess } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";
import { AdminBackLink } from "@/components/admin/admin-back-link";
import { MatchVetoPanel } from "@/components/admin/match-veto-panel";
import { gameFromParams } from "@/lib/game";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; matchId: string; game: string }> }): Promise<Metadata> {
  const game = await gameFromParams(params);
  const { locale, matchId } = await params;
  const id = Number(matchId);
  const match = Number.isInteger(id) ? await getAdminMatch(game, id) : null;
  const t = await getTranslations({ locale, namespace: "admin.tournaments.matches.veto" });
  return { title: match ? `${t("heading")} · ${match.containerName}` : t("heading") };
}

export default async function AdminMatchVetoPage({ params }: { params: Promise<{ locale: string; tournamentId: string; matchId: string; game: string }> }) {
  const game = await gameFromParams(params);
  if (!gameHasMaps(game)) notFound();
  const { locale, tournamentId, matchId } = await params;
  const tournId = Number(tournamentId);
  const id = Number(matchId);
  if (!Number.isInteger(tournId) || !Number.isInteger(id)) notFound();

  const [access, t, match, entrants, vetos] = await Promise.all([
    requireAdminPermission(locale as AppLocale, PERMISSIONS.tournamentsView, game),
    getTranslations("admin.tournaments.matches"),
    getAdminMatch(game, id),
    listTournamentEntrants(game, tournId),
    listMatchVetos(id),
  ]);
  if (!match || match.tournamentId !== tournId) notFound();
  const canManage = hasAccess(access, PERMISSIONS.tournamentsManage);

  const entrantAName = entrants.find((e) => e.id === match.entrantAId)?.displayName ?? t("entrantNone");
  const entrantBName = entrants.find((e) => e.id === match.entrantBId)?.displayName ?? t("entrantNone");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        variant="plain"
        back={
          <AdminBackLink href={`/admin/tournaments/${tournId}/matches/${id}`} label={t("backToMatch", { entrantA: entrantAName, entrantB: entrantBName })} />
        }
        title={t("veto.heading")}
        subtitle={`${entrantAName} ${t("vsLabel")} ${entrantBName}`}
      />

      <MatchVetoPanel match={match} entrants={entrants} initialVetos={vetos} canManage={canManage} />
    </div>
  );
}
