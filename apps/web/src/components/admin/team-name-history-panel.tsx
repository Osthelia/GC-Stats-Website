/**
 * GC-Stats - team-name-history-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useMemo, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { EyeIcon, EyeOffIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { DataTable, SortHeader, type ColumnDef } from "@osthelia/dashboard-ui/components/data-table";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { HiddenBadge } from "@/components/admin/hidden-badge";
import {
  addTeamNameHistoryEntry,
  deleteTeamNameHistoryEntry,
  toggleTeamNameHistoryVisibility,
  updateTeamNameHistoryEntry,
  type NameHistoryConflict,
  type NameHistoryFieldErrors,
} from "@/actions/admin-teams";
import type { AdminTeamNameHistoryEntry } from "@/lib/admin-teams";
import { formatCalendarDate } from "@/lib/calendar-date";
import { useGame } from "@/lib/use-game";
import { DateInput } from "@osthelia/dashboard-ui/components/date-input";

/** Past names of a team: a table, a modal to add or edit one. */
export function TeamNameHistoryPanel({ teamId, entries, canEdit }: { teamId: number; entries: AdminTeamNameHistoryEntry[]; canEdit: boolean }) {
  const game = useGame();
  const t = useTranslations("admin.teams.edit");
  const locale = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AdminTeamNameHistoryEntry | null>(null);
  const [deleting, setDeleting] = useState<AdminTeamNameHistoryEntry | null>(null);
  const [name, setName] = useState("");
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [fieldErrors, setFieldErrors] = useState<NameHistoryFieldErrors>({});
  const [conflict, setConflict] = useState<NameHistoryConflict | null>(null);

  const dateFormat = useMemo(() => new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", year: "numeric" }), [locale]);
  const formatDate = (value: string | null) => formatCalendarDate(dateFormat, value, "-");

  function openDialog(entry: AdminTeamNameHistoryEntry | null) {
    setName(entry?.name ?? "");
    setFrom(entry?.since ?? "");
    setUntil(entry?.until ?? "");
    setFieldErrors({});
    if (entry) setEditing(entry);
    else setCreating(true);
  }

  function closeDialog() {
    setCreating(false);
    setEditing(null);
  }

  function handleSubmit() {
    setFieldErrors({});
    const target = editing;
    startTransition(async () => {
      const result = target
        ? await updateTeamNameHistoryEntry(game, target.id, name, from, until)
        : await addTeamNameHistoryEntry(game, teamId, name, from, until);
      if (!result.ok) {
        setConflict(result.conflict ?? null);
        setFieldErrors(result.fieldErrors);
        return;
      }
      closeDialog();
      router.refresh();
      toast.success(target ? t("nameHistoryEditSuccess") : t("nameHistoryAddSuccess"));
    });
  }

  function handleToggle(entry: AdminTeamNameHistoryEntry) {
    startTransition(async () => {
      const result = await toggleTeamNameHistoryVisibility(game, entry.id, !entry.isVisible);
      if (!result.ok) {
        toast.error(t(`nameHistoryError.${result.error}` as "nameHistoryError.notFound"));
        return;
      }
      router.refresh();
    });
  }

  function handleDelete() {
    if (!deleting) return;
    const target = deleting;
    startTransition(async () => {
      const result = await deleteTeamNameHistoryEntry(game, target.id);
      setDeleting(null);
      if (!result.ok) {
        toast.error(t(`nameHistoryError.${result.error}` as "nameHistoryError.notFound"));
        return;
      }
      router.refresh();
      toast.success(t("nameHistoryDeleteSuccess"));
    });
  }

  function err(field: keyof NameHistoryFieldErrors) {
    const code = fieldErrors[field];
    if (!code) return undefined;
    if (code !== "overlap" || !conflict) return t(`error.${code}`);
    return t("nameHistoryOverlap", {
      name: conflict.name,
      since: formatDate(conflict.since),
      until: conflict.until ? formatDate(conflict.until) : t("nameHistoryToday"),
    });
  }

  const columns = useMemo<ColumnDef<AdminTeamNameHistoryEntry>[]>(
    () => [
      {
        accessorKey: "name",
        header: ({ column }) => <SortHeader column={column}>{t("nameHistoryFieldName")}</SortHeader>,
        cell: ({ row }) => (
          <span className="flex items-center gap-2 font-medium">
            {row.original.name}
            {!row.original.isVisible && <HiddenBadge>{t("nameHistoryHidden")}</HiddenBadge>}
          </span>
        ),
      },
      {
        id: "since",
        accessorFn: (entry) => entry.since ?? "",
        header: ({ column }) => <SortHeader column={column}>{t("nameHistoryFieldFrom")}</SortHeader>,
        cell: ({ row }) => <span className="text-muted-foreground">{formatDate(row.original.since)}</span>,
      },
      {
        id: "until",
        accessorFn: (entry) => entry.until ?? "9999-12-31",
        header: ({ column }) => <SortHeader column={column}>{t("nameHistoryFieldUntil")}</SortHeader>,
        cell: ({ row }) => <span className="text-muted-foreground">{row.original.until ? formatDate(row.original.until) : t("nameHistoryToday")}</span>,
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) =>
          canEdit ? (
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={t("nameHistoryEditTitle")}
                title={t("nameHistoryEditTitle")}
                onClick={() => openDialog(row.original)}
              >
                <PencilIcon />
              </Button>
              <Button
                variant="outline"
                size="icon-sm"
                disabled={isPending}
                aria-label={row.original.isVisible ? t("nameHistoryHide") : t("nameHistoryShow")}
                title={row.original.isVisible ? t("nameHistoryHide") : t("nameHistoryShow")}
                onClick={() => handleToggle(row.original)}
              >
                {row.original.isVisible ? <EyeOffIcon /> : <EyeIcon />}
              </Button>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={t("nameHistoryDelete")}
                title={t("nameHistoryDelete")}
                onClick={() => setDeleting(row.original)}
                className="text-destructive hover:text-destructive"
              >
                <Trash2Icon />
              </Button>
            </div>
          ) : null,
      },
    ],
    // handleToggle, openDialog and formatDate only depend on state refreshed with the table.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canEdit, isPending, locale, t],
  );

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{t("sectionNameHistory")}</h2>
        {canEdit && (
          <Button onClick={() => openDialog(null)}>
            <PlusIcon />
            {t("nameHistoryAddTitle")}
          </Button>
        )}
      </div>

      <DataTable
        columns={columns}
        data={entries}
        getRowId={(row) => String(row.id)}
        empty={t("nameHistoryEmpty")}
        initialSorting={[{ id: "since", desc: true }]}
      />

      <AdminFormDialog
        open={creating || editing !== null}
        onOpenChange={(open) => !open && closeDialog()}
        title={editing ? t("nameHistoryEditTitle") : t("nameHistoryAddTitle")}
        description={editing ? t("nameHistoryEditDescription") : t("nameHistoryAddDescription")}
        submitLabel={editing ? t("save") : t("nameHistoryAddSubmit")}
        cancelLabel={t("cancel")}
        onSubmit={handleSubmit}
        pending={isPending}
      >
        <AdminField label={t("nameHistoryFieldName")} htmlFor="name-history-name" required error={err("name")}>
          <Input id="name-history-name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!fieldErrors.name} />
        </AdminField>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <AdminField label={t("nameHistoryFieldFrom")} htmlFor="name-history-from" required error={err("from")}>
            <DateInput id="name-history-from" value={from} onChange={(v) => setFrom(v)} aria-invalid={!!fieldErrors.from} />
          </AdminField>
          <AdminField label={t("nameHistoryFieldUntil")} htmlFor="name-history-until" error={err("until")}>
            <DateInput id="name-history-until" value={until} onChange={(v) => setUntil(v)} aria-invalid={!!fieldErrors.until} />
          </AdminField>
        </div>
      </AdminFormDialog>

      <AdminConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("nameHistoryDelete")}
        description={t("nameHistoryDeleteConfirm")}
        confirmLabel={t("nameHistoryDelete")}
        cancelLabel={t("cancel")}
        onConfirm={handleDelete}
        pending={isPending}
        destructive
      />
    </section>
  );
}
