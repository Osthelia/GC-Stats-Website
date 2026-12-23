/**
 * GC-Stats - point-adjustments-dialog
 *
 * Manual additions and removals of points on a point type. Each one has a team, a signed amount, a public reason, a
 * date and a free text category that names the ranking column it is shown in.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { PencilIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { DataTable, type ColumnDef } from "@osthelia/dashboard-ui/components/data-table";
import { DateInput } from "@osthelia/dashboard-ui/components/date-input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@osthelia/dashboard-ui/components/dialog";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Segmented } from "@osthelia/dashboard-ui/components/segmented";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { TeamPicker } from "@/components/admin/team-picker";
import {
  createPointAdjustment,
  deletePointAdjustment,
  listPointAdjustments,
  updatePointAdjustment,
  type PointAdjustmentFieldErrors,
  type PointAdjustmentRow,
} from "@/actions/admin-point-types";
import type { AdminPointTypeRow } from "@/lib/admin-point-types";
import { useGame } from "@/lib/use-game";
import { formatCalendarDate } from "@/lib/calendar-date";

type Mode = "add" | "remove";
type FormState = { team: { id: number; name: string } | null; mode: Mode; amount: string; reason: string; category: string; awardedAt: string };

function emptyState(): FormState {
  return { team: null, mode: "add", amount: "", reason: "", category: "", awardedAt: new Date().toISOString().slice(0, 10) };
}

function stateFromRow(row: PointAdjustmentRow): FormState {
  return {
    team: { id: row.teamId, name: row.teamName },
    mode: row.points < 0 ? "remove" : "add",
    amount: String(Math.abs(row.points)),
    reason: row.reason,
    category: row.category,
    awardedAt: row.awardedAt.slice(0, 10),
  };
}

export function PointAdjustmentsDialog({
  pointType,
  open,
  onOpenChange,
  canManage,
}: {
  pointType: AdminPointTypeRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canManage: boolean;
}) {
  const game = useGame();
  const t = useTranslations("admin.pointTypes.adjustments");
  const tPointTypes = useTranslations("admin.pointTypes");
  const locale = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [rows, setRows] = useState<PointAdjustmentRow[] | null>(null);
  const [form, setForm] = useState<FormState>(emptyState());
  const [editingId, setEditingId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<PointAdjustmentRow | null>(null);
  const [fieldErrors, setFieldErrors] = useState<PointAdjustmentFieldErrors>({});
  const pointTypeId = pointType?.id ?? null;

  const reload = useCallback(async () => {
    if (pointTypeId === null) return;
    setRows(await listPointAdjustments(game, pointTypeId));
  }, [game, pointTypeId]);

  useEffect(() => {
    if (!open) return;
    setRows(null);
    setForm(emptyState());
    setEditingId(null);
    setDeleting(null);
    setFieldErrors({});
    void reload();
  }, [open, reload]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));
  const err = (field: keyof PointAdjustmentFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}`) : undefined);
  const dateFormat = new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", year: "numeric" });
  const categories = [...new Set((rows ?? []).map((r) => r.category))];

  function handleSubmit() {
    if (pointTypeId === null) return;
    setFieldErrors({});
    const trimmed = form.amount.trim();
    const parsed = trimmed === "" ? null : Number(trimmed);
    const points = parsed === null || Number.isNaN(parsed) ? parsed : form.mode === "remove" ? -Math.abs(parsed) : Math.abs(parsed);
    const input = { teamId: form.team?.id ?? null, points, reason: form.reason, category: form.category, awardedAt: form.awardedAt };
    startTransition(async () => {
      const result = editingId !== null ? await updatePointAdjustment(game, editingId, input) : await createPointAdjustment(game, pointTypeId, input);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      toast.success(editingId !== null ? t("updateSuccess") : t("createSuccess"));
      setForm({ ...emptyState(), category: form.category });
      setEditingId(null);
      await reload();
      router.refresh();
    });
  }

  function resetForm() {
    setEditingId(null);
    setForm(emptyState());
    setFieldErrors({});
  }

  function handleDelete() {
    if (!deleting) return;
    const row = deleting;
    startTransition(async () => {
      const result = await deletePointAdjustment(game, row.id);
      setDeleting(null);
      if (!result.ok) toast.error(t("error.notFound"));
      else toast.success(t("deleteSuccess"));
      if (editingId === row.id) resetForm();
      await reload();
      router.refresh();
    });
  }

  const columns: ColumnDef<PointAdjustmentRow>[] = [
    { id: "team", header: t("columnTeam"), enableSorting: false, cell: ({ row }) => <span className="font-medium">{row.original.teamName}</span> },
    { id: "category", header: t("columnCategory"), enableSorting: false, cell: ({ row }) => row.original.category },
    {
      id: "points",
      header: t("columnPoints"),
      enableSorting: false,
      cell: ({ row }) => (
        <Badge variant={row.original.points < 0 ? "destructive" : "success"} className="tabular-nums">
          {row.original.points > 0 ? `+${row.original.points}` : row.original.points}
        </Badge>
      ),
    },
    {
      id: "reason",
      header: t("columnReason"),
      enableSorting: false,
      cell: ({ row }) => <span className="block max-w-56 break-words whitespace-normal">{row.original.reason}</span>,
    },
    { id: "date", header: t("columnDate"), enableSorting: false, cell: ({ row }) => formatCalendarDate(dateFormat, row.original.awardedAt) },
    {
      id: "actions",
      header: "",
      enableSorting: false,
      cell: ({ row }) =>
        canManage ? (
          <div className="flex justify-end gap-2">
            <Button
              variant={editingId === row.original.id ? "secondary" : "outline"}
              size="icon-sm"
              disabled={isPending}
              aria-label={t("editButton")}
              title={t("editButton")}
              onClick={() => {
                setEditingId(row.original.id);
                setForm(stateFromRow(row.original));
                setFieldErrors({});
              }}
            >
              <PencilIcon />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              disabled={isPending}
              aria-label={t("deleteButton")}
              title={t("deleteButton")}
              onClick={() => setDeleting(row.original)}
              className="text-destructive hover:text-destructive"
            >
              <Trash2Icon />
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <Dialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{t("title", { name: pointType?.name ?? "" })}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        {rows === null && (
          <span role="status" className="sr-only">
            {t("loading")}
          </span>
        )}
        <DataTable columns={columns} data={rows ?? []} getRowId={(row) => String(row.id)} loading={rows === null} empty={t("empty")} />

        {canManage && (
          <form
            className="flex flex-col gap-4 rounded-xl border bg-card p-4"
            onSubmit={(e) => {
              e.preventDefault();
              handleSubmit();
            }}
          >
            <h3 className="text-sm font-semibold">{editingId !== null ? t("editTitle") : t("createTitle")}</h3>

            <AdminField label={t("fieldTeam")} htmlFor="pa-team" required error={err("teamId")}>
              <TeamPicker
                id="pa-team"
                invalid={!!fieldErrors.teamId}
                value={form.team}
                onChange={(team) => set("team", team)}
                placeholder={t("fieldTeamPlaceholder")}
                searchPlaceholder={t("fieldTeamSearchPlaceholder")}
                noResultsLabel={t("fieldTeamNoResults")}
              />
            </AdminField>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <AdminField label={t("fieldType")} htmlFor="pa-mode" required>
                <Segmented<Mode>
                  label={t("fieldType")}
                  value={form.mode}
                  onValueChange={(mode) => set("mode", mode)}
                  options={[
                    { value: "add", label: t("typeAdd") },
                    { value: "remove", label: t("typeRemove") },
                  ]}
                />
              </AdminField>
              <AdminField label={t("fieldPoints")} htmlFor="pa-points" required error={err("points")}>
                <Input
                  id="pa-points"
                  type="number"
                  min={1}
                  step={1}
                  value={form.amount}
                  onChange={(e) => set("amount", e.target.value)}
                  aria-invalid={!!fieldErrors.points}
                />
              </AdminField>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <AdminField label={t("fieldCategory")} htmlFor="pa-category" required error={err("category")} hint={t("fieldCategoryHint")}>
                <Input id="pa-category" value={form.category} onChange={(e) => set("category", e.target.value)} aria-invalid={!!fieldErrors.category} />
                {categories.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {categories.map((category) => (
                      <Button
                        key={category}
                        type="button"
                        variant={form.category === category ? "secondary" : "outline"}
                        size="sm"
                        onClick={() => set("category", category)}
                        className="h-7 rounded-full px-3 text-xs"
                      >
                        {category}
                      </Button>
                    ))}
                  </div>
                )}
              </AdminField>
              <AdminField label={t("fieldDate")} htmlFor="pa-date" required error={err("awardedAt")}>
                <DateInput id="pa-date" value={form.awardedAt} onChange={(v) => set("awardedAt", v)} aria-invalid={!!fieldErrors.awardedAt} />
              </AdminField>
            </div>

            <AdminField label={t("fieldReason")} htmlFor="pa-reason" required error={err("reason")} hint={t("fieldReasonHint")}>
              <Input id="pa-reason" value={form.reason} onChange={(e) => set("reason", e.target.value)} aria-invalid={!!fieldErrors.reason} />
            </AdminField>

            <div className="flex justify-end gap-2">
              {editingId !== null && (
                <Button type="button" variant="outline" disabled={isPending} onClick={resetForm}>
                  {t("cancelEdit")}
                </Button>
              )}
              <Button type="submit" disabled={isPending}>
                {isPending && <Spinner />}
                {isPending ? t("saving") : editingId !== null ? t("save") : t("add")}
              </Button>
            </div>
          </form>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            {t("close")}
          </Button>
        </DialogFooter>

        <AdminConfirmDialog
          open={deleting !== null}
          onOpenChange={(next) => !next && setDeleting(null)}
          title={t("deleteButton")}
          description={deleting ? t("deleteConfirm", { team: deleting.teamName }) : undefined}
          confirmLabel={t("deleteButton")}
          cancelLabel={tPointTypes("cancel")}
          onConfirm={handleDelete}
          pending={isPending}
          destructive
        />
      </DialogContent>
    </Dialog>
  );
}
