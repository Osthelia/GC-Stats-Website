/**
 * GC-Stats - tournament-matches-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useGame } from "@/lib/use-game";
import { gameHasLiquipediaMatches } from "@gc-stats/db/game";
import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { EyeIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AdminColumnFilterBar, type AdminActiveFilter } from "@/components/admin/admin-column-filter-bar";
import { AdminSortHead } from "@/components/admin/admin-sort-head";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import { matchStatusBadgeVariant } from "@/lib/status-colors";
import { formatSideScore } from "@/lib/match-score-format";
import { MATCH_LIST_FILTER_FIELDS, MATCH_LIST_STATUSES } from "@/lib/admin-match-list-view";
import type { AdminMatchListRow } from "@/lib/admin-matches";
import { useDisplayTimezone } from "@/lib/site-settings";

/** Matches of a tournament: search, status and column filters, sortable columns and pager, all kept in the URL. */
export function TournamentMatchesPanel({
  tournamentId,
  matches,
  canManage,
  pathname,
  sort,
  direction,
  query,
  pagination,
  search,
  activeFilters,
}: {
  tournamentId: number;
  /** The matches of the current page. */
  matches: AdminMatchListRow[];
  canManage: boolean;
  pathname: string;
  sort: string;
  direction: "asc" | "desc";
  /** Search, status and column filters, kept when sorting or changing page. */
  query: Record<string, string>;
  pagination: { page: number; totalPages: number; total: number };
  search: { value: string; status: string };
  activeFilters: AdminActiveFilter[];
}) {
  const t = useTranslations("admin.tournaments.matches");
  const game = useGame();
  const locale = useLocale();
  const timeZone = useDisplayTimezone();
  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone }),
    [locale, timeZone],
  );

  const filterColumns = MATCH_LIST_FILTER_FIELDS.map((field) => ({
    value: field,
    label: t(field === "container" ? "columnContainer" : field === "entrantA" ? "columnEntrantA" : "columnEntrantB"),
  }));
  const listQuery = { ...query, sort, direction };
  const head = (col: string, label: string) => (
    <AdminSortHead pathname={pathname} col={col} label={label} currentSort={sort} currentDirection={direction} query={query} />
  );

  return (
    <AdminTableCard
      id="matches"
      search={{
        searchPlaceholder: t("searchPlaceholder"),
        searchValue: search.value,
        query: { ...listQuery, q: search.value },
        filters: [
          {
            key: "status",
            value: search.status,
            label: t("columnStatus"),
            options: [{ value: "", label: t("statusFilterAny") }, ...MATCH_LIST_STATUSES.map((status) => ({ value: status, label: t(`status.${status}`) }))],
          },
        ],
      }}
      actions={
        <AdminColumnFilterBar
          columns={filterColumns}
          activeFilters={activeFilters}
          pathname={pathname}
          baseQuery={{ q: search.value, status: search.status, sort, direction }}
        />
      }
      pager={{ pathname, ...pagination, query: listQuery }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <h2 className="text-base font-semibold">{t("listHeading")}</h2>
        {canManage && gameHasLiquipediaMatches(game) && (
          <Button variant="outline" asChild>
            <Link href={`/admin/tournaments/${tournamentId}/liquipedia-import`}>{t("liquipediaImportButton")}</Link>
          </Button>
        )}
      </div>
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/40 hover:bg-muted/40">
            {head("container", t("columnContainer"))}
            {head("round", t("columnRound"))}
            {head("entrantA", t("columnEntrantA"))}
            {head("entrantB", t("columnEntrantB"))}
            <TableHead>{t("columnScore")}</TableHead>
            {head("status", t("columnStatus"))}
            {head("scheduledAt", t("columnScheduledAt"))}
            <TableHead className="text-right" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {matches.length === 0 && (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={8} className="h-24 text-center text-muted-foreground">
                {t("listEmpty")}
              </TableCell>
            </TableRow>
          )}
          {matches.map((match) => (
            <TableRow key={match.id}>
              <TableCell className="text-sm text-muted-foreground">
                {match.stageName} · {match.containerName}
              </TableCell>
              <TableCell className="text-sm text-muted-foreground">{match.round}</TableCell>
              <TableCell className="font-medium">{match.entrantAName ?? t("tbdLabel")}</TableCell>
              <TableCell className="font-medium">{match.entrantBName ?? t("tbdLabel")}</TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {match.scoreA !== null && match.scoreB !== null
                  ? `${formatSideScore(match.scoreA, match.entrantAId, match.forfeitWinnerId)} - ${formatSideScore(match.scoreB, match.entrantBId, match.forfeitWinnerId)}`
                  : "-"}
              </TableCell>
              <TableCell>
                <Badge variant={matchStatusBadgeVariant(match.status)}>{t(`status.${match.status}`)}</Badge>
              </TableCell>
              <TableCell className="text-sm text-muted-foreground">{match.scheduledAt ? dateFormat.format(new Date(match.scheduledAt)) : "-"}</TableCell>
              <TableCell className="text-right">
                <Button variant="outline" size="icon-sm" asChild>
                  <Link href={`/admin/tournaments/${tournamentId}/matches/${match.id}`} aria-label={t("viewButton")} title={t("viewButton")}>
                    <EyeIcon />
                  </Link>
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </AdminTableCard>
  );
}
