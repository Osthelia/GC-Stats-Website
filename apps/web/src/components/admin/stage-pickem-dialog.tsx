/**
 * GC-Stats - stage-pickem-dialog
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
import { DateTimeInput } from "@/components/admin/admin-datetime-input";
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { updateStagePickemSettings, type StagePickemSettingsFieldErrors } from "@/actions/admin-pickem";
import type { AdminStageRow } from "@/lib/admin-tournament-detail";
import { useGame } from "@/lib/use-game";

export function StagePickemDialog({ stage, open, onOpenChange }: { stage: AdminStageRow | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.stages.pickem");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<StagePickemSettingsFieldErrors>({});
  const [enabled, setEnabled] = useState(false);
  const [opensAt, setOpensAt] = useState<string | null>(null);
  const [groupPickMode, setGroupPickMode] = useState<"standings" | "matches">("standings");

  useEffect(() => {
    if (open && stage) {
      setEnabled(stage.pickemEnabled);
      setOpensAt(stage.pickemOpensAt);
      setGroupPickMode(stage.pickemGroupPickMode);
      setFieldErrors({});
    }
  }, [open, stage]);

  function handleSubmit() {
    if (!stage) return;
    setFieldErrors({});
    startTransition(async () => {
      const result = await updateStagePickemSettings(game, stage.id, { enabled, opensAt, groupPickMode });
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      onOpenChange(false);
      router.refresh();
      toast.success(t("saveSuccess"));
    });
  }

  if (!stage) return null;
  const hasGroups = stage.containers.some((c) => c.containerType === "group");

  return (
    <AdminFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("title", { stageName: stage.name })}
      description={t("description")}
      submitLabel={isPending ? t("saving") : t("save")}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
    >
      <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
        <Checkbox checked={enabled} onCheckedChange={(checked) => setEnabled(checked === true)} />
        {t("fieldEnabled")}
      </label>

      {enabled && (
        <AdminField
          label={t("fieldOpensAt")}
          htmlFor="stg-pickem-opens-at"
          required
          error={fieldErrors.opensAt ? t(`error.${fieldErrors.opensAt}`) : undefined}
          hint={t(hasGroups && groupPickMode === "matches" ? "fieldOpensAtHintMatches" : "fieldOpensAtHint")}
        >
          <DateTimeInput id="stg-pickem-opens-at" value={opensAt} onChange={setOpensAt} aria-invalid={!!fieldErrors.opensAt} />
        </AdminField>
      )}

      {enabled && hasGroups && (
        <AdminField
          label={t("fieldGroupPickMode")}
          htmlFor="stg-pickem-group-mode"
          required
          error={fieldErrors.groupPickMode ? t(`error.${fieldErrors.groupPickMode}`) : undefined}
          hint={t(groupPickMode === "matches" ? "groupPickModeMatchesHint" : "groupPickModeStandingsHint")}
        >
          <AdminSelectField
            id="stg-pickem-group-mode"
            searchable={false}
            value={groupPickMode}
            options={[
              { value: "standings", label: t("groupPickModeStandings") },
              { value: "matches", label: t("groupPickModeMatches") },
            ]}
            onValueChange={(v) => v && setGroupPickMode(v as "standings" | "matches")}
            invalid={!!fieldErrors.groupPickMode}
          />
        </AdminField>
      )}
    </AdminFormDialog>
  );
}
