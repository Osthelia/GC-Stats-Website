/**
 * GC-Stats - automatic-rules-dialog
 *
 * Creates many qualification rules at once: the final standings read from the known brackets, or the same rank range
 * sent from several groups to one destination. Nothing is written before the admin confirms.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2Icon, PlusIcon } from "lucide-react";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@osthelia/dashboard-ui/components/dialog";
import { AdminField } from "@/components/admin/admin-field";
import { QualificationColorField } from "@/components/admin/qualification-color-field";
import { QualificationDestinationFields } from "@/components/admin/qualification-destination-fields";
import {
  createGroupQualificationRules,
  createLeaderboardRules,
  listAutomaticRuleOptions,
  type QualificationRuleFieldErrors,
} from "@/actions/admin-bracket-qualifications";
import { DEFAULT_QUALIFICATION_COLOR, type QualificationColor } from "@/lib/qualification-color";
import type { AutomaticRuleOptions, LeaderboardSuggestion } from "@/lib/admin-bracket-qualifications";
import { EMPTY_QUALIFICATION_DESTINATION, qualificationFormInput, type QualificationDestinationState } from "@/lib/qualification-rule-form";
import { placementLabel } from "@/lib/placement";
import { useGame } from "@/lib/use-game";

type Mode = "leaderboard" | "groups";

const ROW = "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted active:bg-muted/70";

const suggestionKey = (s: LeaderboardSuggestion) => `${s.matchId}:${s.outcome}`;

export function AutomaticRulesDialog({
  tournament,
  open,
  onOpenChange,
  onCreated,
}: {
  tournament: { id: number; name: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => Promise<void>;
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.qualifications");
  const tPlacement = useTranslations("placement");
  const [isPending, startTransition] = useTransition();
  const [mode, setMode] = useState<Mode>("leaderboard");
  const [options, setOptions] = useState<AutomaticRuleOptions | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});

  // The phases of this tournament are the usual destination of its groups.
  const emptyDestination: QualificationDestinationState = {
    ...EMPTY_QUALIFICATION_DESTINATION,
    destinationKind: "container",
    destinationTournament: tournament,
  };
  const [groups, setGroups] = useState<Set<number>>(new Set());
  const [rankFrom, setRankFrom] = useState("");
  const [rankTo, setRankTo] = useState("");
  const [destination, setDestination] = useState(emptyDestination);
  const [color, setColor] = useState<QualificationColor>(DEFAULT_QUALIFICATION_COLOR);
  const [errors, setErrors] = useState<QualificationRuleFieldErrors>({});

  const err = (field: keyof QualificationRuleFieldErrors) => (errors[field] ? t(`error.${errors[field]}` as "error.required", { max: 300 }) : undefined);

  // Read again on each opening, the bracket may have changed since.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setOptions(null);
    setLoadFailed(false);
    setRowErrors({});
    setErrors({});
    setGroups(new Set());
    listAutomaticRuleOptions(game, tournament.id)
      .then((result) => {
        if (cancelled) return;
        setOptions(result);
        setPicked(new Set(result.brackets.filter((b) => b.preselected).flatMap((b) => b.suggestions.map(suggestionKey))));
      })
      .catch(() => !cancelled && setLoadFailed(true));
    return () => {
      cancelled = true;
    };
  }, [open, game, tournament.id]);

  const toggle = <T,>(set: Set<T>, values: T[], checked: boolean): Set<T> => {
    const next = new Set(set);
    for (const value of values) {
      if (checked) next.add(value);
      else next.delete(value);
    }
    return next;
  };

  const selected = (options?.brackets ?? []).flatMap((b) => b.suggestions).filter((s) => picked.has(suggestionKey(s)));
  const count = mode === "leaderboard" ? selected.length : groups.size;

  async function finish(created: number) {
    await onCreated();
    toast.success(t("automatic.success", { count: created }));
    onOpenChange(false);
  }

  function handleCreate() {
    startTransition(async () => {
      if (mode === "leaderboard") {
        const rows = selected.map((s) => ({
          matchId: s.matchId,
          outcome: s.outcome,
          placement: s.placement,
          placementTo: s.placementTo,
        }));
        const result = await createLeaderboardRules(game, tournament.id, rows);
        if (result.ok) return finish(result.count);
        const next: Record<string, string> = {};
        for (const [index, fields] of Object.entries(result.rowErrors)) {
          const code = Object.values(fields)[0];
          if (code) next[suggestionKey(selected[Number(index)]!)] = code;
        }
        setRowErrors(next);
        toast.error(t(`error.${result.error}` as "error.empty", { max: 300 }));
        return;
      }

      const input = qualificationFormInput({ source: null, outcome: null, rankFrom, rankTo, color, destination });
      const result = await createGroupQualificationRules(game, tournament.id, { ...input, containerIds: [...groups] });
      if (result.ok) return finish(result.count);
      setErrors(result.fieldErrors);
      toast.error(t("error.formInvalid"));
    });
  }

  const loading = (
    <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
      <Loader2Icon className="size-4 animate-spin" />
      {t("automatic.loading")}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("automatic.title")}</DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="group" aria-label={t("automatic.title")}>
          {(["leaderboard", "groups"] as const).map((value) => (
            <Button
              key={value}
              type="button"
              variant={mode === value ? "default" : "outline"}
              aria-pressed={mode === value}
              disabled={isPending}
              onClick={() => setMode(value)}
            >
              {t(value === "leaderboard" ? "automatic.modeLeaderboard" : "automatic.modeGroups")}
            </Button>
          ))}
        </div>

        <div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto py-2 pr-1">
          {loadFailed ? (
            <p role="alert" className="text-sm text-destructive">
              {t("automatic.loadError")}
            </p>
          ) : !options ? (
            loading
          ) : mode === "leaderboard" ? (
            options.brackets.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("automatic.noBrackets")}</p>
            ) : (
              options.brackets.map((bracket) => {
                const keys = bracket.suggestions.map(suggestionKey);
                const all = keys.every((key) => picked.has(key));
                return (
                  <section key={bracket.key} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="min-w-0 text-sm font-semibold">
                        {t("automatic.bracketHeading", {
                          stage: bracket.stageName,
                          containers: [...new Set(bracket.suggestions.map((s) => s.containerName))].join(", "),
                        })}
                      </h3>
                      <Button type="button" variant="ghost" size="sm" onClick={() => setPicked((prev) => toggle(prev, keys, !all))}>
                        {t(all ? "automatic.clearAll" : "automatic.selectAll")}
                      </Button>
                    </div>
                    {bracket.suggestions.map((s) => {
                      const key = suggestionKey(s);
                      const match = s.matchLabel ?? t("matchLabelFallback", { round: s.round });
                      const source = t(s.outcome === "winner" ? "automatic.winner" : "automatic.loser", { match: `${match} (${s.containerName})` });
                      return (
                        <div key={key} className="flex flex-col gap-1">
                          <label className={ROW}>
                            <Checkbox checked={picked.has(key)} onCheckedChange={(checked) => setPicked((prev) => toggle(prev, [key], checked === true))} />
                            <span className="min-w-0 flex-1">{source}</span>
                            <span className="flex-none font-medium">{placementLabel(tPlacement, s.placement, s.placementTo)}</span>
                          </label>
                          {rowErrors[key] && (
                            <p role="alert" className="text-right text-sm text-destructive">
                              {t(`error.${rowErrors[key]}` as "error.required")}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </section>
                );
              })
            )
          ) : options.groupSets.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("automatic.noGroups")}</p>
          ) : (
            <>
              <AdminField label={t("automatic.groupsField")} htmlFor="qr-bulk-groups" required error={err("sourceContainerId")}>
                <div id="qr-bulk-groups" className="flex flex-col gap-3">
                  {options.groupSets.map((set) => {
                    const ids = set.groups.map((g) => g.id);
                    const all = ids.every((id) => groups.has(id));
                    return (
                      <section key={set.key} className="flex flex-col gap-1">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="min-w-0 text-sm font-semibold">
                            {set.setName ? t("automatic.setHeading", { stage: set.stageName, set: set.setName }) : set.stageName}
                          </h3>
                          <Button type="button" variant="ghost" size="sm" onClick={() => setGroups((prev) => toggle(prev, ids, !all))}>
                            {t(all ? "automatic.clearAll" : "automatic.selectAll")}
                          </Button>
                        </div>
                        <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
                          {set.groups.map((group) => (
                            <label key={group.id} className={ROW}>
                              <Checkbox
                                checked={groups.has(group.id)}
                                onCheckedChange={(checked) => setGroups((prev) => toggle(prev, [group.id], checked === true))}
                              />
                              <span className="min-w-0 truncate" title={group.name}>
                                {group.name}
                              </span>
                            </label>
                          ))}
                        </div>
                      </section>
                    );
                  })}
                </div>
              </AdminField>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-start">
                <div className="grid grid-cols-2 gap-4">
                  <AdminField label={t("fieldRankFrom")} htmlFor="qr-bulk-rank-from" required error={err("rankFrom")}>
                    <Input
                      id="qr-bulk-rank-from"
                      type="number"
                      min={1}
                      value={rankFrom}
                      onChange={(e) => setRankFrom(e.target.value)}
                      aria-invalid={!!errors.rankFrom}
                    />
                  </AdminField>
                  <AdminField label={t("fieldRankTo")} htmlFor="qr-bulk-rank-to" required error={err("rankTo")}>
                    <Input
                      id="qr-bulk-rank-to"
                      type="number"
                      min={1}
                      value={rankTo}
                      onChange={(e) => setRankTo(e.target.value)}
                      aria-invalid={!!errors.rankTo}
                    />
                  </AdminField>
                </div>
                <div className="flex flex-col gap-3">
                  {destination.destinationKind === "container" && (
                    <QualificationColorField
                      idPrefix="qr-bulk"
                      value={color}
                      error={err("color")}
                      onChange={(next) => {
                        setColor(next);
                        setErrors({});
                      }}
                    />
                  )}
                  <QualificationDestinationFields
                    idPrefix="qr-bulk"
                    value={destination}
                    errors={errors}
                    onChange={(patch) => {
                      setDestination((prev) => ({ ...prev, ...patch }));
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
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            {t("cancel")}
          </Button>
          <Button onClick={handleCreate} disabled={isPending || !options || count === 0}>
            {isPending ? <Loader2Icon className="animate-spin" /> : <PlusIcon />}
            {isPending ? t("automatic.creating") : t("automatic.create")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
