/**
 * GC-Stats - point-type-dialog
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@osthelia/dashboard-ui/components/dialog";
import { AdminField } from "@/components/admin/admin-field";
import { EntityLogoPanel } from "@/components/admin/entity-logo-panel";
import { createPointType, updatePointType, type PointTypeFieldErrors } from "@/actions/admin-point-types";
import type { AdminPointTypeRow } from "@/lib/admin-point-types";
import type { AdminLogoEntry } from "@/lib/admin-logos";
import { useGame } from "@/lib/use-game";
import { DateInput } from "@osthelia/dashboard-ui/components/date-input";

type FormState = { name: string; startDate: string; endDate: string };

function emptyState(): FormState {
  return { name: "", startDate: "", endDate: "" };
}

function stateFromPointType(pointType: AdminPointTypeRow): FormState {
  return { name: pointType.name, startDate: pointType.startDate.slice(0, 10), endDate: pointType.endDate.slice(0, 10) };
}

export function PointTypeDialog({
  pointType,
  logoEntries,
  open,
  onOpenChange,
}: {
  pointType: AdminPointTypeRow | null;
  logoEntries?: AdminLogoEntry[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const game = useGame();
  const t = useTranslations("admin.pointTypes");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<PointTypeFieldErrors>({});
  const [form, setForm] = useState<FormState>(emptyState());

  useEffect(() => {
    if (open) {
      setForm(pointType ? stateFromPointType(pointType) : emptyState());
      setFieldErrors({});
    }
  }, [open, pointType]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  function handleSubmit() {
    setFieldErrors({});
    startTransition(async () => {
      const result = pointType ? await updatePointType(game, pointType.id, form) : await createPointType(game, form);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      onOpenChange(false);
      router.refresh();
      toast.success(pointType ? t("updateSuccess") : t("createSuccess"));
    });
  }

  const err = (field: keyof PointTypeFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}`) : undefined);

  return (
    <Dialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <DialogContent className={pointType ? "max-h-[90vh] overflow-y-auto sm:max-w-2xl" : undefined}>
        <DialogHeader>
          <DialogTitle>{pointType ? t("editTitle") : t("createTitle")}</DialogTitle>
          <DialogDescription>{pointType ? t("editDescription") : t("createDescription")}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-2">
          <AdminField label={t("fieldName")} htmlFor="pt-name" required error={err("name")} hint={t("fieldNameHint")}>
            <Input id="pt-name" value={form.name} onChange={(e) => set("name", e.target.value)} aria-invalid={!!fieldErrors.name} />
          </AdminField>

          <div className="grid grid-cols-2 gap-4">
            <AdminField label={t("fieldStartDate")} htmlFor="pt-start-date" required error={err("startDate")}>
              <DateInput id="pt-start-date" value={form.startDate} onChange={(v) => set("startDate", v)} aria-invalid={!!fieldErrors.startDate} />
            </AdminField>
            <AdminField label={t("fieldEndDate")} htmlFor="pt-end-date" required error={err("endDate")}>
              <DateInput id="pt-end-date" value={form.endDate} onChange={(v) => set("endDate", v)} aria-invalid={!!fieldErrors.endDate} />
            </AdminField>
          </div>

          {pointType && (
            <EntityLogoPanel
              namespace="admin.pointTypes.logo"
              entityType="point-type"
              entityId={pointType.id}
              displayName={pointType.name}
              entries={logoEntries ?? []}
              canEdit
            />
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            {t("cancel")}
          </Button>
          <Button onClick={handleSubmit} disabled={isPending}>
            {isPending ? t("saving") : t("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
