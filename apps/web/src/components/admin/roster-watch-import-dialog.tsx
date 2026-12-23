/**
 * GC-Stats - roster-watch-import-dialog
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { TournamentPicker } from "@/components/admin/tournament-picker";
import { importTournamentAccounts, listTournamentStagesForRosterWatch, searchTournamentsForRosterWatch } from "@/actions/admin-roster-watch";

const ALL_STAGES = "all";

/** Follows the X account of every team of a tournament (or of one of its stages). */
export function RosterWatchImportDialog() {
  const t = useTranslations("admin.rosterWatch.import");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [tournament, setTournament] = useState<{ id: number; name: string } | null>(null);
  const [stageOptions, setStageOptions] = useState<{ id: number; name: string }[]>([]);
  const [stageId, setStageId] = useState(ALL_STAGES);
  const [loadingStages, setLoadingStages] = useState(false);
  const [errors, setErrors] = useState<{ tournament?: string; stage?: string }>({});
  const requestId = useRef(0);

  useEffect(() => {
    if (!open) return;
    setTournament(null);
    setStageOptions([]);
    setStageId(ALL_STAGES);
    setErrors({});
  }, [open]);

  function handleTournamentChange(next: { id: number; name: string } | null) {
    setTournament(next);
    setStageId(ALL_STAGES);
    setStageOptions([]);
    setErrors({});
    if (!next) return;
    const current = ++requestId.current;
    setLoadingStages(true);
    listTournamentStagesForRosterWatch(next.id)
      .then((rows) => {
        if (current === requestId.current) setStageOptions(rows);
      })
      .finally(() => {
        if (current === requestId.current) setLoadingStages(false);
      });
  }

  function handleImport() {
    setErrors({});
    startTransition(async () => {
      const result = await importTournamentAccounts({ tournamentId: tournament?.id ?? null, stageId: stageId === ALL_STAGES ? null : Number(stageId) });
      if (!result.ok) {
        setErrors({ [result.field]: t(`error.${result.error}`) });
        return;
      }
      setOpen(false);
      router.refresh();
      toast.success(t("success", { added: result.added, alreadyFollowed: result.alreadyFollowed, noTwitter: result.noTwitter, invalid: result.invalid }));
    });
  }

  const stageChoices = [{ value: ALL_STAGES, label: t("allStages") }, ...stageOptions.map((stage) => ({ value: String(stage.id), label: stage.name }))];

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Download />
        {t("button")}
      </Button>
      <AdminFormDialog
        open={open}
        onOpenChange={setOpen}
        title={t("title")}
        description={t("description")}
        submitLabel={isPending ? t("importing") : t("submit")}
        cancelLabel={t("cancel")}
        onSubmit={handleImport}
        pending={isPending}
        submitDisabled={!tournament || loadingStages}
      >
        <AdminField label={t("tournament")} htmlFor="rw-import-tournament" required error={errors.tournament}>
          <TournamentPicker
            id="rw-import-tournament"
            value={tournament}
            onChange={handleTournamentChange}
            placeholder={t("tournamentPlaceholder")}
            searchPlaceholder={t("tournamentSearch")}
            noResultsLabel={t("tournamentNoResults")}
            search={searchTournamentsForRosterWatch}
          />
        </AdminField>

        <AdminField label={t("stage")} htmlFor="rw-import-stage" required error={errors.stage}>
          <AdminSelectField
            id="rw-import-stage"
            invalid={!!errors.stage}
            value={stageId}
            options={stageChoices}
            loading={loadingStages}
            disabled={!tournament || loadingStages}
            onValueChange={(value) => setStageId(value || ALL_STAGES)}
          />
        </AdminField>
      </AdminFormDialog>
    </>
  );
}
