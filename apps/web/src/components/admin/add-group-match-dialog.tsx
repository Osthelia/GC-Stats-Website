/**
 * GC-Stats - add-group-match-dialog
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
import { DateTimeInput } from "@/components/admin/admin-datetime-input";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { EntrantSelect } from "@/components/admin/entrant-select";
import { addGroupMatch, type AddGroupMatchFieldErrors } from "@/actions/admin-bracket-editor";
import type { AdminContainerRow, AdminEntrantRow } from "@/lib/admin-tournament-detail";
import { groupMatchEntrants } from "@/lib/group-match-entrants";
import { useGame } from "@/lib/use-game";

export function AddGroupMatchDialog({
  stageId,
  container,
  entrants: allEntrants,
  open,
  onOpenChange,
}: {
  stageId: number;
  container: AdminContainerRow;
  entrants: AdminEntrantRow[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const game = useGame();
  const groupEntrants = groupMatchEntrants(container, allEntrants);
  const t = useTranslations("admin.tournaments.stages");
  const tMatches = useTranslations("admin.tournaments.matches");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<AddGroupMatchFieldErrors>({});
  const [round, setRound] = useState("1");
  const [bestOf, setBestOf] = useState("1");
  const [patch, setPatch] = useState("");
  const [scheduledAt, setScheduledAt] = useState<string | null>(null);
  const [entrantAId, setEntrantAId] = useState<number | null>(null);
  const [entrantBId, setEntrantBId] = useState<number | null>(null);

  useEffect(() => {
    if (open) {
      setRound("1");
      setBestOf("1");
      setPatch("");
      setScheduledAt(null);
      setEntrantAId(null);
      setEntrantBId(null);
      setFieldErrors({});
    }
  }, [open]);

  function handleSubmit(force = false) {
    setFieldErrors({});
    startTransition(async () => {
      const result = await addGroupMatch(game, { stageId, containerId: container.id, round, bestOf, patch, scheduledAt, entrantAId, entrantBId, force });
      if (!result.ok) {
        if (result.fieldErrors.container) toast.error(t(`error.${result.fieldErrors.container}`));
        setFieldErrors(result.fieldErrors);
        return;
      }
      onOpenChange(false);
      router.refresh();
      toast.success(t("addMatchSuccess"));
    });
  }

  const err = (field: keyof AddGroupMatchFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}`) : undefined);

  const recordMismatch = fieldErrors.entrantBId === "recordMismatch";

  return (
    <AdminFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("addMatchTitle", { name: container.name })}
      description={t("addMatchDescription")}
      submitLabel={isPending ? t("saving") : t("addMatchSubmit")}
      cancelLabel={t("cancel")}
      onSubmit={() => handleSubmit()}
      pending={isPending}
      footerExtra={
        recordMismatch && (
          <Button type="button" variant="secondary" onClick={() => handleSubmit(true)} disabled={isPending}>
            {t("forceAdd")}
          </Button>
        )
      }
    >
      <div className="grid grid-cols-3 gap-4">
        <AdminField label={t("fieldMatchRound")} htmlFor="gm-round" required error={err("round")}>
          <Input id="gm-round" type="number" min={1} value={round} onChange={(e) => setRound(e.target.value)} aria-invalid={!!fieldErrors.round} />
        </AdminField>
        <AdminField label={t("fieldMatchBestOf")} htmlFor="gm-best-of" required error={err("bestOf")}>
          <Input id="gm-best-of" type="number" min={1} value={bestOf} onChange={(e) => setBestOf(e.target.value)} aria-invalid={!!fieldErrors.bestOf} />
        </AdminField>
        <AdminField label={tMatches("fieldPatch")} htmlFor="gm-patch" error={err("patch")}>
          <Input id="gm-patch" placeholder="9.03" value={patch} onChange={(e) => setPatch(e.target.value)} aria-invalid={!!fieldErrors.patch} />
        </AdminField>
      </div>
      <AdminField label={t("fieldMatchScheduledAt")} htmlFor="gm-scheduled-at" error={err("scheduledAt")}>
        <DateTimeInput id="gm-scheduled-at" value={scheduledAt} onChange={setScheduledAt} aria-invalid={!!fieldErrors.scheduledAt} />
      </AdminField>
      <AdminField label={t("fieldMatchEntrantA")} htmlFor="gm-entrant-a" error={err("entrantAId")}>
        <EntrantSelect id="gm-entrant-a" value={entrantAId} entrants={groupEntrants} onChange={setEntrantAId} invalid={!!fieldErrors.entrantAId} />
      </AdminField>
      <AdminField label={t("fieldMatchEntrantB")} htmlFor="gm-entrant-b" error={err("entrantBId")}>
        <EntrantSelect id="gm-entrant-b" value={entrantBId} entrants={groupEntrants} onChange={setEntrantBId} invalid={!!fieldErrors.entrantBId} />
      </AdminField>
      {recordMismatch && <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">{t("recordMismatchForceHint")}</p>}
    </AdminFormDialog>
  );
}
