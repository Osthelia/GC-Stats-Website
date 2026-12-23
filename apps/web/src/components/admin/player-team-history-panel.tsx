/**
 * GC-Stats - player-team-history-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useMemo, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Segmented } from "@osthelia/dashboard-ui/components/segmented";
import { DataTable, SortHeader, type ColumnDef } from "@osthelia/dashboard-ui/components/data-table";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { CountryFlag } from "@/components/admin/country-flag";
import { PlayerTeamHistoryDialog } from "@/components/admin/player-team-history-dialog";
import { LaneIcons } from "@/components/match/lol-icon";
import { Link } from "@/i18n/navigation";
import { deleteRosterMembership } from "@/actions/admin-teams";
import { ROSTER_ROLES, rosterRoleStyles } from "@/lib/roster-roles";
import { gameHasLanes } from "@gc-stats/db/game";
import { cn } from "@/lib/utils";
import type { AdminPlayerTeamHistoryEntry } from "@/lib/admin-players";
import { formatCalendarDate } from "@/lib/calendar-date";
import { useGame } from "@/lib/use-game";

type StatusFilter = "all" | "current" | "past";

/** Team history of a player: current and past stints in one table, added and edited from a modal. */
export function PlayerTeamHistoryPanel({
  playerId,
  playerHandle,
  entries,
  canEdit,
}: {
  playerId: number;
  playerHandle: string;
  entries: AdminPlayerTeamHistoryEntry[];
  canEdit: boolean;
}) {
  const game = useGame();
  const t = useTranslations("admin.players.edit");
  const locale = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState<AdminPlayerTeamHistoryEntry | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<AdminPlayerTeamHistoryEntry | null>(null);
  const [status, setStatus] = useState<StatusFilter>("all");

  // Calendar dates (no time, no timezone), so no timezone aware <FormattedDate>.
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", year: "numeric" }), [locale]);
  const formatDate = (value: string | null) => formatCalendarDate(dateFormat, value, "-");

  const counts = useMemo(() => ({ current: entries.filter((e) => e.isCurrent).length, past: entries.filter((e) => !e.isCurrent).length }), [entries]);
  const rows = useMemo(() => (status === "all" ? entries : entries.filter((e) => (status === "current") === e.isCurrent)), [entries, status]);

  function handleDelete() {
    if (!deleting) return;
    const target = deleting;
    startTransition(async () => {
      const result = await deleteRosterMembership(game, target.membershipId);
      setDeleting(null);
      if (!result.ok) {
        toast.error(t("historyDeleteError"));
        return;
      }
      router.refresh();
      toast.success(t("historyDeleteSuccess"));
    });
  }

  const columns = useMemo<ColumnDef<AdminPlayerTeamHistoryEntry>[]>(
    () => [
      {
        accessorKey: "teamName",
        header: ({ column }) => <SortHeader column={column}>{t("historyColumnTeam")}</SortHeader>,
        cell: ({ row }) => (
          <Link href={`/admin/teams/${row.original.teamId}`} className="flex w-fit items-center gap-2 font-medium hover:underline">
            <CountryFlag code={row.original.teamCountryCode} secondaryCode={row.original.teamSecondaryCountryCode} className="size-3.5 shrink-0" />
            {row.original.teamName}
          </Link>
        ),
      },
      {
        id: "role",
        accessorFn: (entry) => ROSTER_ROLES.indexOf(entry.role as (typeof ROSTER_ROLES)[number]),
        header: ({ column }) => <SortHeader column={column}>{t("historyAddRole")}</SortHeader>,
        cell: ({ row }) => {
          const styles = rosterRoleStyles(row.original.role, !!row.original.inactiveSince);
          return (
            <Badge variant="outline" className={cn("border-transparent", styles.badgeBg, styles.badgeText)}>
              {t(`role.${row.original.role}` as "role.player")}
            </Badge>
          );
        },
      },
      ...(gameHasLanes(game)
        ? [
            {
              id: "lanes",
              header: t("historyColumnLanes"),
              enableSorting: false,
              cell: ({ row }) => {
                const lanes = row.original.lanes.length > 0 ? row.original.lanes : row.original.gameLanes;
                return lanes.length > 0 ? (
                  <LaneIcons lanes={lanes} size={18} className={row.original.lanes.length === 0 ? "opacity-50" : ""} />
                ) : (
                  <span className="text-muted-foreground">-</span>
                );
              },
            } satisfies ColumnDef<AdminPlayerTeamHistoryEntry>,
          ]
        : []),
      {
        id: "since",
        accessorFn: (entry) => entry.since ?? "",
        header: ({ column }) => <SortHeader column={column}>{t("historyAddFromLabel")}</SortHeader>,
        cell: ({ row }) => <span className="text-muted-foreground">{formatDate(row.original.since)}</span>,
      },
      {
        id: "until",
        accessorFn: (entry) => entry.until ?? "9999-12-31",
        header: ({ column }) => <SortHeader column={column}>{t("historyAddUntilLabel")}</SortHeader>,
        cell: ({ row }) => <span className="text-muted-foreground">{row.original.until ? formatDate(row.original.until) : "-"}</span>,
      },
      {
        id: "status",
        accessorFn: (entry) => (entry.isCurrent ? "0" : "1"),
        header: ({ column }) => <SortHeader column={column}>{t("historyColumnStatus")}</SortHeader>,
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            <Badge variant={row.original.isCurrent ? "success" : "secondary"}>{row.original.isCurrent ? t("historyCurrent") : t("historyPast")}</Badge>
            {row.original.inactiveSince && <Badge variant="warning">{t("historyInactiveSince", { date: formatDate(row.original.inactiveSince) })}</Badge>}
          </div>
        ),
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) =>
          canEdit ? (
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setEditing(row.original)}>
                <PencilIcon />
                {t("historyEdit")}
              </Button>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={t("historyDelete")}
                onClick={() => setDeleting(row.original)}
                className="text-destructive hover:text-destructive"
              >
                <Trash2Icon />
              </Button>
            </div>
          ) : null,
      },
    ],
    // formatDate only changes with the locale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canEdit, game, locale, t],
  );

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{t("sectionHistory")}</h2>
        {canEdit && (
          <Button onClick={() => setCreating(true)}>
            <PlusIcon />
            {t("historyAddTitle")}
          </Button>
        )}
      </div>

      <DataTable
        columns={columns}
        data={rows}
        getRowId={(row) => String(row.membershipId)}
        empty={t("historyEmpty")}
        initialSorting={[
          { id: "status", desc: false },
          { id: "since", desc: true },
        ]}
        toolbar={(table) => (
          <div className="flex flex-wrap items-center gap-3">
            <Input
              value={(table.getState().globalFilter as string) ?? ""}
              onChange={(e) => table.setGlobalFilter(e.target.value)}
              placeholder={t("historySearchPlaceholder")}
              aria-label={t("historySearchPlaceholder")}
              className="max-w-64"
            />
            <Segmented
              label={t("historyFilterLabel")}
              value={status}
              onValueChange={setStatus}
              className="ml-auto"
              options={[
                { value: "all", label: t("historyFilterAll", { count: entries.length }) },
                { value: "current", label: t("historyFilterCurrent", { count: counts.current }) },
                { value: "past", label: t("historyFilterPast", { count: counts.past }) },
              ]}
            />
          </div>
        )}
      />

      <PlayerTeamHistoryDialog
        playerId={playerId}
        playerHandle={playerHandle}
        entry={editing}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      />
      <PlayerTeamHistoryDialog playerId={playerId} playerHandle={playerHandle} entry={null} open={creating} onOpenChange={setCreating} />

      <AdminConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("historyDelete")}
        description={deleting ? t("historyDeleteConfirm", { team: deleting.teamName }) : undefined}
        confirmLabel={t("historyDelete")}
        cancelLabel={t("cancel")}
        onConfirm={handleDelete}
        pending={isPending}
        destructive
      />
    </section>
  );
}
