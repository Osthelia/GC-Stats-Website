/**
 * GC-Stats - tournament-entrants-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PencilIcon, Trash2Icon, UsersIcon } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button, buttonVariants } from "@osthelia/dashboard-ui/components/button";
import { DataTable, SortHeader, type ColumnDef } from "@osthelia/dashboard-ui/components/data-table";
import { AdminColumnFilterBar, type AdminActiveFilter } from "@/components/admin/admin-column-filter-bar";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { EntrantDialog } from "@/components/admin/entrant-dialog";
import { QuickAddEntrant } from "@/components/admin/quick-add-entrant";
import { QualificationSourceLabel } from "@/components/tournament/qualification-source-label";
import { removeEntrant } from "@/actions/admin-tournament-entrants";
import { stripAccents, typoVariants } from "@/lib/search-typo";
import type { AdminEntrantRow } from "@/lib/admin-tournament-detail";
import { useGame } from "@/lib/use-game";

function qualificationSortValue(entrant: AdminEntrantRow): string {
  const source = entrant.qualificationSource;
  return source?.tournamentName ?? source?.pointTypeName ?? source?.type ?? "";
}

/** Entrants of a tournament: quick add, column filter, sortable table, edit and remove. */
export function TournamentEntrantsPanel({
  tournamentId,
  entrants,
  pointTypeOptions,
  canManage,
}: {
  tournamentId: number;
  entrants: AdminEntrantRow[];
  pointTypeOptions: { id: number; name: string }[];
  canManage: boolean;
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.entrants");
  const tSource = useTranslations("qualificationSource");
  const router = useRouter();
  const [editing, setEditing] = useState<AdminEntrantRow | null>(null);
  const [removing, setRemoving] = useState<AdminEntrantRow | null>(null);
  const [isPending, startTransition] = useTransition();
  const [filters, setFilters] = useState<AdminActiveFilter[]>([]);

  function handleRemove() {
    if (!removing) return;
    const entrant = removing;
    startTransition(async () => {
      const result = await removeEntrant(game, entrant.id, tournamentId);
      setRemoving(null);
      if (!result.ok) {
        toast.error(result.error === "inMatches" ? t("error.inMatches", { matches: result.matches }) : t(`error.${result.error}`));
        return;
      }
      router.refresh();
      toast.success(t("removeSuccess"));
    });
  }

  function cellSearchValue(entrant: AdminEntrantRow, field: string): string {
    if (field === "name") return entrant.displayName;
    if (field === "type") return t(entrant.kind === "team" ? "kindTeam" : "kindPlaceholder");
    if (field === "qualification")
      return entrant.qualificationSource
        ? (entrant.qualificationSource.tournamentName ?? entrant.qualificationSource.pointTypeName ?? tSource(entrant.qualificationSource.type))
        : "";
    return "";
  }

  const filterColumns = useMemo(
    () => [
      { value: "name", label: t("columnName") },
      { value: "type", label: t("columnType") },
      { value: "qualification", label: t("columnQualification") },
    ],
    [t],
  );

  const rows = useMemo(
    () =>
      filters.length === 0
        ? entrants
        : entrants.filter((e) =>
            filters.every((f) => {
              const cell = stripAccents(cellSearchValue(e, f.field).toLowerCase());
              return typoVariants(f.value.toLowerCase()).some((variant) => cell.includes(variant));
            }),
          ),
    // cellSearchValue only depends on the translators, stable for a locale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entrants, filters],
  );

  const columns = useMemo<ColumnDef<AdminEntrantRow>[]>(
    () => [
      {
        id: "name",
        accessorFn: (entrant) => entrant.displayName.toLowerCase(),
        header: ({ column }) => <SortHeader column={column}>{t("columnName")}</SortHeader>,
        cell: ({ row }) => (
          <span className="flex flex-wrap items-center gap-1.5 font-medium">
            <span className={row.original.disqualified ? "text-muted-foreground line-through" : undefined}>{row.original.displayName}</span>
            {row.original.disqualified && (
              <Badge variant="destructive" title={t("disqualifiedHint")}>
                {t("disqualifiedBadge")}
              </Badge>
            )}
          </span>
        ),
      },
      {
        id: "type",
        accessorFn: (entrant) => entrant.kind,
        header: ({ column }) => <SortHeader column={column}>{t("columnType")}</SortHeader>,
        cell: ({ row }) => (
          <Badge variant={row.original.kind === "team" ? "info" : "warning"}>{t(row.original.kind === "team" ? "kindTeam" : "kindPlaceholder")}</Badge>
        ),
      },
      {
        id: "qualification",
        accessorFn: (entrant) => qualificationSortValue(entrant).toLowerCase(),
        header: ({ column }) => <SortHeader column={column}>{t("columnQualification")}</SortHeader>,
        cell: ({ row }) => {
          const source = row.original.qualificationSource;
          return source ? (
            <span className="flex max-w-[220px] flex-wrap items-center gap-1.5 text-sm whitespace-normal">
              <QualificationSourceLabel source={source} />
              <Badge variant="outline">{t(source.origin === "auto" ? "originAuto" : "originManual")}</Badge>
            </span>
          ) : (
            <span className="text-muted-foreground">-</span>
          );
        },
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) =>
          canManage ? (
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="icon-sm" aria-label={t("editButton")} title={t("editButton")} onClick={() => setEditing(row.original)}>
                <PencilIcon />
              </Button>
              <Button
                variant="outline"
                size="icon-sm"
                disabled={isPending}
                aria-label={t("removeButton")}
                title={t("removeButton")}
                onClick={() => setRemoving(row.original)}
                className="text-destructive hover:text-destructive"
              >
                <Trash2Icon />
              </Button>
            </div>
          ) : null,
      },
    ],
    [canManage, isPending, t],
  );

  return (
    <AdminSectionCard
      title={t("heading")}
      className="min-w-0"
      actions={
        <div className="flex items-center gap-2">
          {canManage && (
            <Link href={`/admin/tournaments/${tournamentId}/rosters`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              <UsersIcon />
              {t("rostersButton")}
            </Link>
          )}
          <AdminColumnFilterBar columns={filterColumns} activeFilters={filters} onApply={setFilters} />
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {canManage && <QuickAddEntrant tournamentId={tournamentId} />}

        <DataTable columns={columns} data={rows} getRowId={(row) => String(row.id)} empty={t("empty")} initialSorting={[{ id: "name", desc: false }]} />
      </div>

      <EntrantDialog
        tournamentId={tournamentId}
        pointTypeOptions={pointTypeOptions}
        entrant={editing}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      />

      <AdminConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t("removeButton")}
        description={removing ? t("removeConfirm", { name: removing.displayName }) : undefined}
        confirmLabel={t("removeButton")}
        cancelLabel={t("cancel")}
        onConfirm={handleRemove}
        pending={isPending}
        destructive
      />
    </AdminSectionCard>
  );
}
