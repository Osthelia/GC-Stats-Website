/**
 * GC-Stats - entrant-checklist
 *
 * Searchable list of a tournament's entrants to tick, shared by the group dialogs. The "unassigned" button
 * keeps only the teams that are in no group of the stage.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";
import { Input } from "@osthelia/dashboard-ui/components/input";
import type { AdminEntrantRow } from "@/lib/admin-tournament-detail";
import { matchesSearchWords, searchWords } from "@/lib/search-words";
import { cn } from "@/lib/utils";

export function EntrantChecklist({
  entrants,
  selected,
  onToggle,
  savedIds,
  assignedElsewhere,
  emptyLabel,
  lockSaved = false,
  showSeed = false,
}: {
  entrants: AdminEntrantRow[];
  selected: Set<number>;
  onToggle: (id: number, checked: boolean) => void;
  /** Entrants already saved in this group. */
  savedIds: number[];
  /** Entrant id -> name of the other group of the same stage it is already in. */
  assignedElsewhere: Record<number, string>;
  emptyLabel: string;
  /** Saved entrants and those of another group cannot be toggled. */
  lockSaved?: boolean;
  showSeed?: boolean;
}) {
  const t = useTranslations("admin.tournaments.stages");
  const [query, setQuery] = useState("");
  const [unassignedOnly, setUnassignedOnly] = useState(false);

  if (entrants.length === 0) return <p className="text-sm text-muted-foreground">{emptyLabel}</p>;

  const words = searchWords(query);
  // Saved state on purpose: a team stays in the list while it is being ticked.
  const visible = entrants.filter(
    (e) => matchesSearchWords(e.displayName, words) && (!unassignedOnly || (assignedElsewhere[e.id] === undefined && !savedIds.includes(e.id))),
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          // Enter would submit the dialog's form.
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          placeholder={t("entrantSearchPlaceholder")}
          aria-label={t("entrantSearchPlaceholder")}
        />
        <Button
          type="button"
          variant={unassignedOnly ? "default" : "outline"}
          aria-pressed={unassignedOnly}
          onClick={() => setUnassignedOnly((value) => !value)}
        >
          {t("entrantUnassignedOnly")}
        </Button>
      </div>
      <div className="flex max-h-[50vh] flex-col gap-1 overflow-y-auto">
        {visible.length === 0 && <p className="px-2 py-1.5 text-sm text-muted-foreground">{t("entrantNoResults")}</p>}
        {visible.map((entrant) => {
          const otherGroup = assignedElsewhere[entrant.id];
          const locked = lockSaved && (savedIds.includes(entrant.id) || otherGroup !== undefined);
          return (
            <label
              key={entrant.id}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted",
                !locked && "cursor-pointer active:bg-muted/70",
                locked && otherGroup !== undefined && "opacity-50",
              )}
            >
              <Checkbox checked={selected.has(entrant.id)} disabled={locked} onCheckedChange={(checked) => onToggle(entrant.id, checked === true)} />
              <span className="flex-1 truncate">{entrant.displayName}</span>
              {otherGroup !== undefined && <span className="text-xs text-muted-foreground">{t("assignEntrantsInGroup", { name: otherGroup })}</span>}
              {showSeed && entrant.seed !== null && <span className="text-xs text-muted-foreground">#{entrant.seed}</span>}
            </label>
          );
        })}
      </div>
    </div>
  );
}
