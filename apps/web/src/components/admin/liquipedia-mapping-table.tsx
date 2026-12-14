/**
 * GC-Stats - liquipedia-mapping-table
 *
 * Review table shared by the team and person Liquipedia name panels: click a
 * row to check it (saved) or uncheck it, edit the name with the pasted
 * wikicode's names as suggestions.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckIcon, XIcon } from "lucide-react";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { RequiredMark } from "@/components/admin/required-mark";
import type { MatchConfidence } from "@/lib/liquipedia-team-match";
import { cn } from "@/lib/utils";

export type RowConfidence = MatchConfidence | "linked" | "manual" | "none";
export type RowState = { name: string; checked: boolean; confidence: RowConfidence; score: number | null };
export type MappingItem = { id: number; label: string; badge?: string; sublabel?: string; currentName: string | null };
export type MappingRowError = { error: string; teamName?: string };

const CONFIDENCE_VARIANT: Record<RowConfidence, "success" | "info" | "warning" | "default" | "secondary"> = {
  exact: "success",
  confident: "info",
  possible: "warning",
  manual: "default",
  linked: "secondary",
  none: "secondary",
};

export function LiquipediaMappingTable({
  items,
  rows,
  rowErrors,
  suggestions,
  canManage,
  labelColumn,
  nameColumn,
  namePlaceholder,
  errorText,
  onToggle,
  onEditName,
}: {
  items: MappingItem[];
  rows: Record<number, RowState>;
  rowErrors: Record<number, MappingRowError>;
  suggestions: string[];
  canManage: boolean;
  labelColumn: string;
  /** Defaults to the Liquipedia name wording. */
  nameColumn?: string;
  namePlaceholder?: string;
  errorText: (error: MappingRowError) => string;
  onToggle: (id: number) => void;
  onEditName: (id: number, name: string) => void;
}) {
  const t = useTranslations("admin.tournaments.liquipedia");

  return (
    <div className="overflow-hidden rounded-xl border">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead className="h-9 w-10 px-3" />
            <TableHead className="h-9 px-3">{labelColumn}</TableHead>
            <TableHead className="h-9 px-3">
              {nameColumn ?? t("columnName")}
              <RequiredMark />
            </TableHead>
            <TableHead className="h-9 px-3">{t("columnConfidence")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => {
            const row = rows[item.id]!;
            const error = rowErrors[item.id];
            return (
              <TableRow
                key={item.id}
                onClick={() => onToggle(item.id)}
                aria-selected={row.checked}
                className={cn(
                  "select-none active:brightness-125",
                  canManage && "cursor-pointer",
                  row.checked ? "bg-success/10 hover:bg-success/15" : "bg-destructive/10 hover:bg-destructive/15",
                )}
              >
                <TableCell className="px-3 py-2 align-top whitespace-normal">
                  <span
                    className={cn(
                      "mt-1.5 flex size-4 items-center justify-center rounded border",
                      row.checked ? "border-success bg-success text-white" : "border-destructive/70 text-destructive",
                    )}
                    aria-label={row.checked ? t("rowChecked") : t("rowUnchecked")}
                  >
                    {row.checked ? <CheckIcon className="size-3" /> : <XIcon className="size-3" />}
                  </span>
                </TableCell>
                <TableCell className="px-3 py-2 align-top whitespace-normal">
                  <div className="mt-1 flex items-center gap-2 font-medium">
                    {item.label}
                    {item.badge && (
                      <Badge variant="secondary" className="text-[10px] uppercase">
                        {item.badge}
                      </Badge>
                    )}
                  </div>
                  {item.sublabel && <div className="text-xs text-muted-foreground">{item.sublabel}</div>}
                  {item.currentName && row.confidence === "linked" && row.name !== item.currentName && (
                    <div className="text-xs text-muted-foreground">{t("currentName", { name: item.currentName })}</div>
                  )}
                </TableCell>
                <TableCell className="px-3 py-2 align-top whitespace-normal" onClick={(e) => e.stopPropagation()}>
                  <LiquipediaNameInput
                    value={row.name}
                    suggestions={suggestions}
                    disabled={!canManage}
                    invalid={!!error}
                    placeholder={namePlaceholder ?? t("namePlaceholder")}
                    onChange={(name) => onEditName(item.id, name)}
                  />
                  {error && (
                    <p role="alert" className="mt-1 text-xs text-destructive">
                      {errorText(error)}
                    </p>
                  )}
                </TableCell>
                <TableCell className="px-3 py-2 align-top whitespace-normal">
                  <Badge variant={CONFIDENCE_VARIANT[row.confidence]} className="mt-1">
                    {t(`confidence.${row.confidence}`)}
                    {row.score !== null && row.confidence !== "exact" ? ` ${row.score}%` : row.confidence === "exact" ? " 100%" : ""}
                  </Badge>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/** Free text input with the pasted wikicode's names offered as suggestions. */
function LiquipediaNameInput({
  value,
  suggestions,
  disabled,
  invalid,
  placeholder,
  onChange,
}: {
  value: string;
  suggestions: string[];
  disabled: boolean;
  invalid: boolean;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const filtered = useMemo(() => {
    const term = value.trim().toLowerCase();
    return suggestions.filter((name) => name.toLowerCase() !== term && (!term || name.toLowerCase().includes(term))).slice(0, 8);
  }, [suggestions, value]);

  return (
    <div className="relative">
      <Input
        value={value}
        disabled={disabled}
        aria-invalid={invalid}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="h-8"
      />
      {open && filtered.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-md border bg-popover p-1 text-sm shadow-md">
          {filtered.map((name) => (
            <li key={name}>
              <button
                type="button"
                // mousedown keeps the input focused long enough to register the pick
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(name);
                  setOpen(false);
                }}
                className="w-full rounded px-2 py-1 text-left transition-colors hover:bg-accent active:bg-accent/70"
              >
                {name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
