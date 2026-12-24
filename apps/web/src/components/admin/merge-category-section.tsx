/**
 * GC-Stats - merge-category-section
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { AdminInfoHint } from "@/components/admin/admin-info-hint";
import type { ReactNode } from "react";
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";

export type MergeCategoryItem = { id: string; label: ReactNode };

/**
 * One data category in the team/player merge form (roster, tournaments, news, logos, match stats...):
 * a "select all" header checkbox plus one checkbox per item. Shared by team-merge-form.tsx and
 * player-merge-form.tsx, renders nothing when there is nothing in this category to move.
 */
export function MergeCategorySection({
  title,
  hint,
  items,
  selected,
  onToggle,
  onToggleAll,
}: {
  title: string;
  hint?: string;
  items: MergeCategoryItem[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  onToggleAll: (checked: boolean) => void;
}) {
  if (items.length === 0) return null;

  const selectedCount = items.filter((item) => selected.has(item.id)).length;
  const allSelected = selectedCount === items.length;

  return (
    <div className="border-t border-border/60 pt-4 first:border-t-0 first:pt-0">
      <label className="flex w-fit cursor-pointer items-center gap-2.5">
        <Checkbox checked={allSelected ? true : selectedCount > 0 ? "indeterminate" : false} onCheckedChange={(checked) => onToggleAll(checked === true)} />
        <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {selectedCount} / {items.length}
        </span>
        {hint && <AdminInfoHint>{hint}</AdminInfoHint>}
      </label>
      <div className="mt-3 grid max-h-96 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
        {items.map((item) => (
          <label
            key={item.id}
            className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border/60 bg-muted/30 px-3 py-2 text-sm transition-colors hover:bg-accent has-data-[state=checked]:border-primary/40 has-data-[state=checked]:bg-primary/5"
          >
            <Checkbox checked={selected.has(item.id)} onCheckedChange={() => onToggle(item.id)} />
            <span className="truncate">{item.label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
