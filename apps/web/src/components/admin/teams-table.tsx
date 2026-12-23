/**
 * GC-Stats - teams-table
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { AdminEntityLogo } from "@/components/admin/admin-entity-logo";
import { AdminSortHead } from "@/components/admin/admin-sort-head";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import type { AdminListFilterDef } from "@/components/admin/admin-list-toolbar";
import { CountryFlag } from "@/components/admin/country-flag";
import { GhostBadge } from "@/components/admin/ghost-badge";
import { FormattedDate } from "@/components/formatted-date";
import { countryNames } from "@/lib/countries";
import type { AdminTeamRow } from "@/lib/admin-teams";
import type { SortDirection } from "@/lib/admin-users";
import type { AppLocale } from "@/i18n/routing";

export type TeamsTableRow = AdminTeamRow & { logoUrl: string | null };

/** Table of the teams list: search and filters in the card header, sortable columns, pager in the footer. */
export function TeamsTable({
  teams,
  sortable,
  pagination,
  search,
  actions,
}: {
  teams: TeamsTableRow[];
  sortable: { pathname: string; sort: string; direction: SortDirection; query: Record<string, string> };
  pagination: { page: number; totalPages: number; total: number };
  search: { placeholder: string; value: string; filters?: AdminListFilterDef[] };
  /** Buttons on the right of the card header (create...). */
  actions?: React.ReactNode;
}) {
  const t = useTranslations("admin.teams");
  const locale = useLocale() as AppLocale;

  const head = (col: string, label: string) => (
    <AdminSortHead
      pathname={sortable.pathname}
      col={col}
      label={label}
      currentSort={sortable.sort}
      currentDirection={sortable.direction}
      query={sortable.query}
    />
  );

  return (
    <AdminTableCard
      search={{
        searchPlaceholder: search.placeholder,
        searchValue: search.value,
        filters: search.filters,
        query: { sort: sortable.sort, direction: sortable.direction },
      }}
      actions={actions}
      pager={{ pathname: sortable.pathname, ...pagination, query: sortable.query }}
    >
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/40 hover:bg-muted/40">
            {head("name", t("columnName"))}
            {head("country", t("columnCountry"))}
            <TableHead>{t("columnRoster")}</TableHead>
            {head("lastActivity", t("columnLastActivity"))}
            <TableHead>{t("columnStatus")}</TableHead>
            <TableHead className="text-right" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {teams.length === 0 && (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                {t("noResults")}
              </TableCell>
            </TableRow>
          )}
          {teams.map((team) => (
            <TableRow key={team.id}>
              <TableCell>
                <Link href={`/admin/teams/${team.id}`} className="flex w-fit items-center gap-2.5 hover:underline">
                  <AdminEntityLogo src={team.logoUrl} alt="" sizeClassName="size-8" />
                  <span className="font-medium">{team.name}</span>
                  {team.shortName && <span className="text-xs text-muted-foreground">{team.shortName}</span>}
                  {team.isGhost && <GhostBadge />}
                </Link>
              </TableCell>
              <TableCell className="text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <CountryFlag code={team.countryCode} secondaryCode={team.secondaryCountryCode} className="size-3.5 shrink-0" />
                  {countryNames(team.countryCode, team.secondaryCountryCode, locale) ?? "-"}
                </span>
              </TableCell>
              <TableCell className="text-sm text-muted-foreground">{t("membersCount", { count: team.rosterCount })}</TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {team.lastActivityAt ? <FormattedDate date={team.lastActivityAt} dateOptions={{ dateStyle: "medium" }} /> : t("never")}
              </TableCell>
              <TableCell>
                <ActiveStatusBadge active={team.isActive} activeLabel={t("statusActive")} inactiveLabel={t("statusInactive")} />
              </TableCell>
              <TableCell className="text-right">
                <Button variant="outline" size="sm" asChild>
                  <Link href={`/admin/teams/${team.id}`}>{t("manage")}</Link>
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </AdminTableCard>
  );
}
