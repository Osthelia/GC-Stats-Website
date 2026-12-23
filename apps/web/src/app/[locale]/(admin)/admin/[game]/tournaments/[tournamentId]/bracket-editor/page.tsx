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
import { AdminBackLink } from "@/components/admin/admin-back-link";
import { getAdminTournament } from "@/lib/admin-tournaments";
import { listTournamentEntrants, listTournamentStages, listTournamentContainerOptions } from "@/lib/admin-tournament-detail";
import { listTournamentMatches } from "@/lib/admin-matches";
import { getAdminQualificationRules } from "@/lib/admin-bracket-qualifications";
import { requireAdminPermission, hasAccess } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";
import { TournamentStagesPanel } from "@/components/admin/tournament-stages-panel";
import { TournamentMatchesPanel } from "@/components/admin/tournament-matches-panel";
import { QualificationRulesPanel } from "@/components/admin/qualification-rules-panel";
import { viewMatchList, MATCH_LIST_FILTER_FIELDS, MATCH_LIST_SORTS, MATCH_LIST_STATUSES, type MatchListSort } from "@/lib/admin-match-list-view";
import { gameFromParams } from "@/lib/game";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; tournamentId: string; game: string }> }): Promise<Metadata> {
  const game = await gameFromParams(params);
  const { locale, tournamentId } = await params;
  const id = Number(tournamentId);
  const tournament = Number.isInteger(id) ? await getAdminTournament(game, id) : null;
  const t = await getTranslations({ locale, namespace: "admin.tournaments.bracketPage" });
  return { title: tournament ? `${t("title")} · ${tournament.name}` : t("title") };
}

export default async function AdminTournamentBracketPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; tournamentId: string; game: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const game = await gameFromParams(params);
  const { locale, tournamentId } = await params;
  const sp = await searchParams;
  const id = Number(tournamentId);
  if (!Number.isInteger(id)) notFound();

  const [access, t, tournament, entrants, stages, matches, containerOptions, qualificationRules] = await Promise.all([
    requireAdminPermission(locale as AppLocale, PERMISSIONS.tournamentsView, game),
    getTranslations({ locale, namespace: "admin.tournaments.bracketPage" }),
    getAdminTournament(game, id),
    listTournamentEntrants(game, id),
    listTournamentStages(game, id),
    listTournamentMatches(game, id),
    listTournamentContainerOptions(game, id),
    getAdminQualificationRules(game, id),
  ]);
  if (!tournament) notFound();
  const canManage = hasAccess(access, PERMISSIONS.tournamentsManage);

  const q = (sp.q ?? "").trim();
  const status = (MATCH_LIST_STATUSES as readonly string[]).includes(sp.status ?? "") ? (sp.status as string) : "";
  const sort = (MATCH_LIST_SORTS as readonly string[]).includes(sp.sort ?? "") ? (sp.sort as MatchListSort) : "container";
  const direction = sp.direction === "desc" ? "desc" : "asc";
  const filters = MATCH_LIST_FILTER_FIELDS.map((field) => ({ field: field as string, value: (sp[`f_${field}`] ?? "").trim() })).filter((f) => f.value !== "");
  const filterQuery = Object.fromEntries(filters.map((f) => [`f_${f.field}`, f.value]));
  const view = viewMatchList(matches, { q, status, filters, sort, direction, page: Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1) });
  const groupContainers = containerOptions.filter((c) => c.containerType === "group");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        variant="plain"
        back={<AdminBackLink href={`/admin/tournaments/${id}`} label={t("backToTournament")} />}
        title={tournament.name}
        subtitle={t("subtitle")}
      />

      <TournamentStagesPanel tournamentId={id} stages={stages} entrants={entrants} canManage={canManage} />
      <TournamentMatchesPanel
        tournamentId={id}
        matches={view.rows}
        canManage={canManage}
        pathname={`/admin/tournaments/${id}/bracket-editor`}
        sort={sort}
        direction={direction}
        query={{ q, status, ...filterQuery }}
        pagination={{ page: view.page, totalPages: view.totalPages, total: view.total }}
        search={{ value: q, status }}
        activeFilters={filters}
      />
      <QualificationRulesPanel
        tournament={{ id, name: tournament.name }}
        rules={qualificationRules}
        groupContainers={groupContainers}
        matches={matches}
        canManage={canManage}
      />
    </div>
  );
}
