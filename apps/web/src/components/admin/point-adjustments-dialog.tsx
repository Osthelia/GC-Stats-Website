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
import { Loader2Icon } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormField } from "@/components/admin/form-field";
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
import { cn } from "@/lib/utils";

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
  const locale = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [rows, setRows] = useState<PointAdjustmentRow[] | null>(null);
  const [form, setForm] = useState<FormState>(emptyState());
  const [editingId, setEditingId] = useState<number | null>(null);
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

  function handleDelete(row: PointAdjustmentRow) {
    if (!window.confirm(t("deleteConfirm", { team: row.teamName }))) return;
    startTransition(async () => {
      const result = await deletePointAdjustment(game, row.id);
      if (!result.ok) toast.error(t("error.notFound"));
      else toast.success(t("deleteSuccess"));
      if (editingId === row.id) {
        setEditingId(null);
        setForm(emptyState());
      }
      await reload();
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("title", { name: pointType?.name ?? "" })}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[70vh] flex-col gap-5 overflow-y-auto py-2 pr-1">
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="px-3 py-2 font-medium">{t("columnTeam")}</th>
                  <th className="px-3 py-2 font-medium">{t("columnCategory")}</th>
                  <th className="px-3 py-2 font-medium">{t("columnPoints")}</th>
                  <th className="px-3 py-2 font-medium">{t("columnReason")}</th>
                  <th className="px-3 py-2 font-medium">{t("columnDate")}</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {rows === null && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-muted-foreground">
                      <Loader2Icon className="mx-auto size-4 animate-spin" aria-label={t("loading")} />
                    </td>
                  </tr>
                )}
                {rows !== null && rows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-muted-foreground">
                      {t("empty")}
                    </td>
                  </tr>
                )}
                {rows?.map((row) => (
                  <tr key={row.id} className={cn("border-b last:border-0", editingId === row.id && "bg-muted/50")}>
                    <td className="px-3 py-2 font-medium">{row.teamName}</td>
                    <td className="px-3 py-2">{row.category}</td>
                    <td className={cn("px-3 py-2 font-semibold tabular-nums", row.points < 0 ? "text-destructive" : "text-emerald-400")}>
                      {row.points > 0 ? `+${row.points}` : row.points}
                    </td>
                    <td className="max-w-[16rem] px-3 py-2 break-words">{row.reason}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{dateFormat.format(new Date(`${row.awardedAt.slice(0, 10)}T00:00:00`))}</td>
                    <td className="px-3 py-2 text-right">
                      {canManage && (
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isPending}
                            onClick={() => {
                              setEditingId(row.id);
                              setForm(stateFromRow(row));
                              setFieldErrors({});
                            }}
                          >
                            {t("editButton")}
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isPending}
                            onClick={() => handleDelete(row)}
                            className="text-destructive hover:text-destructive"
                          >
                            {t("deleteButton")}
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {canManage && (
            <div className="flex flex-col gap-4 rounded-md border p-4">
              <h3 className="text-sm font-semibold">{editingId !== null ? t("editTitle") : t("createTitle")}</h3>

              <FormField label={t("fieldTeam")} htmlFor="pa-team" required error={err("teamId")}>
                <TeamPicker
                  id="pa-team"
                  value={form.team}
                  onChange={(team) => set("team", team)}
                  placeholder={t("fieldTeamPlaceholder")}
                  searchPlaceholder={t("fieldTeamSearchPlaceholder")}
                  noResultsLabel={t("fieldTeamNoResults")}
                />
              </FormField>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField label={t("fieldType")} htmlFor="pa-mode" required>
                  <div id="pa-mode" role="group" className="grid grid-cols-2 gap-1 rounded-md border p-1">
                    {(["add", "remove"] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={form.mode === mode}
                        onClick={() => set("mode", mode)}
                        className={cn(
                          "cursor-pointer rounded px-3 py-1.5 text-sm font-medium transition-all active:scale-95",
                          form.mode === mode
                            ? mode === "add"
                              ? "bg-emerald-400/15 text-emerald-300"
                              : "bg-destructive/15 text-destructive"
                            : "text-muted-foreground hover:bg-muted",
                        )}
                      >
                        {t(mode === "add" ? "typeAdd" : "typeRemove")}
                      </button>
                    ))}
                  </div>
                </FormField>
                <FormField label={t("fieldPoints")} htmlFor="pa-points" required error={err("points")}>
                  <Input
                    id="pa-points"
                    type="number"
                    min={1}
                    step={1}
                    value={form.amount}
                    onChange={(e) => set("amount", e.target.value)}
                    aria-invalid={!!fieldErrors.points}
                  />
                </FormField>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField label={t("fieldCategory")} htmlFor="pa-category" required error={err("category")} hint={t("fieldCategoryHint")}>
                  <Input id="pa-category" value={form.category} onChange={(e) => set("category", e.target.value)} aria-invalid={!!fieldErrors.category} />
                  {categories.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {categories.map((category) => (
                        <button
                          key={category}
                          type="button"
                          onClick={() => set("category", category)}
                          className="cursor-pointer rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground transition-all hover:text-foreground active:scale-95"
                        >
                          {category}
                        </button>
                      ))}
                    </div>
                  )}
                </FormField>
                <FormField label={t("fieldDate")} htmlFor="pa-date" required error={err("awardedAt")}>
                  <Input
                    id="pa-date"
                    type="date"
                    value={form.awardedAt}
                    onChange={(e) => set("awardedAt", e.target.value)}
                    aria-invalid={!!fieldErrors.awardedAt}
                  />
                </FormField>
              </div>

              <FormField label={t("fieldReason")} htmlFor="pa-reason" required error={err("reason")} hint={t("fieldReasonHint")}>
                <Input id="pa-reason" value={form.reason} onChange={(e) => set("reason", e.target.value)} aria-invalid={!!fieldErrors.reason} />
              </FormField>

              <div className="flex justify-end gap-2">
                {editingId !== null && (
                  <Button
                    variant="outline"
                    disabled={isPending}
                    onClick={() => {
                      setEditingId(null);
                      setForm(emptyState());
                      setFieldErrors({});
                    }}
                  >
                    {t("cancelEdit")}
                  </Button>
                )}
                <Button onClick={handleSubmit} disabled={isPending}>
                  {isPending ? t("saving") : editingId !== null ? t("save") : t("add")}
                </Button>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            {t("close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
