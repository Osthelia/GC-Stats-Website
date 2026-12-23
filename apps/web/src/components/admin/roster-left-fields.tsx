/**
 * GC-Stats - roster-left-fields
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";
import { AdminField } from "@/components/admin/admin-field";
import { DateInput } from "@osthelia/dashboard-ui/components/date-input";

type RosterLeftFieldsProps = {
  idPrefix: string;
  hasLeft: boolean;
  until: string;
  onChange: (hasLeft: boolean, until: string) => void;
  error?: string;
  disabled?: boolean;
};

/** "Has left" checkbox plus the leave date. Left checked with an empty date means the end date is unknown. */
export function RosterLeftFields({ idPrefix, hasLeft, until, onChange, error, disabled }: RosterLeftFieldsProps) {
  const t = useTranslations("admin.rosterLeft");

  return (
    <div className="flex flex-col gap-3">
      <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm">
        <Checkbox checked={hasLeft} disabled={disabled} onCheckedChange={(checked) => onChange(checked === true, checked === true ? until : "")} />
        {t("hasLeft")}
      </label>
      <AdminField label={t("untilLabel")} htmlFor={`${idPrefix}-until`} error={error} hint={hasLeft && !until ? t("unknownHint") : undefined}>
        <DateInput
          id={`${idPrefix}-until`}
          value={until}
          disabled={disabled || !hasLeft}
          onChange={(v) => onChange(v !== "" || hasLeft, v)}
          aria-invalid={!!error}
        />
      </AdminField>
    </div>
  );
}
