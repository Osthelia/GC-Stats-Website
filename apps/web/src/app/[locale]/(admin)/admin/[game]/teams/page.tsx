/**
 * GC-Stats — page
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PERMISSIONS } from "@gc-stats/db";
import { listAdminTeams, TEAMS_PAGE_SIZE, type TeamSort, type ActiveWithin, type StatusFilter } from "@/lib/admin-teams";
import { getEntityLogosBatch } from "@/lib/admin-logos";
import { requireAdminPermission, hasAccess } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";
import { CreateTeamDialog } from "@/components/admin/create-team-dialog";
import { TeamsTable } from "@/components/admin/teams-table";
import { gameFromParams } from "@/lib/game";

const SORT_VALUES: TeamSort[] = ["name", "country", "lastActivity"];
const ACTIVE_WITHIN_VALUES: ActiveWithin[] = ["60d", "120d"];
const STATUS_VALUES: StatusFilter[] = ["active", "inactive"];

type SearchParams = { q?: string; sort?: string; direction?: string; activeWithin?: string; status?: string; page?: string };

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.teams" });
  return { title: t("title") };
}

export default async function AdminTeamsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; game: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const game = await gameFromParams(params);
  const { locale } = await params;
  const sp = await searchParams;
  const access = await requireAdminPermission(locale as AppLocale, PERMISSIONS.teamsView, game);
  const t = await getTranslations({ locale, namespace: "admin.teams" });

  const q = (sp.q ?? "").trim();
  const sort = (SORT_VALUES as string[]).includes(sp.sort ?? "") ? (sp.sort as TeamSort) : "name";
  const direction = sp.direction === "desc" ? "desc" : "asc";
  const activeWithin = (ACTIVE_WITHIN_VALUES as string[]).includes(sp.activeWithin ?? "") ? (sp.activeWithin as ActiveWithin) : "";
  const status = (STATUS_VALUES as string[]).includes(sp.status ?? "") ? (sp.status as StatusFilter) : "";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  const { rows, total } = await listAdminTeams(game, { q, sort, direction, activeWithin, status, page });
  const totalPages = Math.max(1, Math.ceil(total / TEAMS_PAGE_SIZE));

  // Current logo of each listed team: the ongoing visible one, theme agnostic first.
  const logos = await getEntityLogosBatch(
    "team",
    rows.map((team) => team.id),
    game,
  );
  const teams = rows.map((team) => {
    const entries = logos.get(team.id) ?? [];
    const current = entries.find((e) => e.isOngoing && e.isVisible && !e.theme) ?? entries.find((e) => e.isOngoing && e.isVisible) ?? null;
    return { ...team, logoUrl: current?.thumbnailUrl ?? null };
  });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>

      <TeamsTable
        teams={teams}
        sortable={{ pathname: "/admin/teams", sort, direction, query: { q, activeWithin, status } }}
        pagination={{ page, totalPages, total }}
        actions={hasAccess(access, PERMISSIONS.teamsCreate) ? <CreateTeamDialog /> : undefined}
        search={{
          placeholder: t(game === "lol" ? "searchPlaceholderLol" : "searchPlaceholder"),
          value: q,
          filters: [
            {
              key: "activeWithin",
              value: activeWithin,
              label: t("activeWithinLabel"),
              options: [
                { value: "", label: t("activeWithinAny") },
                { value: "60d", label: t("activeWithin60") },
                { value: "120d", label: t("activeWithin120") },
              ],
            },
            {
              key: "status",
              value: status,
              label: t("statusLabel"),
              options: [
                { value: "", label: t("statusAny") },
                { value: "active", label: t("statusActive") },
                { value: "inactive", label: t("statusInactive") },
              ],
            },
          ],
        }}
      />
    </div>
  );
}
