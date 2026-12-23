/**
 * GC-Stats - match-veto-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { saveMatchVeto, type VetoRowInput } from "@/actions/admin-matches";
import { MapPicker } from "@/components/admin/map-picker";
import type { AdminMatchDetail, AdminVetoRow } from "@/lib/admin-matches";
import { useGame } from "@/lib/use-game";

const NONE = "none";
const VETO_SLOTS = 7;
type ActionType = "none" | "ban" | "pick" | "decider";
type Side = "none" | "atk" | "def";

type RowState = { entrantId: string; mapName: string; type: ActionType; side: Side; sidePickedBy: string };

function emptyRow(): RowState {
  return { entrantId: NONE, mapName: NONE, type: "none", side: "none", sidePickedBy: NONE };
}

// Default veto sequence of each format, only applied when no veto rows exist yet.
function defaultTypesForBestOf(bestOf: number): ActionType[] {
  if (bestOf <= 1) return ["ban", "ban", "ban", "ban", "ban", "ban", "decider"];
  if (bestOf === 3) return ["ban", "ban", "pick", "pick", "ban", "ban", "decider"];
  return ["ban", "ban", "pick", "pick", "pick", "pick", "decider"];
}

function buildInitialRows(initial: AdminVetoRow[], bestOf: number): RowState[] {
  if (initial.length > 0) {
    const rows = initial.map((v): RowState => ({
      entrantId: String(v.entrantId),
      mapName: v.mapName,
      type: v.type,
      side: v.side ?? "none",
      sidePickedBy: v.sidePickedByEntrantId !== null ? String(v.sidePickedByEntrantId) : NONE,
    }));
    while (rows.length < VETO_SLOTS) rows.push(emptyRow());
    return rows.slice(0, VETO_SLOTS);
  }
  return defaultTypesForBestOf(bestOf).map((type) => ({ ...emptyRow(), type }));
}

export function MatchVetoPanel({
  match,
  entrants,
  initialVetos,
  canManage,
}: {
  match: AdminMatchDetail;
  entrants: { id: number; displayName: string }[];
  initialVetos: AdminVetoRow[];
  canManage: boolean;
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.matches.veto");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<RowState[]>(() => buildInitialRows(initialVetos, match.bestOf));
  const [firstTeam, setFirstTeam] = useState<string>(match.entrantAId !== null ? String(match.entrantAId) : NONE);

  const canEditVeto = match.entrantAId !== null && match.entrantBId !== null;
  const otherTeam =
    match.entrantAId !== null && match.entrantBId !== null
      ? String(match.entrantAId) === firstTeam
        ? String(match.entrantBId)
        : String(match.entrantAId)
      : NONE;

  const entrantOptions = useMemo(() => {
    if (match.entrantAId === null || match.entrantBId === null) return [];
    const nameFor = (id: number) => entrants.find((e) => e.id === id)?.displayName ?? `#${id}`;
    return [
      { id: match.entrantAId, label: nameFor(match.entrantAId) },
      { id: match.entrantBId, label: nameFor(match.entrantBId) },
    ];
  }, [match.entrantAId, match.entrantBId, entrants]);

  function updateRow(index: number, patch: Partial<RowState>) {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== index) return row;
        const next = { ...row, ...patch };
        if (next.type === "ban") {
          next.side = "none";
          next.sidePickedBy = NONE;
        }
        if ("entrantId" in patch || "type" in patch) next.sidePickedBy = autoSidePicker(next);
        return next;
      }),
    );
  }

  function autoSidePicker(row: RowState): string {
    if (row.entrantId === NONE) return row.sidePickedBy;
    if (row.type === "pick") return row.entrantId === String(match.entrantAId) ? String(match.entrantBId) : String(match.entrantAId);
    if (row.type === "decider") return row.entrantId;
    return row.sidePickedBy;
  }

  function applyFirstTeam() {
    if (firstTeam === NONE) return;
    setRows((prev) =>
      prev.map((row, i) => {
        const next = { ...row, entrantId: i % 2 === 0 ? firstTeam : otherTeam };
        return { ...next, sidePickedBy: autoSidePicker(next) };
      }),
    );
  }

  function handleSave() {
    setError(null);
    const submitRows: VetoRowInput[] = [];
    for (const row of rows) {
      if (row.type === "none" || row.entrantId === NONE || row.mapName === NONE) continue;
      submitRows.push({
        entrantId: Number(row.entrantId),
        mapName: row.mapName,
        type: row.type,
        side: row.type === "ban" ? null : row.side === "none" ? null : row.side,
        sidePickedByEntrantId: row.type === "ban" ? null : row.sidePickedBy === NONE ? null : Number(row.sidePickedBy),
      });
    }
    startTransition(async () => {
      const result = await saveMatchVeto(game, match.id, submitRows);
      if (!result.ok) {
        setError(t(`error.${result.fieldErrors.rows}`));
        return;
      }
      router.refresh();
      toast.success(t("saveSuccess"));
    });
  }

  const typeOptions = (["none", "ban", "pick", "decider"] as const).map((v) => ({
    value: v,
    label: t(`type${v === "none" ? "None" : v === "ban" ? "Ban" : v === "pick" ? "Pick" : "Decider"}`),
  }));
  const sideOptions = (["none", "atk", "def"] as const).map((v) => ({ value: v, label: t(`side${v === "none" ? "None" : v === "atk" ? "Atk" : "Def"}`) }));
  const teamOptions = [{ value: NONE, label: t("teamNone") }, ...entrantOptions.map((e) => ({ value: String(e.id), label: e.label }))];

  if (!canEditVeto) {
    return (
      <AdminSectionCard title={t("heading")}>
        <p className="text-sm text-muted-foreground">{t("needsBothEntrants")}</p>
      </AdminSectionCard>
    );
  }

  return (
    <AdminSectionCard title={t("heading")} description={t("description")} contentClassName="flex flex-col gap-4">
      {canManage && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">{t("firstTeamLabel")}</span>
            <AdminSelectField
              aria-label={t("firstTeamLabel")}
              searchable={false}
              className="w-48"
              value={firstTeam}
              options={entrantOptions.map((e) => ({ value: String(e.id), label: e.label }))}
              onValueChange={setFirstTeam}
            />
          </div>
          <Button type="button" variant="outline" onClick={applyFirstTeam}>
            {t("applyFirstTeamButton")}
          </Button>
        </div>
      )}

      {/* One card per veto slot, grouped [label | team | map | type | side | side picker]. */}
      <div className="flex flex-col gap-3">
        {rows.map((row, index) => {
          const sideDisabled = row.type === "ban" || row.type === "none" || !canManage;
          const bo1DeciderLocked = match.bestOf === 1 && row.type === "decider";
          return (
            <div key={index} className="rounded-xl border border-border/60 bg-muted/20 p-3">
              <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-[80px_1fr_1fr_1fr_1fr_1fr]">
                <span className="text-xs font-bold tracking-tight uppercase">
                  {t("mapLabel")} {index + 1}
                </span>

                <AdminSelectField
                  aria-label={t("columnTeam")}
                  searchable={false}
                  className="w-full"
                  value={row.entrantId}
                  options={teamOptions}
                  onValueChange={(v) => updateRow(index, { entrantId: v })}
                  disabled={!canManage}
                />

                <MapPicker
                  value={row.mapName === NONE ? null : row.mapName}
                  onChange={(m) => updateRow(index, { mapName: m })}
                  excludedMaps={rows.filter((_, i) => i !== index).map((r) => r.mapName)}
                  placeholder={t("mapNone")}
                  clearLabel={t("mapNone")}
                  unknownLabel={t("mapUnknown")}
                  searchPlaceholder={t("mapSearchPlaceholder")}
                  noResultsLabel={t("mapNoResults")}
                  disabled={!canManage}
                />

                <AdminSelectField
                  aria-label={t("columnType")}
                  searchable={false}
                  className="w-full"
                  value={row.type}
                  options={typeOptions}
                  onValueChange={(v) => updateRow(index, { type: v as ActionType })}
                  disabled={!canManage}
                />

                <AdminSelectField
                  aria-label={t("columnSide")}
                  searchable={false}
                  className="w-full"
                  value={row.side}
                  options={sideOptions}
                  onValueChange={(v) => updateRow(index, { side: v as Side })}
                  disabled={sideDisabled}
                />

                <AdminSelectField
                  aria-label={t("columnSidePickedBy")}
                  searchable={false}
                  className="w-full"
                  value={bo1DeciderLocked ? row.entrantId : row.sidePickedBy}
                  options={teamOptions}
                  onValueChange={(v) => updateRow(index, { sidePickedBy: v })}
                  disabled={sideDisabled || bo1DeciderLocked}
                />
              </div>
            </div>
          );
        })}
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {canManage && (
        <div>
          <Button onClick={handleSave} disabled={isPending}>
            {isPending && <Spinner />}
            {isPending ? t("saving") : t("saveButton")}
          </Button>
        </div>
      )}
    </AdminSectionCard>
  );
}
