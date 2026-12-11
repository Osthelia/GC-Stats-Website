/**
 * GC-Stats - qualification-rules-panel
 *
 * The rules list with its form on top. The form stays in place and the list is refetched after each change, so rules
 * can be added one after the other without the page reloading.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2Icon, PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FormField } from "@/components/admin/form-field";
import { SearchablePicker, type SearchablePickerOption } from "@/components/admin/searchable-picker";
import { QualificationDestinationFields } from "@/components/admin/qualification-destination-fields";
import {
  createQualificationRule,
  deleteQualificationRule,
  listQualificationRules,
  updateQualificationRule,
  type QualificationRuleFieldErrors,
} from "@/actions/admin-bracket-qualifications";
import type { AdminQualificationRule } from "@/lib/admin-bracket-qualifications";
import type { AdminContainerOption } from "@/lib/admin-tournament-detail";
import type { AdminMatchListRow } from "@/lib/admin-matches";
import { EMPTY_QUALIFICATION_FORM, qualificationFormFromRule, qualificationFormInput, type QualificationRuleFormState } from "@/lib/qualification-rule-form";
import { useGame } from "@/lib/use-game";

function sourceLabel(rule: AdminQualificationRule, t: ReturnType<typeof useTranslations>): string {
  if (rule.source.kind === "rank") {
    return rule.source.rankFrom === rule.source.rankTo
      ? t("sourceRankSingle", { from: rule.source.rankFrom, container: rule.source.containerName, stage: rule.source.stageName })
      : t("sourceRank", { from: `${rule.source.rankFrom}-${rule.source.rankTo}`, container: rule.source.containerName, stage: rule.source.stageName });
  }
  const label = rule.source.label ?? t("matchLabelFallback", { round: rule.source.round });
  return rule.source.outcome === "winner"
    ? t("sourceMatchWinner", { label, container: rule.source.containerName, stage: rule.source.stageName })
    : t("sourceMatchLoser", { label, container: rule.source.containerName, stage: rule.source.stageName });
}

function destinationLabel(rule: AdminQualificationRule, t: ReturnType<typeof useTranslations>): string {
  if (rule.destination.kind === "container") {
    const tournament = `${rule.destination.tournamentName} #${rule.destination.tournamentId}`;
    if (rule.destination.containerName === null) return t("destinationTournament", { tournament });
    return t("destinationContainer", {
      container: rule.destination.containerName,
      stage: rule.destination.stageName ?? "",
      tournament,
    });
  }
  return t("destinationPlacement", { placement: rule.destination.placement, label: rule.destination.placementLabel });
}

export function QualificationRulesPanel({
  tournament,
  rules: initialRules,
  groupContainers,
  matches,
  canManage,
}: {
  tournament: { id: number; name: string };
  rules: AdminQualificationRule[];
  groupContainers: AdminContainerOption[];
  matches: AdminMatchListRow[];
  canManage: boolean;
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.qualifications");
  const [isPending, startTransition] = useTransition();
  const [rules, setRules] = useState(initialRules);
  // A new rule advances inside this tournament unless another one is picked.
  const emptyForm: QualificationRuleFormState = {
    ...EMPTY_QUALIFICATION_FORM,
    destination: { ...EMPTY_QUALIFICATION_FORM.destination, destinationTournament: tournament },
  };
  const [form, setForm] = useState<QualificationRuleFormState>(emptyForm);
  const [errors, setErrors] = useState<QualificationRuleFieldErrors>({});
  const [editingId, setEditingId] = useState<number | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  useEffect(() => setRules(initialRules), [initialRules]);

  const sourceOptions: SearchablePickerOption[] = [
    ...groupContainers.map((c) => ({ id: `group:${c.id}`, label: t("bulk.groupOption", { container: c.name, stage: c.stageName }) })),
    ...matches.map((m) => ({
      id: `match:${m.id}`,
      label: t("matchOption", {
        label: m.label ?? t("matchLabelFallback", { round: m.round }),
        a: m.entrantAName ?? "TBD",
        b: m.entrantBName ?? "TBD",
        container: m.containerName,
        stage: m.stageName,
      }),
    })),
  ];
  const isGroup = form.source?.startsWith("group:") ?? false;
  const isMatch = form.source?.startsWith("match:") ?? false;
  const err = (field: keyof QualificationRuleFieldErrors) => (errors[field] ? t(`error.${errors[field]}` as "error.required") : undefined);
  const sourceError = err("sourceContainerId") ?? err("sourceMatchId");

  const patchForm = (patch: Partial<QualificationRuleFormState>) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setErrors({});
  };

  async function refreshRules() {
    setRules(await listQualificationRules(game, tournament.id));
  }

  function startEdit(rule: AdminQualificationRule) {
    setEditingId(rule.id);
    setForm(qualificationFormFromRule(rule));
    setErrors({});
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function stopEdit() {
    setEditingId(null);
    setForm(emptyForm);
    setErrors({});
  }

  function handleSubmit() {
    startTransition(async () => {
      const input = qualificationFormInput(form);
      const result = editingId === null ? await createQualificationRule(game, input) : await updateQualificationRule(game, editingId, input);
      if (!result.ok) {
        setErrors(result.fieldErrors);
        toast.error(t("error.formInvalid"));
        return;
      }
      await refreshRules();
      toast.success(editingId === null ? t("addSuccess") : t("saveSuccess"));
      // Adding keeps the destination, so a series of rules toward the same place is quick to enter.
      if (editingId === null) setForm((prev) => ({ ...emptyForm, destination: prev.destination }));
      else stopEdit();
      setErrors({});
    });
  }

  function handleDelete(rule: AdminQualificationRule) {
    if (!window.confirm(t("deleteConfirm"))) return;
    startTransition(async () => {
      const result = await deleteQualificationRule(game, rule.id);
      if (!result.ok) {
        toast.error(t(`error.${result.error}` as "error.notFound"));
        return;
      }
      if (editingId === rule.id) stopEdit();
      await refreshRules();
      toast.success(t("deleteSuccess"));
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h2 className="text-lg font-semibold">{t("heading")}</h2>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>

      {canManage && (
        <div ref={formRef} className="flex flex-col gap-4 rounded-lg border p-4">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {editingId === null ? t("formTitleCreate") : t("formTitleEdit")}
          </h3>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-start">
            <div className="flex flex-col gap-3">
              <FormField label={t("sectionSource")} htmlFor="qr-source" required error={sourceError}>
                <SearchablePicker
                  id="qr-source"
                  value={form.source}
                  options={sourceOptions}
                  onChange={(source) => patchForm({ source, outcome: null })}
                  placeholder={t("bulk.sourcePlaceholder")}
                  noneLabel={t("bulk.sourcePlaceholder")}
                  searchPlaceholder={t("bulk.sourceSearch")}
                  noResultsLabel={t("noResultsLabel")}
                  invalid={!!sourceError}
                />
              </FormField>

              {isMatch && (
                <FormField label={t("fieldOutcome")} htmlFor="qr-outcome-winner" required error={err("outcome")}>
                  <div className="grid grid-cols-2 gap-2" role="group" aria-label={t("fieldOutcome")}>
                    {(["winner", "loser"] as const).map((outcome) => (
                      <Button
                        key={outcome}
                        id={`qr-outcome-${outcome}`}
                        type="button"
                        variant={form.outcome === outcome ? "default" : "outline"}
                        aria-pressed={form.outcome === outcome}
                        onClick={() => patchForm({ outcome })}
                      >
                        {t(outcome === "winner" ? "outcomeWinner" : "outcomeLoser")}
                      </Button>
                    ))}
                  </div>
                </FormField>
              )}

              {isGroup && (
                <div className="grid grid-cols-2 gap-4">
                  <FormField label={t("fieldRankFrom")} htmlFor="qr-rank-from" required error={err("rankFrom")}>
                    <Input
                      id="qr-rank-from"
                      type="number"
                      min={1}
                      value={form.rankFrom}
                      onChange={(e) => patchForm({ rankFrom: e.target.value })}
                      aria-invalid={!!errors.rankFrom}
                    />
                  </FormField>
                  <FormField label={t("fieldRankTo")} htmlFor="qr-rank-to" required error={err("rankTo")}>
                    <Input
                      id="qr-rank-to"
                      type="number"
                      min={1}
                      value={form.rankTo}
                      onChange={(e) => patchForm({ rankTo: e.target.value })}
                      aria-invalid={!!errors.rankTo}
                    />
                  </FormField>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-3">
              <QualificationDestinationFields
                idPrefix="qr"
                value={form.destination}
                errors={errors}
                onChange={(patch) => {
                  setForm((prev) => ({ ...prev, destination: { ...prev.destination, ...patch } }));
                  setErrors({});
                }}
              />
            </div>
          </div>

          {errors.general && (
            <p role="alert" className="text-sm text-destructive">
              {err("general")}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={handleSubmit} disabled={isPending}>
              {isPending ? <Loader2Icon className="animate-spin" /> : editingId === null && <PlusIcon />}
              {isPending ? t("saving") : editingId === null ? t("addButton") : t("save")}
            </Button>
            {editingId !== null && (
              <Button size="sm" variant="outline" onClick={stopEdit} disabled={isPending}>
                {t("cancel")}
              </Button>
            )}
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("columnSource")}</TableHead>
              <TableHead>{t("columnDestination")}</TableHead>
              <TableHead>{t("columnResult")}</TableHead>
              <TableHead className="text-right" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rules.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">
                  {t("listEmpty")}
                </TableCell>
              </TableRow>
            )}
            {rules.map((rule) => (
              <TableRow key={rule.id} data-state={editingId === rule.id ? "selected" : undefined}>
                <TableCell className="text-sm">{sourceLabel(rule, t)}</TableCell>
                <TableCell className="text-sm">{destinationLabel(rule, t)}</TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {rule.results.length > 0 ? rule.results.map((r) => r.entrantName).join(", ") : t("resultPending")}
                </TableCell>
                <TableCell className="text-right">
                  {canManage && (
                    <div className="flex justify-end gap-3">
                      <button
                        type="button"
                        className="text-sm text-primary transition-opacity hover:underline active:opacity-60 disabled:opacity-50"
                        disabled={isPending}
                        onClick={() => startEdit(rule)}
                      >
                        {t("editButton")}
                      </button>
                      <button
                        type="button"
                        className="text-sm text-destructive transition-opacity hover:underline active:opacity-60 disabled:opacity-50"
                        disabled={isPending}
                        onClick={() => handleDelete(rule)}
                      >
                        {t("deleteButton")}
                      </button>
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
