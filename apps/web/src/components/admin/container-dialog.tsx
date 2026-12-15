/**
 * GC-Stats - container-dialog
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
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { AdminInfoHint } from "@/components/admin/admin-info-hint";
import { RequiredMark } from "@/components/admin/required-mark";
import { StageStatusSelect } from "@/components/admin/stage-status-select";
import { TiebreakerOrder } from "@/components/admin/tiebreaker-order";
import { createContainer, updateContainer, moveContainerToSet, type ContainerFieldErrors, type ContainerInput } from "@/actions/admin-containers";
import {
  EMPTY_POINTS,
  POINTS_FIELDS,
  allowedTiebreakers,
  defaultTiebreakers,
  parseGroupConfig,
  usesStageScope,
  type PointsField,
} from "@/lib/bracket/config-types";
import type { AdminContainerRow } from "@/lib/admin-tournament-detail";
import type { StageStatus } from "@/lib/stage-status";
import { useGame } from "@/lib/use-game";
import { gameHasMaps, type GameSlug } from "@gc-stats/db/game";

type ContainerType = "bracket" | "group";
type GroupFormat = "swiss" | "round_robin";

// Select value standing for "no set", a container at the root of its stage
const ROOT_VALUE = "root";

export type SetOption = { id: number; label: string };

type FormState = {
  name: string;
  parentId: string;
  status: StageStatus;
  containerType: ContainerType;
  groupFormat: GroupFormat;
  qualifyAtWins: string;
  eliminateAtLosses: string;
  maxRounds: string;
  stageScope: boolean;
  tiebreakers: string[];
  sharedRanks: boolean;
  tiebreakerReset: boolean;
  byeWeight: string;
  pointsOn: boolean;
  points: Record<PointsField, string>;
};

// The bye weight only matters to these tiebreakers.
const usesBuchholz = (tiebreakers: string[]) => tiebreakers.includes("buchholz") || tiebreakers.includes("buchholz_median");

const pointsState = (values: Record<PointsField, number>) =>
  Object.fromEntries(POINTS_FIELDS.map((f) => [f, String(values[f])])) as Record<PointsField, string>;

function emptyState(game: GameSlug, parentId: number | null = null): FormState {
  return {
    name: "",
    parentId: parentId === null ? ROOT_VALUE : String(parentId),
    status: "pending",
    containerType: "bracket",
    groupFormat: "swiss",
    qualifyAtWins: "3",
    eliminateAtLosses: "3",
    maxRounds: "5",
    stageScope: false,
    tiebreakers: defaultTiebreakers(game),
    sharedRanks: false,
    tiebreakerReset: true,
    byeWeight: "1",
    pointsOn: false,
    points: pointsState(EMPTY_POINTS),
  };
}

function stateFromContainer(game: GameSlug, container: AdminContainerRow): FormState {
  const base = emptyState(game);
  base.name = container.name;
  base.parentId = container.parentId === null ? ROOT_VALUE : String(container.parentId);
  base.status = container.status;
  base.containerType = container.containerType === "group" ? "group" : "bracket";
  if (container.containerType !== "group") return base;

  const config = parseGroupConfig(container.config);
  base.groupFormat = config.type;
  base.stageScope = config.matchScope === "stage";
  if (config.type === "swiss") {
    base.qualifyAtWins = config.qualifyAtWins !== null ? String(config.qualifyAtWins) : "";
    base.eliminateAtLosses = config.eliminateAtLosses !== null ? String(config.eliminateAtLosses) : "";
    base.maxRounds = String(config.maxRounds);
    base.byeWeight = String(config.byeWeight);
  }
  const allowed: readonly string[] = allowedTiebreakers(game, config.type);
  base.tiebreakers = config.tiebreakers.filter((tiebreaker) => allowed.includes(tiebreaker));
  base.sharedRanks = config.sharedRanks;
  base.tiebreakerReset = config.tiebreakerReset;
  base.pointsOn = config.pointsConfig !== null;
  base.points = pointsState(config.pointsConfig ?? EMPTY_POINTS);
  return base;
}

export function ContainerDialog({
  stageId,
  container,
  sets = [],
  defaultParentId = null,
  open,
  onOpenChange,
}: {
  stageId: number;
  container?: AdminContainerRow | null;
  /** Sets of the stage a container can be put in. */
  sets?: SetOption[];
  /** Set preselected when adding a container. */
  defaultParentId?: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.stages");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<ContainerFieldErrors>({});
  const [form, setForm] = useState<FormState>(emptyState(game));

  useEffect(() => {
    if (open) {
      setForm(container ? stateFromContainer(game, container) : emptyState(game, defaultParentId));
      setFieldErrors({});
    }
  }, [open, container, defaultParentId, game]);

  // An existing group that has matches and isn't stage-scoped yet: its table would shrink to the pinned teams.
  const switchesToStageScope =
    form.stageScope && !!container && container.containerType === "group" && container.matchCount > 0 && !usesStageScope(container.config);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  function handleSubmit() {
    setFieldErrors({});
    // An empty value is sent as null so the server can say it is required
    const pointsConfig = form.pointsOn
      ? (Object.fromEntries(POINTS_FIELDS.map((f) => [f, form.points[f].trim() === "" ? null : Number(form.points[f])])) as Record<PointsField, number | null>)
      : null;
    const parentId = form.parentId === ROOT_VALUE ? null : Number(form.parentId);
    const showByeWeight = form.groupFormat === "swiss" && usesBuchholz(form.tiebreakers);
    const input: ContainerInput =
      form.containerType === "bracket"
        ? { name: form.name, status: form.status, containerType: "bracket", parentId }
        : {
            name: form.name,
            status: form.status,
            containerType: "group",
            parentId,
            groupFormat: form.groupFormat,
            matchScope: form.groupFormat === "round_robin" && form.stageScope ? "stage" : "container",
            qualifyAtWins: form.groupFormat === "swiss" && form.qualifyAtWins.trim() !== "" ? Number(form.qualifyAtWins) : null,
            eliminateAtLosses: form.groupFormat === "swiss" && form.eliminateAtLosses.trim() !== "" ? Number(form.eliminateAtLosses) : null,
            maxRounds: form.groupFormat === "swiss" ? Number(form.maxRounds) : null,
            tiebreakers: form.tiebreakers,
            sharedRanks: form.sharedRanks,
            tiebreakerReset: form.tiebreakerReset,
            // An empty value is sent as null so the server can say it is invalid
            ...(showByeWeight ? { byeWeight: form.byeWeight.trim() === "" ? null : Number(form.byeWeight) } : {}),
            pointsConfig,
          };
    startTransition(async () => {
      const result = container ? await updateContainer(game, container.id, stageId, input) : await createContainer(game, stageId, input);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      if (container && parentId !== container.parentId) {
        const moved = await moveContainerToSet(game, container.id, stageId, parentId);
        if (!moved.ok) {
          setFieldErrors({ parentId: moved.error === "parentInvalid" ? "parentInvalid" : "invalid" });
          return;
        }
      }
      onOpenChange(false);
      router.refresh();
      toast.success(container ? t("containerUpdateSuccess") : t("containerAddSuccess"));
    });
  }

  const err = (field: keyof ContainerFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}`) : undefined);

  return (
    <AdminFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={container ? t("containerEditTitle") : t("containerAddTitle")}
      description={container ? t("containerEditDescription") : t("containerAddDescription")}
      submitLabel={isPending ? t("saving") : t("save")}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
      size="lg"
    >
      <AdminField label={t("fieldContainerName")} htmlFor="ctr-name" required error={err("name")}>
        <Input id="ctr-name" value={form.name} onChange={(e) => set("name", e.target.value)} aria-invalid={!!fieldErrors.name} />
      </AdminField>

      {sets.length > 0 && (
        <AdminField label={t("fieldParentSet")} htmlFor="ctr-parent" error={err("parentId")} hint={t("fieldParentSetHint")}>
          <AdminSelectField
            id="ctr-parent"
            value={form.parentId}
            options={[{ value: ROOT_VALUE, label: t("parentSetNone") }, ...sets.map((s) => ({ value: String(s.id), label: s.label }))]}
            onValueChange={(v) => v && set("parentId", v)}
            invalid={!!fieldErrors.parentId}
          />
        </AdminField>
      )}

      <AdminField label={t("fieldStatus")} htmlFor="ctr-status" required error={err("status")} hint={t("fieldStatusHint")}>
        <StageStatusSelect id="ctr-status" value={form.status} onChange={(status) => set("status", status)} invalid={!!fieldErrors.status} />
      </AdminField>

      <AdminField label={t("fieldContainerType")} htmlFor="ctr-type" required hint={container ? t("fieldContainerTypeChangeHint") : undefined}>
        <AdminSelectField
          id="ctr-type"
          searchable={false}
          value={form.containerType}
          options={[
            { value: "bracket", label: t("containerTypeBracket") },
            { value: "group", label: t("containerTypeGroup") },
          ]}
          onValueChange={(v) => v && set("containerType", v as ContainerType)}
        />
      </AdminField>

      {form.containerType === "group" && (
        <>
          <AdminField label={t("fieldGroupFormat")} htmlFor="ctr-group-format" required>
            <AdminSelectField
              id="ctr-group-format"
              searchable={false}
              value={form.groupFormat}
              options={[
                { value: "swiss", label: t("groupFormatSwiss") },
                { value: "round_robin", label: t("groupFormatRoundRobin") },
              ]}
              onValueChange={(v) =>
                v && setForm((prev) => (prev.groupFormat === v ? prev : { ...prev, groupFormat: v as GroupFormat, tiebreakers: defaultTiebreakers(game) }))
              }
            />
          </AdminField>

          {form.groupFormat === "swiss" && (
            <div className="grid grid-cols-3 gap-4">
              <AdminField label={t("fieldQualifyAtWins")} htmlFor="ctr-qualify" error={err("qualifyAtWins")} hint={t("fieldQualifyAtWinsHint")}>
                <Input
                  id="ctr-qualify"
                  type="number"
                  min={1}
                  value={form.qualifyAtWins}
                  onChange={(e) => set("qualifyAtWins", e.target.value)}
                  aria-invalid={!!fieldErrors.qualifyAtWins}
                />
              </AdminField>
              <AdminField label={t("fieldEliminateAtLosses")} htmlFor="ctr-eliminate" error={err("eliminateAtLosses")} hint={t("fieldEliminateAtLossesHint")}>
                <Input
                  id="ctr-eliminate"
                  type="number"
                  min={1}
                  value={form.eliminateAtLosses}
                  onChange={(e) => set("eliminateAtLosses", e.target.value)}
                  aria-invalid={!!fieldErrors.eliminateAtLosses}
                />
              </AdminField>
              <AdminField label={t("fieldMaxRounds")} htmlFor="ctr-max-rounds" required error={err("maxRounds")}>
                <Input
                  id="ctr-max-rounds"
                  type="number"
                  min={1}
                  value={form.maxRounds}
                  onChange={(e) => set("maxRounds", e.target.value)}
                  aria-invalid={!!fieldErrors.maxRounds}
                />
              </AdminField>
            </div>
          )}

          {form.groupFormat === "round_robin" && (
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-1.5">
                <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
                  <Checkbox checked={form.stageScope} onCheckedChange={(checked) => set("stageScope", checked === true)} />
                  {t("fieldMatchScope")}
                </label>
                <AdminInfoHint>{t("fieldMatchScopeHint")}</AdminInfoHint>
              </div>
              {form.stageScope && container && container.groupEntryEntrantIds.length === 0 && (
                <p className="text-xs text-destructive">{t("matchScopeNoTeams")}</p>
              )}
              {switchesToStageScope && <p className="text-xs text-destructive">{t("matchScopeSwitchWarning")}</p>}
            </div>
          )}

          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-medium">
                {t("tiebreakerOrder.title")}
                <RequiredMark />
              </p>
              <AdminInfoHint>{t("tiebreakerOrder.hint")}</AdminInfoHint>
            </div>
            <TiebreakerOrder
              value={form.tiebreakers}
              options={allowedTiebreakers(game, form.groupFormat)}
              pointsFirst={form.pointsOn}
              onChange={(next) => set("tiebreakers", next)}
            />
            {fieldErrors.tiebreakers && (
              <p role="alert" className="text-sm text-destructive">
                {err("tiebreakers")}
              </p>
            )}
            <div className="mt-1 flex items-center gap-1.5">
              <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
                <Checkbox checked={form.tiebreakerReset} onCheckedChange={(checked) => set("tiebreakerReset", checked === true)} />
                {t("fieldTiebreakerReset")}
              </label>
              <AdminInfoHint>{t("fieldTiebreakerResetHint")}</AdminInfoHint>
            </div>
            {fieldErrors.tiebreakerReset && (
              <p role="alert" className="text-sm text-destructive">
                {err("tiebreakerReset")}
              </p>
            )}
            <div className="flex items-center gap-1.5">
              <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
                <Checkbox checked={form.sharedRanks} onCheckedChange={(checked) => set("sharedRanks", checked === true)} />
                {t("fieldSharedRanks")}
              </label>
              <AdminInfoHint>{t("fieldSharedRanksHint")}</AdminInfoHint>
            </div>
          </div>

          {form.groupFormat === "swiss" && usesBuchholz(form.tiebreakers) && (
            <AdminField label={t("fieldByeWeight")} htmlFor="ctr-bye-weight" required error={err("byeWeight")} hint={t("fieldByeWeightHint")}>
              <Input
                id="ctr-bye-weight"
                type="number"
                min={0}
                max={1}
                step="any"
                value={form.byeWeight}
                onChange={(e) => set("byeWeight", e.target.value)}
                aria-invalid={!!fieldErrors.byeWeight}
              />
            </AdminField>
          )}

          <div className="flex flex-col gap-3 rounded-md border p-3">
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-medium">{t("pointsConfig.title")}</p>
              <AdminInfoHint>{t(gameHasMaps(game) ? "pointsConfig.hint" : "pointsConfig.hintGames")}</AdminInfoHint>
            </div>
            <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
              <Checkbox checked={form.pointsOn} onCheckedChange={(checked) => set("pointsOn", checked === true)} />
              {t("pointsConfig.enable")}
            </label>
            {form.pointsOn && (
              <div className="grid gap-3 sm:grid-cols-2">
                {(["match", "map", "round", "forfeit"] as const)
                  .filter((scope) => scope !== "round" || gameHasMaps(game))
                  .map((scope) => (
                    <div key={scope} className="flex flex-col gap-2 rounded-md border p-2.5">
                      <p className="text-xs font-semibold text-muted-foreground">
                        {t(`pointsConfig.scopes.${scope === "map" && !gameHasMaps(game) ? "game" : scope}`)}
                      </p>
                      <div className="flex gap-2">
                        {(["Win", "Loss"] as const).map((side) => {
                          const field = `${scope}${side}` as PointsField;
                          return (
                            <AdminField
                              key={field}
                              className="flex-1"
                              label={t(side === "Win" ? "pointsConfig.win" : "pointsConfig.loss")}
                              htmlFor={`ctr-points-${field}`}
                              required
                              error={err(`points.${field}`)}
                            >
                              <Input
                                id={`ctr-points-${field}`}
                                type="number"
                                step={1}
                                value={form.points[field]}
                                onChange={(e) => setForm((prev) => ({ ...prev, points: { ...prev.points, [field]: e.target.value } }))}
                                aria-invalid={!!fieldErrors[`points.${field}`]}
                              />
                            </AdminField>
                          );
                        })}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </>
      )}
    </AdminFormDialog>
  );
}
