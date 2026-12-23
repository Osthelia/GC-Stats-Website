/**
 * GC-Stats - entrant-dialog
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
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { SwitchRow } from "@/components/admin/switch-row";
import { TeamPicker } from "@/components/admin/team-picker";
import { TournamentPicker } from "@/components/admin/tournament-picker";
import { addEntrant, updateEntrant, type EntrantFieldErrors, type EntrantInput } from "@/actions/admin-tournament-entrants";
import { QUALIFICATION_MODES, type QualificationMode } from "@/lib/entrant-qualification-source";
import type { AdminEntrantRow } from "@/lib/admin-tournament-detail";
import { useGame } from "@/lib/use-game";

type FormState = {
  kind: "team" | "placeholder";
  team: { id: number; name: string } | null;
  displayName: string;
  seed: string;
  qualificationMode: QualificationMode;
  qualificationTournament: { id: number; name: string } | null;
  qualificationPointTypeId: string;
  disqualified: boolean;
};

function emptyState(): FormState {
  return {
    kind: "team",
    team: null,
    displayName: "",
    seed: "",
    qualificationMode: "auto",
    qualificationTournament: null,
    qualificationPointTypeId: "",
    disqualified: false,
  };
}

function modeFromEntrant(entrant: AdminEntrantRow): QualificationMode {
  if (!entrant.qualificationSourceManual) return "auto";
  return QUALIFICATION_MODES.find((m) => m === entrant.qualificationSourceType) ?? "none";
}

function stateFromEntrant(entrant: AdminEntrantRow): FormState {
  return {
    kind: entrant.kind === "team" ? "team" : "placeholder",
    team: entrant.teamId ? { id: entrant.teamId, name: entrant.displayName } : null,
    displayName: entrant.displayName,
    seed: entrant.seed !== null ? String(entrant.seed) : "",
    qualificationMode: modeFromEntrant(entrant),
    qualificationTournament:
      entrant.qualificationSourceManual && entrant.qualificationSourceTournamentId !== null && entrant.qualificationSource?.tournamentName
        ? { id: entrant.qualificationSourceTournamentId, name: entrant.qualificationSource.tournamentName }
        : null,
    qualificationPointTypeId: entrant.qualificationSourcePointTypeId !== null ? String(entrant.qualificationSourcePointTypeId) : "",
    disqualified: entrant.disqualified,
  };
}

export function EntrantDialog({
  tournamentId,
  pointTypeOptions,
  entrant,
  open,
  onOpenChange,
}: {
  tournamentId: number;
  pointTypeOptions: { id: number; name: string }[];
  entrant: AdminEntrantRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.entrants");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<EntrantFieldErrors>({});
  const [form, setForm] = useState<FormState>(emptyState());

  useEffect(() => {
    if (open) {
      setForm(entrant ? stateFromEntrant(entrant) : emptyState());
      setFieldErrors({});
    }
  }, [open, entrant]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  function handleSubmit() {
    setFieldErrors({});
    const input: EntrantInput = {
      kind: form.kind,
      teamId: form.kind === "team" ? (form.team?.id ?? null) : null,
      displayName: form.kind === "team" ? (form.team?.name ?? "") : form.displayName,
      seed: form.seed.trim() === "" ? null : Number(form.seed),
      qualificationMode: form.qualificationMode,
      qualificationTournamentId: form.qualificationMode === "tournament" ? (form.qualificationTournament?.id ?? null) : null,
      qualificationPointTypeId: form.qualificationMode === "points" && form.qualificationPointTypeId ? Number(form.qualificationPointTypeId) : null,
      // Only an existing entrant can be disqualified.
      ...(entrant ? { disqualified: form.disqualified } : {}),
    };
    startTransition(async () => {
      const result = entrant ? await updateEntrant(game, entrant.id, tournamentId, input) : await addEntrant(game, tournamentId, input);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      onOpenChange(false);
      router.refresh();
      toast.success(entrant ? t("updateSuccess") : t("addSuccess"));
    });
  }

  const err = (field: keyof EntrantFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}`) : undefined);

  const kindOptions = [
    { value: "team", label: t("kindTeam") },
    { value: "placeholder", label: t("kindPlaceholder") },
  ];

  return (
    <AdminFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={entrant ? t("editTitle") : t("addTitle")}
      description={entrant ? t("editDescription") : t("addDescription")}
      submitLabel={isPending ? t("saving") : t("save")}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
    >
      <AdminField label={t("fieldKind")} htmlFor="en-kind" required error={err("kind")}>
        <AdminSelectField
          id="en-kind"
          searchable={false}
          value={form.kind}
          options={kindOptions}
          onValueChange={(v) => v && set("kind", v as "team" | "placeholder")}
        />
      </AdminField>

      {form.kind === "team" ? (
        <AdminField label={t("fieldTeam")} htmlFor="en-team" required error={err("teamId")}>
          <TeamPicker
            id="en-team"
            invalid={!!fieldErrors.teamId}
            value={form.team}
            onChange={(team) => set("team", team)}
            placeholder={t("fieldTeamPlaceholder")}
            searchPlaceholder={t("fieldTeamSearchPlaceholder")}
            noResultsLabel={t("fieldTeamNoResults")}
          />
        </AdminField>
      ) : (
        <AdminField label={t("fieldDisplayName")} htmlFor="en-display-name" required error={err("displayName")}>
          <Input id="en-display-name" value={form.displayName} onChange={(e) => set("displayName", e.target.value)} aria-invalid={!!fieldErrors.displayName} />
        </AdminField>
      )}

      <AdminField label={t("fieldSeed")} htmlFor="en-seed" error={err("seed")} hint={t("fieldSeedHint")}>
        <Input id="en-seed" type="number" min={1} value={form.seed} onChange={(e) => set("seed", e.target.value)} aria-invalid={!!fieldErrors.seed} />
      </AdminField>

      <AdminField label={t("fieldQualification")} htmlFor="en-qualification" required error={err("qualificationMode")} hint={t("fieldQualificationHint")}>
        <AdminSelectField
          id="en-qualification"
          searchable={false}
          invalid={!!fieldErrors.qualificationMode}
          value={form.qualificationMode}
          options={QUALIFICATION_MODES.map((m) => ({ value: m, label: t(`qualificationMode.${m}`) }))}
          onValueChange={(v) => v && set("qualificationMode", v as QualificationMode)}
        />
      </AdminField>

      {form.qualificationMode === "tournament" && (
        <AdminField label={t("fieldQualificationTournament")} htmlFor="en-qualification-tournament" required error={err("qualificationTournamentId")}>
          <TournamentPicker
            id="en-qualification-tournament"
            invalid={!!fieldErrors.qualificationTournamentId}
            value={form.qualificationTournament}
            onChange={(tournament) => set("qualificationTournament", tournament)}
            placeholder={t("fieldQualificationTournamentPlaceholder")}
            searchPlaceholder={t("fieldQualificationTournamentSearch")}
            noResultsLabel={t("fieldQualificationTournamentNoResults")}
          />
        </AdminField>
      )}

      {form.qualificationMode === "points" && (
        <AdminField label={t("fieldQualificationPointType")} htmlFor="en-qualification-point-type" required error={err("qualificationPointTypeId")}>
          <AdminSelectField
            id="en-qualification-point-type"
            invalid={!!fieldErrors.qualificationPointTypeId}
            value={form.qualificationPointTypeId}
            options={pointTypeOptions.map((p) => ({ value: String(p.id), label: p.name }))}
            onValueChange={(v) => set("qualificationPointTypeId", v ?? "")}
            labels={{ placeholder: t("fieldQualificationPointTypePlaceholder") }}
          />
        </AdminField>
      )}

      {entrant && (
        <SwitchRow
          id="en-disqualified"
          label={t("fieldDisqualified")}
          description={t("disqualifiedHint")}
          checked={form.disqualified}
          onChange={(v) => set("disqualified", v)}
          disabled={isPending}
        />
      )}
    </AdminFormDialog>
  );
}
