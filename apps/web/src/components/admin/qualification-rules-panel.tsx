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

import { useEffect, useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2Icon, PencilIcon, PlusIcon, Trash2Icon, WandSparklesIcon } from "lucide-react";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@osthelia/dashboard-ui/components/dialog";
import { DataTable, type ColumnDef } from "@osthelia/dashboard-ui/components/data-table";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { AdminField } from "@/components/admin/admin-field";
import { AdminSelectField, type AdminSelectOption } from "@/components/admin/admin-select-field";
import { AutomaticRulesDialog } from "@/components/admin/automatic-rules-dialog";
import { QualificationColorField } from "@/components/admin/qualification-color-field";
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
import { placementLabel, type PlacementTranslator } from "@/lib/placement";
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

function destinationLabel(rule: AdminQualificationRule, t: ReturnType<typeof useTranslations>, tPlacement: PlacementTranslator): string {
  if (rule.destination.kind === "container") {
    const tournament = `${rule.destination.tournamentName} #${rule.destination.tournamentId}`;
    if (rule.destination.containerName === null) return t("destinationTournament", { tournament });
    return t("destinationContainer", {
      container: rule.destination.containerName,
      stage: rule.destination.stageName ?? "",
      tournament,
    });
  }
  return placementLabel(tPlacement, rule.destination.placement, rule.destination.placementTo);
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
  const tPlacement = useTranslations("placement");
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
  const [deleting, setDeleting] = useState<AdminQualificationRule | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [automaticOpen, setAutomaticOpen] = useState(false);

  useEffect(() => setRules(initialRules), [initialRules]);

  const sourceOptions: AdminSelectOption[] = [
    ...groupContainers.map((c) => ({ value: `group:${c.id}`, label: t("bulk.groupOption", { container: c.name, stage: c.stageName }) })),
    ...matches.map((m) => ({
      value: `match:${m.id}`,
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
    setFormOpen(true);
  }

  function startCreate() {
    setEditingId(null);
    setForm(emptyForm);
    setErrors({});
    setFormOpen(true);
  }

  function stopEdit() {
    setFormOpen(false);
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

  function handleDelete() {
    if (!deleting) return;
    const rule = deleting;
    startTransition(async () => {
      const result = await deleteQualificationRule(game, rule.id);
      setDeleting(null);
      if (!result.ok) {
        toast.error(t(`error.${result.error}` as "error.notFound"));
        return;
      }
      if (editingId === rule.id) stopEdit();
      await refreshRules();
      toast.success(t("deleteSuccess"));
    });
  }

  const columns = useMemo<ColumnDef<AdminQualificationRule>[]>(
    () => [
      {
        id: "source",
        header: t("columnSource"),
        enableSorting: false,
        cell: ({ row }) => <span className="block min-w-40 text-sm whitespace-normal">{sourceLabel(row.original, t)}</span>,
      },
      {
        id: "destination",
        header: t("columnDestination"),
        enableSorting: false,
        cell: ({ row }) => <span className="block min-w-40 text-sm whitespace-normal">{destinationLabel(row.original, t, tPlacement)}</span>,
      },
      {
        id: "result",
        header: t("columnResult"),
        enableSorting: false,
        cell: ({ row }) => (
          <span className="block min-w-32 text-sm whitespace-normal text-muted-foreground">
            {row.original.results.length > 0 ? row.original.results.map((r) => r.entrantName).join(", ") : t("resultPending")}
          </span>
        ),
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) =>
          canManage ? (
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="icon-sm"
                disabled={isPending}
                aria-label={t("editButton")}
                title={t("editButton")}
                onClick={() => startEdit(row.original)}
              >
                <PencilIcon />
              </Button>
              <Button
                variant="outline"
                size="icon-sm"
                disabled={isPending}
                aria-label={t("deleteButton")}
                title={t("deleteButton")}
                onClick={() => setDeleting(row.original)}
                className="text-destructive hover:text-destructive"
              >
                <Trash2Icon />
              </Button>
            </div>
          ) : null,
      },
    ],
    // startEdit only uses stable setters.

    [t, tPlacement, canManage, isPending],
  );

  return (
    <AdminSectionCard
      title={t("heading")}
      description={t("subtitle")}
      actions={
        canManage ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setAutomaticOpen(true)}>
              <WandSparklesIcon />
              {t("automatic.button")}
            </Button>
            <Button onClick={startCreate}>
              <PlusIcon />
              {t("addButton")}
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-4">
        {canManage && (
          <Dialog open={formOpen} onOpenChange={(open) => !isPending && (open ? setFormOpen(true) : stopEdit())}>
            <DialogContent className="sm:max-w-3xl">
              <DialogHeader>
                <DialogTitle>{editingId === null ? t("formTitleCreate") : t("formTitleEdit")}</DialogTitle>
              </DialogHeader>

              <div className="flex flex-col gap-4 py-2">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-start">
                  <div className="flex flex-col gap-3">
                    <AdminField label={t("sectionSource")} htmlFor="qr-source" required error={sourceError}>
                      <AdminSelectField
                        id="qr-source"
                        value={form.source ?? ""}
                        options={sourceOptions}
                        onValueChange={(source) => patchForm({ source: source || null, outcome: null })}
                        labels={{ placeholder: t("bulk.sourcePlaceholder"), search: t("bulk.sourceSearch"), empty: t("noResultsLabel") }}
                        invalid={!!sourceError}
                      />
                    </AdminField>

                    {isMatch && (
                      <AdminField label={t("fieldOutcome")} htmlFor="qr-outcome-winner" required error={err("outcome")}>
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
                      </AdminField>
                    )}

                    {isGroup && form.destination.destinationKind === "container" && (
                      <QualificationColorField idPrefix="qr" value={form.color} error={err("color")} onChange={(color) => patchForm({ color })} />
                    )}

                    {isGroup && (
                      <div className="grid grid-cols-2 gap-4">
                        <AdminField label={t("fieldRankFrom")} htmlFor="qr-rank-from" required error={err("rankFrom")}>
                          <Input
                            id="qr-rank-from"
                            type="number"
                            min={1}
                            value={form.rankFrom}
                            onChange={(e) => patchForm({ rankFrom: e.target.value })}
                            aria-invalid={!!errors.rankFrom}
                          />
                        </AdminField>
                        <AdminField label={t("fieldRankTo")} htmlFor="qr-rank-to" required error={err("rankTo")}>
                          <Input
                            id="qr-rank-to"
                            type="number"
                            min={1}
                            value={form.rankTo}
                            onChange={(e) => patchForm({ rankTo: e.target.value })}
                            aria-invalid={!!errors.rankTo}
                          />
                        </AdminField>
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
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={stopEdit} disabled={isPending}>
                  {t("cancel")}
                </Button>
                <Button onClick={handleSubmit} disabled={isPending}>
                  {isPending ? <Loader2Icon className="animate-spin" /> : editingId === null && <PlusIcon />}
                  {isPending ? t("saving") : editingId === null ? t("addButton") : t("save")}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}

        <DataTable columns={columns} data={rules} getRowId={(row) => String(row.id)} empty={t("listEmpty")} />
      </div>

      {canManage && <AutomaticRulesDialog tournament={tournament} open={automaticOpen} onOpenChange={setAutomaticOpen} onCreated={refreshRules} />}

      <AdminConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("deleteButton")}
        description={t("deleteConfirm")}
        confirmLabel={t("deleteButton")}
        cancelLabel={t("cancel")}
        onConfirm={handleDelete}
        pending={isPending}
        destructive
      />
    </AdminSectionCard>
  );
}
