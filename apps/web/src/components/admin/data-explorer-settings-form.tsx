/**
 * GC-Stats - data-explorer-settings-form
 *
 * Who may use the Data Explorer, and the limits and included questions of each
 * tier.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminField } from "@/components/admin/admin-field";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { updateExplorerSettings, type ExplorerSettingsFieldErrors } from "@/actions/admin-data-explorer";
import { useRouter } from "@/i18n/navigation";
import {
  ACCESS_MODES,
  LIMIT_BOUNDS,
  LIMIT_FIELDS,
  QUOTA_BOUNDS,
  QUOTA_TIERS,
  RATE_TIERS,
  quotaTier,
  type ExplorerConfig,
} from "@/lib/data-explorer/config-shared";

const toNumber = (value: string) => (value.trim() === "" ? null : Number(value));

/** Inputs keyed like the field errors of the server action. */
function initialValues({ limits, quotas }: ExplorerConfig): Record<string, string> {
  return Object.fromEntries([
    ...RATE_TIERS.flatMap((tier) => LIMIT_FIELDS.map((field) => [`limits.${tier}.${field}`, String(limits[tier][field])])),
    ...QUOTA_TIERS.map((tier) => [`quotas.${tier}`, String(quotas[tier])]),
  ]);
}

export function DataExplorerSettingsForm({ initialConfig }: { initialConfig: ExplorerConfig }) {
  const t = useTranslations("admin.dataExplorer.settings");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [accessMode, setAccessMode] = useState<string>(initialConfig.accessMode);
  const [values, setValues] = useState(() => initialValues(initialConfig));
  const [errors, setErrors] = useState<ExplorerSettingsFieldErrors>({});

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setErrors({});
    startTransition(async () => {
      try {
        const result = await updateExplorerSettings({
          accessMode,
          limits: Object.fromEntries(
            RATE_TIERS.map((tier) => [tier, Object.fromEntries(LIMIT_FIELDS.map((field) => [field, toNumber(values[`limits.${tier}.${field}`]!)]))]),
          ),
          quotas: Object.fromEntries(QUOTA_TIERS.map((tier) => [tier, toNumber(values[`quotas.${tier}`]!)])),
        });
        if (!result.ok) {
          setErrors(result.fieldErrors);
          toast.error(t("saveError"));
          return;
        }
        router.refresh();
        toast.success(t("saved"));
      } catch (error) {
        console.error("[data-explorer] settings save failed: %o", error);
        toast.error(t("saveFailed"));
      }
    });
  }

  function numberField(key: string, label: string, bounds: { min: number; max: number }, hint: string) {
    const error = errors[key];
    return (
      <AdminField key={key} label={label} htmlFor={key} required hint={hint} error={error ? t(`errors.${error}`, bounds) : null}>
        <Input
          id={key}
          type="number"
          inputMode="numeric"
          min={bounds.min}
          max={bounds.max}
          value={values[key]}
          disabled={isPending}
          aria-invalid={!!error}
          onChange={(e) => setValues((current) => ({ ...current, [key]: e.target.value }))}
        />
      </AdminField>
    );
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
      <AdminSectionCard title={t("accessTitle")} contentClassName="flex flex-col gap-2">
        <AdminField
          label={t("accessMode")}
          htmlFor="explorer-access-mode"
          required
          hint={t("accessModeHint")}
          error={errors.accessMode ? t("errors.invalid") : null}
          className="max-w-md"
        >
          <AdminSelectField
            id="explorer-access-mode"
            value={accessMode}
            disabled={isPending}
            onValueChange={setAccessMode}
            options={ACCESS_MODES.map((mode) => ({ value: mode, label: t(`modes.${mode}`) }))}
          />
        </AdminField>
      </AdminSectionCard>

      {RATE_TIERS.map((tier) => {
        const quota = quotaTier(tier);
        return (
          <AdminSectionCard key={tier} title={t(`tiers.${tier}`)} contentClassName="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {LIMIT_FIELDS.map((field) => numberField(`limits.${tier}.${field}`, t(`fields.${field}`), LIMIT_BOUNDS[field], t(`hints.${field}`)))}
            {quota && numberField(`quotas.${quota}`, t("fields.quota"), QUOTA_BOUNDS, t("hints.quota"))}
          </AdminSectionCard>
        );
      })}

      <div className="flex justify-end">
        <Button type="submit" disabled={isPending}>
          {isPending && <Spinner />}
          {t("save")}
        </Button>
      </div>
    </form>
  );
}
