/**
 * GC-Stats - stage-dialog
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
import { Input } from "@osthelia/dashboard-ui/components/input";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { StageStatusSelect } from "@/components/admin/stage-status-select";
import { createStage, updateStage, type StageFieldErrors } from "@/actions/admin-stages";
import type { AdminStageRow } from "@/lib/admin-tournament-detail";
import type { StageStatus } from "@/lib/stage-status";
import { useGame } from "@/lib/use-game";
import { DateInput } from "@osthelia/dashboard-ui/components/date-input";

type FormState = {
  name: string;
  sequenceOrder: string;
  status: StageStatus;
  startDate: string;
  endDate: string;
  liquipediaLink: string;
  matchWinPoints: string;
};

export function StageDialog({
  tournamentId,
  stage,
  nextSequenceOrder,
  open,
  onOpenChange,
}: {
  tournamentId: number;
  stage: AdminStageRow | null;
  nextSequenceOrder: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.stages");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<StageFieldErrors>({});
  const [form, setForm] = useState<FormState>({
    name: "",
    sequenceOrder: String(nextSequenceOrder),
    status: "pending",
    startDate: "",
    endDate: "",
    liquipediaLink: "",
    matchWinPoints: "0",
  });

  useEffect(() => {
    if (open) {
      setForm(
        stage
          ? {
              name: stage.name,
              sequenceOrder: String(stage.sequenceOrder),
              status: stage.status,
              startDate: stage.startDate ?? "",
              endDate: stage.endDate ?? "",
              liquipediaLink: stage.liquipediaLink ?? "",
              matchWinPoints: String(stage.matchWinPoints),
            }
          : { name: "", sequenceOrder: String(nextSequenceOrder), status: "pending", startDate: "", endDate: "", liquipediaLink: "", matchWinPoints: "0" },
      );
      setFieldErrors({});
    }
  }, [open, stage, nextSequenceOrder]);

  function handleSubmit() {
    setFieldErrors({});
    const input = {
      name: form.name,
      sequenceOrder: Number(form.sequenceOrder),
      status: form.status,
      startDate: form.startDate || null,
      endDate: form.endDate || null,
      liquipediaLink: form.liquipediaLink,
      matchWinPoints: form.matchWinPoints.trim() === "" ? null : Number(form.matchWinPoints),
    };
    startTransition(async () => {
      const result = stage ? await updateStage(game, stage.id, tournamentId, input) : await createStage(game, tournamentId, input);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      onOpenChange(false);
      router.refresh();
      toast.success(stage ? t("updateSuccess") : t("addSuccess"));
    });
  }

  const err = (field: keyof StageFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}`) : undefined);

  return (
    <AdminFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={stage ? t("editTitle") : t("addTitle")}
      description={stage ? t("editDescription") : t("addDescription")}
      submitLabel={isPending ? t("saving") : t("save")}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
    >
      <AdminField label={t("fieldName")} htmlFor="stg-name" required error={err("name")}>
        <Input id="stg-name" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} aria-invalid={!!fieldErrors.name} />
      </AdminField>
      <AdminField label={t("fieldSequenceOrder")} htmlFor="stg-order" required error={err("sequenceOrder")} hint={t("fieldSequenceOrderHint")}>
        <Input
          id="stg-order"
          type="number"
          min={1}
          value={form.sequenceOrder}
          onChange={(e) => setForm((p) => ({ ...p, sequenceOrder: e.target.value }))}
          aria-invalid={!!fieldErrors.sequenceOrder}
        />
      </AdminField>
      <AdminField label={t("fieldStatus")} htmlFor="stg-status" required error={err("status")} hint={t("fieldStatusHint")}>
        <StageStatusSelect id="stg-status" value={form.status} onChange={(status) => setForm((p) => ({ ...p, status }))} invalid={!!fieldErrors.status} />
      </AdminField>
      <div className="grid grid-cols-2 gap-4">
        <AdminField label={t("fieldStartDate")} htmlFor="stg-start-date" error={err("startDate")}>
          <DateInput
            id="stg-start-date"
            value={form.startDate}
            onChange={(v) => setForm((p) => ({ ...p, startDate: v }))}
            aria-invalid={!!fieldErrors.startDate}
          />
        </AdminField>
        <AdminField label={t("fieldEndDate")} htmlFor="stg-end-date" error={err("endDate")}>
          <DateInput id="stg-end-date" value={form.endDate} onChange={(v) => setForm((p) => ({ ...p, endDate: v }))} aria-invalid={!!fieldErrors.endDate} />
        </AdminField>
      </div>
      <AdminField label={t("fieldMatchWinPoints")} htmlFor="stg-match-win-points" required error={err("matchWinPoints")} hint={t("fieldMatchWinPointsHint")}>
        <Input
          id="stg-match-win-points"
          type="number"
          min={0}
          step={1}
          value={form.matchWinPoints}
          onChange={(e) => setForm((p) => ({ ...p, matchWinPoints: e.target.value }))}
          aria-invalid={!!fieldErrors.matchWinPoints}
        />
      </AdminField>
      <AdminField label={t("fieldLiquipedia")} htmlFor="stg-liquipedia" error={err("liquipediaLink")}>
        <Input
          id="stg-liquipedia"
          type="url"
          value={form.liquipediaLink}
          placeholder="https://liquipedia.net/…"
          onChange={(e) => setForm((p) => ({ ...p, liquipediaLink: e.target.value }))}
          aria-invalid={!!fieldErrors.liquipediaLink}
        />
      </AdminField>
    </AdminFormDialog>
  );
}
