/**
 * GC-Stats - roster-source-field
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { AdminField } from "@/components/admin/admin-field";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { useRosterSourceMode, type RosterSourceMode } from "@/components/forms/use-roster-source-mode";
import { ROSTER_SOURCE_MAX_LENGTH, ROSTER_SOURCE_PRESETS, type RosterSourceKind } from "@/lib/roster-source";

type RosterSourceFieldProps = {
  id: string;
  kind: RosterSourceKind;
  value: string;
  onChange: (value: string) => void;
  /** Error code returned by the server action. */
  error?: string;
  disabled?: boolean;
};

/** Source of a roster arrival or departure: a link to the announcement, or a text option. */
export function RosterSourceField({ id, kind, value, onChange, error, disabled }: RosterSourceFieldProps) {
  const t = useTranslations("admin.rosterSource");
  const { mode, select } = useRosterSourceMode(value, onChange);

  // The player declaration is only shown when it is the current value, it is never picked.
  const modes: RosterSourceMode[] = ["none", "link", ...ROSTER_SOURCE_PRESETS[kind], ...(mode === "declaredByPlayer" ? (["declaredByPlayer"] as const) : [])];
  const label = t(kind === "join" ? "joinLabel" : "leftLabel");

  return (
    <AdminField label={label} htmlFor={id} error={error ? t(`error.${error}` as "error.invalidUrl") : undefined}>
      <AdminSelectField
        id={id}
        searchable={false}
        disabled={disabled}
        invalid={!!error}
        value={mode}
        options={modes.map((m) => ({ value: m, label: t(`option.${m}` as "option.none") }))}
        onValueChange={(next) => select(next as RosterSourceMode)}
      />
      {mode === "link" && (
        <Input
          type="text"
          inputMode="url"
          value={value}
          maxLength={ROSTER_SOURCE_MAX_LENGTH}
          placeholder={t("placeholder")}
          onChange={(e) => onChange(e.target.value)}
          aria-label={t("placeholder")}
          aria-invalid={!!error}
          disabled={disabled}
        />
      )}
    </AdminField>
  );
}
