/**
 * GC-Stats - tournaments-table
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { PlusIcon } from "lucide-react";
import { useRouter, Link } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { AdminColumnFilterBar, type AdminActiveFilter, type AdminFilterColumn } from "@/components/admin/admin-column-filter-bar";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminSortHead } from "@/components/admin/admin-sort-head";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import type { AdminListFilterDef } from "@/components/admin/admin-list-toolbar";
import { TournamentDialog } from "@/components/admin/tournament-dialog";
import { GhostMatchDialog } from "@/components/admin/ghost-match-dialog";
import { GhostBadge } from "@/components/admin/ghost-badge";
import { deleteTournament } from "@/actions/admin-tournaments";
import { tournamentStatusBadgeVariant } from "@/lib/status-colors";
import { defaultTournamentLogo } from "@/lib/default-logos";
import { formatTournamentDates } from "@/lib/tournament-dates";
import type { AdminTournamentRow, SortDirection } from "@/lib/admin-tournaments";
import { useGame } from "@/lib/use-game";

/** Every logo needs a fallback (CLAUDE.md): the default tournament icon of the game, never a broken image. */
function TournamentLogo({ src, name }: { src: string | null; name: string }) {
  const game = useGame();
  const [failed, setFailed] = useState(false);
  return (
    <img
      src={src && !failed ? src : defaultTournamentLogo(game)}
      alt={name}
      className="size-8 shrink-0 rounded-md border object-contain"
      onError={() => setFailed(true)}
    />
  );
}

/** Table of the tournaments: search and filters in the card header, create buttons on the right, sortable columns, pager in the footer. */
export function TournamentsTable({
  tournaments,
  canManage,
  pointTypeOptions,
  sortable,
  pagination,
  search,
  columnFilters,
}: {
  tournaments: AdminTournamentRow[];
  canManage: boolean;
  pointTypeOptions: { id: number; name: string }[];
  sortable: { pathname: string; sort: string; direction: SortDirection; query: Record<string, string> };
  pagination: { page: number; totalPages: number; total: number };
  search: { placeholder: string; value: string; filters?: AdminListFilterDef[] };
  /** Free text filters on columns, kept in the URL as `f_<field>`. */
  columnFilters: { columns: AdminFilterColumn[]; active: AdminActiveFilter[]; baseQuery: Record<string, string> };
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments");
  const locale = useLocale();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<AdminTournamentRow | null>(null);
  const [isPending, startTransition] = useTransition();

  const tDates = useTranslations("tournamentDates");
  const formatDates = (start: string | null, end: string | null) =>
    formatTournamentDates(locale, start, end, { unknownLabel: tDates("unknown"), dayFormat: { day: "2-digit", month: "short", year: "numeric" } });

  function handleDelete() {
    if (!deleting) return;
    const tournament = deleting;
    startTransition(async () => {
      const result = await deleteTournament(game, tournament.id);
      setDeleting(null);
      if (!result.ok) {
        toast.error(t(`error.${result.error}`));
        return;
      }
      router.refresh();
      toast.success(t("deleteSuccess"));
    });
  }

  // Kept when searching, filtering or changing page.
  const listQuery = { ...sortable.query, sort: sortable.sort, direction: sortable.direction };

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
    <>
      <AdminTableCard
        search={{
          searchPlaceholder: search.placeholder,
          searchValue: search.value,
          filters: search.filters,
          query: listQuery,
        }}
        actions={
          <>
            <AdminColumnFilterBar
              columns={columnFilters.columns}
              activeFilters={columnFilters.active}
              pathname={sortable.pathname}
              baseQuery={{ ...columnFilters.baseQuery, sort: sortable.sort, direction: sortable.direction }}
            />
            {canManage && (
              <>
                <GhostMatchDialog />
                <Button onClick={() => setCreating(true)}>
                  <PlusIcon />
                  {t("createButton")}
                </Button>
              </>
            )}
          </>
        }
        pager={{ pathname: sortable.pathname, ...pagination, query: listQuery }}
      >
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              {head("name", t("columnName"))}
              <TableHead>{t("columnRegion")}</TableHead>
              {head("startDate", t("columnDates"))}
              {head("status", t("columnStatus"))}
              <TableHead className="text-right" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {tournaments.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  {t("empty")}
                </TableCell>
              </TableRow>
            )}
            {tournaments.map((tournament) => (
              <TableRow key={tournament.id}>
                <TableCell>
                  <Link href={`/admin/tournaments/${tournament.id}`} className="flex w-fit items-center gap-2.5 hover:underline">
                    <TournamentLogo src={tournament.logoUrl} name="" />
                    <span className="font-medium">{tournament.name}</span>
                    {tournament.isGhost && <GhostBadge />}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">{tournament.region ?? "-"}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{formatDates(tournament.startDate, tournament.endDate)}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={tournamentStatusBadgeVariant(tournament.status)}>{t(`status.${tournament.status}`)}</Badge>
                    <ActiveStatusBadge active={tournament.active} activeLabel={t("activateButton")} inactiveLabel={t("deactivateButton")} />
                  </div>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2">
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/admin/tournaments/${tournament.id}`}>{t("viewButton")}</Link>
                    </Button>
                    {canManage && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isPending}
                        onClick={() => setDeleting(tournament)}
                        className="text-destructive hover:text-destructive"
                      >
                        {t("deleteButton")}
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminTableCard>

      <TournamentDialog tournament={null} pointTypeOptions={pointTypeOptions} open={creating} onOpenChange={setCreating} />

      <AdminConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("deleteTitle")}
        description={deleting ? t("deleteConfirm", { name: deleting.name }) : undefined}
        confirmLabel={t("deleteButton")}
        cancelLabel={t("cancel")}
        onConfirm={handleDelete}
        pending={isPending}
        destructive
      />
    </>
  );
}
