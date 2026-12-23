/**
 * GC-Stats - coverage-choice-row
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { TableCell, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AdminSelectField } from "@/components/admin/admin-select-field";

export type ChoiceMode = "" | "map" | "create";
export type Choice = { mode: ChoiceMode; target: { id: number; name: string } | null };

/** One team of the site, and what it is here. The search is only mounted while something is being picked. */
export function CoverageChoiceRow({
  label,
  detail,
  choice,
  source,
  modes,
  onChange,
  error,
  disabled,
  renderPicker,
}: {
  label: string;
  detail: string;
  choice: Choice;
  /** Where the shown match comes from. */
  source: "mapped" | "suggested" | null;
  modes: Exclude<ChoiceMode, "">[];
  onChange: (choice: Choice) => void;
  error?: string;
  disabled: boolean;
  renderPicker: (invalid: boolean) => React.ReactNode;
}) {
  const t = useTranslations("admin.coverage.detail");
  const [editing, setEditing] = useState(false);
  const showPicker = choice.mode === "map" && (editing || !choice.target);

  return (
    <TableRow>
      <TableCell className="align-top">
        <div className="font-medium">{label}</div>
        <div className="text-xs text-muted-foreground">{detail}</div>
      </TableCell>
      <TableCell className="w-44 align-top">
        <AdminSelectField
          invalid={!!error && !choice.mode}
          disabled={disabled}
          value={choice.mode}
          options={modes.map((mode) => ({ value: mode, label: t(`mode.${mode}`) }))}
          onValueChange={(mode) => onChange({ ...choice, mode: mode as ChoiceMode })}
          labels={{ placeholder: t("chooseMode") }}
        />
      </TableCell>
      <TableCell className="w-80 align-top">
        {showPicker && renderPicker(!!error)}
        {choice.mode === "map" && !showPicker && choice.target && (
          <div className="flex items-center gap-2">
            <span className="truncate text-sm">{choice.target.name}</span>
            <span className="text-xs text-muted-foreground">#{choice.target.id}</span>
            {source && !editing && <Badge variant="secondary">{t(source)}</Badge>}
            {!disabled && (
              <Button type="button" variant="ghost" size="sm" className="ml-auto" onClick={() => setEditing(true)}>
                {t("change")}
              </Button>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="mt-1 text-xs text-destructive">
            {error}
          </p>
        )}
      </TableCell>
    </TableRow>
  );
}
