/**
 * GC-Stats - entrant-select
 *
 * Entrant picker of a tournament that can be searched by typing, null meaning TBD.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import type { AdminEntrantRow } from "@/lib/admin-tournament-detail";

const NONE = "";

export function EntrantSelect({
  id,
  value,
  entrants,
  onChange,
  invalid,
  disabled,
  noneLabel,
}: {
  id?: string;
  value: number | null;
  entrants: Pick<AdminEntrantRow, "id" | "displayName">[];
  onChange: (entrantId: number | null) => void;
  invalid?: boolean;
  disabled?: boolean;
  /** Text of the empty choice, TBD by default. */
  noneLabel?: string;
}) {
  const t = useTranslations("admin.tournaments.stages");
  const tEntrants = useTranslations("admin.tournaments.entrants");
  const none = noneLabel ?? t("addMatchEntrantTbd");

  return (
    <AdminSelectField
      id={id}
      value={value === null ? NONE : String(value)}
      options={[{ value: NONE, label: none }, ...entrants.map((e) => ({ value: String(e.id), label: e.displayName }))]}
      onValueChange={(next) => onChange(next === NONE ? null : Number(next))}
      labels={{ placeholder: none, search: tEntrants("fieldTeamSearchPlaceholder"), empty: tEntrants("fieldTeamNoResults") }}
      invalid={invalid}
      disabled={disabled}
      className="w-full"
    />
  );
}
