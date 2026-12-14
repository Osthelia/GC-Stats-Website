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
import { Input } from "@osthelia/dashboard-ui/components/input";
import { AdminField } from "@/components/admin/admin-field";
import { AdminSelectField } from "@/components/admin/admin-select-field";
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
      <AdminField label={t("fieldDestinationKind")} htmlFor={`${idPrefix}-destination-kind`} required>
        <AdminSelectField
          id={`${idPrefix}-destination-kind`}
          searchable={false}
          value={value.destinationKind}
          options={[
            { value: "container", label: t("destinationKindContainer") },
            { value: "placement", label: t("destinationKindPlacement") },
          ]}
          onValueChange={(v) => v && onChange({ destinationKind: v as QualificationDestinationState["destinationKind"] })}
        />
      </AdminField>

      {value.destinationKind === "container" ? (
        <>
          <AdminField label={t("fieldDestinationTournament")} htmlFor={`${idPrefix}-destination-tournament`} required error={err("destinationTournamentId")}>
            <TournamentPicker
              id={`${idPrefix}-destination-tournament`}
              value={value.destinationTournament}
              onChange={(tournament) => onChange({ destinationTournament: tournament, destinationContainerId: null })}
              placeholder={t("fieldDestinationTournamentPlaceholder")}
              searchPlaceholder={t("fieldDestinationTournamentSearch")}
              noResultsLabel={t("noResultsLabel")}
            />
          </AdminField>

          <AdminField label={t("fieldDestinationContainer")} htmlFor={`${idPrefix}-destination-container`} error={err("destinationContainerId")}>
            {loading ? (
              <div className="flex h-8 items-center gap-2 text-sm text-muted-foreground">
                <Loader2Icon className="size-4 animate-spin" />
                {t("loadingContainers")}
              </div>
            ) : (
              <AdminSelectField
                id={`${idPrefix}-destination-container`}
                value={value.destinationContainerId !== null ? String(value.destinationContainerId) : ""}
                options={containers.map((c) => ({ value: String(c.id), label: `${c.stageName}, ${c.name}` }))}
                onValueChange={(id) => onChange({ destinationContainerId: id ? Number(id) : null })}
                labels={{
                  placeholder: value.destinationTournament ? t("fieldDestinationContainerPlaceholder") : t("fieldDestinationContainerNeedsTournament"),
                  search: t("fieldDestinationContainerSearch"),
                  empty: t("noResultsLabel"),
                }}
                disabled={!value.destinationTournament}
                invalid={!!errors.destinationContainerId}
              />
            )}
          </AdminField>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4">
            <AdminField label={t("fieldPlacement")} htmlFor={`${idPrefix}-placement`} required error={err("placement")}>
              <Input
                id={`${idPrefix}-placement`}
                type="number"
                min={1}
                value={value.placement}
                onChange={(e) => onChange({ placement: e.target.value })}
                aria-invalid={!!errors.placement}
              />
            </AdminField>
            <AdminField label={t("fieldPlacementLabel")} htmlFor={`${idPrefix}-placement-label`} required error={err("placementLabel")}>
              <Input
                id={`${idPrefix}-placement-label`}
                value={value.placementLabel}
                placeholder={t("fieldPlacementLabelPlaceholder")}
                onChange={(e) => onChange({ placementLabel: e.target.value })}
                aria-invalid={!!errors.placementLabel}
              />
            </AdminField>
          </div>

          <AdminField label={t("fieldPoints")} htmlFor={`${idPrefix}-points`} error={err("points")}>
            <Input
              id={`${idPrefix}-points`}
              type="number"
              min={0}
              value={value.points}
              onChange={(e) => onChange({ points: e.target.value })}
              aria-invalid={!!errors.points}
            />
          </AdminField>

          <div className="grid grid-cols-2 gap-4">
            <AdminField label={t("fieldCashPrizeAmount")} htmlFor={`${idPrefix}-cash-amount`} error={err("cashPrizeAmount")}>
              <Input
                id={`${idPrefix}-cash-amount`}
                type="number"
                step="0.01"
                min={0}
                value={value.cashPrizeAmount}
                onChange={(e) => onChange({ cashPrizeAmount: e.target.value })}
                aria-invalid={!!errors.cashPrizeAmount}
              />
            </AdminField>
            <AdminField label={t("fieldCashPrizeCurrency")} htmlFor={`${idPrefix}-cash-currency`} error={err("cashPrizeCurrency")}>
              <Input
                id={`${idPrefix}-cash-currency`}
                maxLength={8}
                placeholder={t("fieldCashPrizeCurrencyPlaceholder")}
                value={value.cashPrizeCurrency}
                onChange={(e) => onChange({ cashPrizeCurrency: e.target.value })}
                aria-invalid={!!errors.cashPrizeCurrency}
              />
            </AdminField>
          </div>
        </>
      )}
    </>
  );
}
