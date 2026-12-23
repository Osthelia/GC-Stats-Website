/**
 * GC-Stats - team-roster-panel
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
import { TeamRosterMemberDialog } from "@/components/admin/team-roster-member-dialog";
import { LaneIcons } from "@/components/match/lol-icon";
import { deleteRosterMembership } from "@/actions/admin-teams";
import { ROSTER_ROLES, rosterRoleStyles } from "@/lib/roster-roles";
import { gameHasLanes } from "@gc-stats/db/game";
import { cn } from "@/lib/utils";
import type { AdminTeamRosterMember } from "@/lib/admin-teams";
import { formatCalendarDate } from "@/lib/calendar-date";
import { useGame } from "@/lib/use-game";

type StatusFilter = "all" | "current" | "past";

/** Roster of a team: current members and history in one table, added and edited from a modal. */
export function TeamRosterPanel({ teamId, members, canEdit }: { teamId: number; members: AdminTeamRosterMember[]; canEdit: boolean }) {
  const game = useGame();
  const t = useTranslations("admin.teams.edit");
  const locale = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState<AdminTeamRosterMember | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<AdminTeamRosterMember | null>(null);
  const [status, setStatus] = useState<StatusFilter>("all");

  // Calendar dates (no time, no timezone), so no timezone aware <FormattedDate>.
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", year: "numeric" }), [locale]);
  const formatDate = (value: string | null) => formatCalendarDate(dateFormat, value, "-");

  const counts = useMemo(() => ({ current: members.filter((m) => m.isCurrent).length, past: members.filter((m) => !m.isCurrent).length }), [members]);
  const rows = useMemo(() => (status === "all" ? members : members.filter((m) => (status === "current") === m.isCurrent)), [members, status]);

  function handleDelete() {
    if (!deleting) return;
    const target = deleting;
    startTransition(async () => {
      const result = await deleteRosterMembership(game, target.membershipId);
      setDeleting(null);
      if (!result.ok) {
        toast.error(t(`rosterDeleteError.${result.error}` as "rosterDeleteError.notFound"));
        return;
      }
      router.refresh();
      toast.success(t("rosterDeleteSuccess"));
    });
  }

  const columns = useMemo<ColumnDef<AdminTeamRosterMember>[]>(
    () => [
      {
        accessorKey: "handle",
        header: ({ column }) => <SortHeader column={column}>{t("rosterColumnMember")}</SortHeader>,
        cell: ({ row }) => (
          <span className="flex items-center gap-2 font-medium">
            <CountryFlag code={row.original.countryCode} secondaryCode={row.original.secondaryCountryCode} className="size-3.5 shrink-0" />
            {row.original.handle}
          </span>
        ),
      },
      {
        id: "role",
        accessorFn: (member) => ROSTER_ROLES.indexOf(member.role as (typeof ROSTER_ROLES)[number]),
        header: ({ column }) => <SortHeader column={column}>{t("rosterAddRole")}</SortHeader>,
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
              header: t("rosterColumnLanes"),
              enableSorting: false,
              cell: ({ row }) => {
                const lanes = row.original.lanes.length > 0 ? row.original.lanes : row.original.gameLanes;
                return lanes.length > 0 ? (
                  <LaneIcons lanes={lanes} size={18} className={row.original.lanes.length === 0 ? "opacity-50" : ""} />
                ) : (
                  <span className="text-muted-foreground">-</span>
                );
              },
            } satisfies ColumnDef<AdminTeamRosterMember>,
          ]
        : []),
      {
        id: "since",
        accessorFn: (member) => member.since ?? "",
        header: ({ column }) => <SortHeader column={column}>{t("rosterAddFromLabel")}</SortHeader>,
        cell: ({ row }) => <span className="text-muted-foreground">{formatDate(row.original.since)}</span>,
      },
      {
        id: "until",
        accessorFn: (member) => member.until ?? "9999-12-31",
        header: ({ column }) => <SortHeader column={column}>{t("rosterAddUntilLabel")}</SortHeader>,
        cell: ({ row }) => <span className="text-muted-foreground">{row.original.until ? formatDate(row.original.until) : "-"}</span>,
      },
      {
        id: "status",
        accessorFn: (member) => (member.isCurrent ? "0" : "1"),
        header: ({ column }) => <SortHeader column={column}>{t("rosterColumnStatus")}</SortHeader>,
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            <Badge variant={row.original.isCurrent ? "success" : "secondary"}>{row.original.isCurrent ? t("rosterCurrent") : t("rosterPast")}</Badge>
            {row.original.inactiveSince && <Badge variant="warning">{t("rosterInactiveSince", { date: formatDate(row.original.inactiveSince) })}</Badge>}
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
                {t("rosterEdit")}
              </Button>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={t("rosterDelete")}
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
        <h2 className="text-lg font-semibold">{t("sectionRoster")}</h2>
        {canEdit && (
          <Button onClick={() => setCreating(true)}>
            <PlusIcon />
            {t("rosterAddTitle")}
          </Button>
        )}
      </div>

      <DataTable
        columns={columns}
        data={rows}
        getRowId={(row) => String(row.membershipId)}
        empty={t("rosterEmpty")}
        initialSorting={[
          { id: "status", desc: false },
          { id: "since", desc: true },
        ]}
        toolbar={(table) => (
          <div className="flex flex-wrap items-center gap-3">
            <Input
              value={(table.getState().globalFilter as string) ?? ""}
              onChange={(e) => table.setGlobalFilter(e.target.value)}
              placeholder={t("rosterSearchPlaceholder")}
              aria-label={t("rosterSearchPlaceholder")}
              className="max-w-64"
            />
            <Segmented
              label={t("rosterFilterLabel")}
              value={status}
              onValueChange={setStatus}
              className="ml-auto"
              options={[
                { value: "all", label: t("rosterFilterAll", { count: members.length }) },
                { value: "current", label: t("rosterFilterCurrent", { count: counts.current }) },
                { value: "past", label: t("rosterFilterPast", { count: counts.past }) },
              ]}
            />
          </div>
        )}
      />

      <TeamRosterMemberDialog teamId={teamId} member={editing} open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} />
      <TeamRosterMemberDialog teamId={teamId} member={null} open={creating} onOpenChange={setCreating} />

      <AdminConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("rosterDelete")}
        description={deleting ? t("rosterDeleteConfirm", { handle: deleting.handle }) : undefined}
        confirmLabel={t("rosterDelete")}
        cancelLabel={t("cancel")}
        onConfirm={handleDelete}
        pending={isPending}
        destructive
      />
    </section>
  );
}
