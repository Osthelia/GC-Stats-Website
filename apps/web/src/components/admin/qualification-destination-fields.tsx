/**
 * GC-Stats - qualification-destination-fields
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2Icon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "@/components/admin/form-field";
import { SearchablePicker } from "@/components/admin/searchable-picker";
import { TournamentPicker } from "@/components/admin/tournament-picker";
import { listQualificationDestinationContainers, type QualificationRuleFieldErrors } from "@/actions/admin-bracket-qualifications";
import type { AdminContainerOption } from "@/lib/admin-tournament-detail";
import type { QualificationDestinationState } from "@/lib/qualification-rule-form";
import { useGame } from "@/lib/use-game";

export function QualificationDestinationFields({
  idPrefix,
  value,
  errors,
  onChange,
}: {
  idPrefix: string;
  value: QualificationDestinationState;
  errors: QualificationRuleFieldErrors;
  onChange: (patch: Partial<QualificationDestinationState>) => void;
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.qualifications");
  const err = (field: keyof QualificationRuleFieldErrors) => (errors[field] ? t(`error.${errors[field]}` as "error.required") : undefined);
  const destinationKindItems = { container: t("destinationKindContainer"), placement: t("destinationKindPlacement") };
  const [containers, setContainers] = useState<AdminContainerOption[]>([]);
  const [loading, setLoading] = useState(false);
  const tournamentId = value.destinationTournament?.id ?? null;

  // The phases are those of the chosen tournament, loaded once it is picked.
  useEffect(() => {
    if (value.destinationKind !== "container" || tournamentId === null) {
      setContainers([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    listQualificationDestinationContainers(game, tournamentId)
      .then((rows) => !cancelled && setContainers(rows))
      .catch(() => !cancelled && setContainers([]))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [game, tournamentId, value.destinationKind]);

  return (
    <>
      <FormField label={t("fieldDestinationKind")} htmlFor={`${idPrefix}-destination-kind`} required>
        <Select
          items={destinationKindItems}
          value={value.destinationKind}
          onValueChange={(v) => v && onChange({ destinationKind: v as QualificationDestinationState["destinationKind"] })}
        >
          <SelectTrigger id={`${idPrefix}-destination-kind`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="container">{t("destinationKindContainer")}</SelectItem>
            <SelectItem value="placement">{t("destinationKindPlacement")}</SelectItem>
          </SelectContent>
        </Select>
      </FormField>

      {value.destinationKind === "container" ? (
        <>
          <FormField label={t("fieldDestinationTournament")} htmlFor={`${idPrefix}-destination-tournament`} required error={err("destinationTournamentId")}>
            <TournamentPicker
              id={`${idPrefix}-destination-tournament`}
              value={value.destinationTournament}
              onChange={(tournament) => onChange({ destinationTournament: tournament, destinationContainerId: null })}
              placeholder={t("fieldDestinationTournamentPlaceholder")}
              searchPlaceholder={t("fieldDestinationTournamentSearch")}
              noResultsLabel={t("noResultsLabel")}
            />
          </FormField>

          <FormField label={t("fieldDestinationContainer")} htmlFor={`${idPrefix}-destination-container`} required error={err("destinationContainerId")}>
            {loading ? (
              <div className="flex h-8 items-center gap-2 text-sm text-muted-foreground">
                <Loader2Icon className="size-4 animate-spin" />
                {t("loadingContainers")}
              </div>
            ) : (
              <SearchablePicker
                id={`${idPrefix}-destination-container`}
                value={value.destinationContainerId !== null ? String(value.destinationContainerId) : null}
                options={containers.map((c) => ({ id: String(c.id), label: `${c.stageName}, ${c.name}` }))}
                onChange={(id) => onChange({ destinationContainerId: id ? Number(id) : null })}
                placeholder={value.destinationTournament ? t("fieldDestinationContainerPlaceholder") : t("fieldDestinationContainerNeedsTournament")}
                noneLabel={t("fieldDestinationContainerPlaceholder")}
                searchPlaceholder={t("fieldDestinationContainerSearch")}
                noResultsLabel={t("noResultsLabel")}
                disabled={!value.destinationTournament}
                invalid={!!errors.destinationContainerId}
              />
            )}
          </FormField>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4">
            <FormField label={t("fieldPlacement")} htmlFor={`${idPrefix}-placement`} required error={err("placement")}>
              <Input
                id={`${idPrefix}-placement`}
                type="number"
                min={1}
                value={value.placement}
                onChange={(e) => onChange({ placement: e.target.value })}
                aria-invalid={!!errors.placement}
              />
            </FormField>
            <FormField label={t("fieldPlacementLabel")} htmlFor={`${idPrefix}-placement-label`} required error={err("placementLabel")}>
              <Input
                id={`${idPrefix}-placement-label`}
                value={value.placementLabel}
                placeholder={t("fieldPlacementLabelPlaceholder")}
                onChange={(e) => onChange({ placementLabel: e.target.value })}
                aria-invalid={!!errors.placementLabel}
              />
            </FormField>
          </div>

          <FormField label={t("fieldPoints")} htmlFor={`${idPrefix}-points`} error={err("points")}>
            <Input
              id={`${idPrefix}-points`}
              type="number"
              min={0}
              value={value.points}
              onChange={(e) => onChange({ points: e.target.value })}
              aria-invalid={!!errors.points}
            />
          </FormField>

          <div className="grid grid-cols-2 gap-4">
            <FormField label={t("fieldCashPrizeAmount")} htmlFor={`${idPrefix}-cash-amount`} error={err("cashPrizeAmount")}>
              <Input
                id={`${idPrefix}-cash-amount`}
                type="number"
                step="0.01"
                min={0}
                value={value.cashPrizeAmount}
                onChange={(e) => onChange({ cashPrizeAmount: e.target.value })}
                aria-invalid={!!errors.cashPrizeAmount}
              />
            </FormField>
            <FormField label={t("fieldCashPrizeCurrency")} htmlFor={`${idPrefix}-cash-currency`} error={err("cashPrizeCurrency")}>
              <Input
                id={`${idPrefix}-cash-currency`}
                maxLength={8}
                placeholder={t("fieldCashPrizeCurrencyPlaceholder")}
                value={value.cashPrizeCurrency}
                onChange={(e) => onChange({ cashPrizeCurrency: e.target.value })}
                aria-invalid={!!errors.cashPrizeCurrency}
              />
            </FormField>
          </div>
        </>
      )}
    </>
  );
}
