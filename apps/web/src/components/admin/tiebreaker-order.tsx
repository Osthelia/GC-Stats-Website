/**
 * GC-Stats - tiebreaker-order
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, XIcon } from "lucide-react";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { useGame } from "@/lib/use-game";
import { gameHasMaps } from "@gc-stats/db/game";

// Ordered list of tiebreakers, applied in the order shown after the fixed criteria (points if enabled, match record)
export function TiebreakerOrder({
  value,
  options,
  pointsFirst,
  onChange,
}: {
  value: string[];
  options: readonly string[];
  pointsFirst: boolean;
  onChange: (next: string[]) => void;
}) {
  const t = useTranslations("admin.tournaments.stages.tiebreakerOrder");
  const game = useGame();
  // A game without maps counts games, not maps
  const optionLabel = (key: string) => t(`options.${gameHasMaps(game) ? key : key.replace("map_diff", "game_diff")}`);
  const unused = options.filter((o) => !value.includes(o));
  const fixed = pointsFirst ? [t("options.points"), t("wins")] : [t("wins")];
  const move = (index: number, delta: number) => {
    const next = [...value];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item!);
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-2">
      <ol className="flex flex-col gap-1.5">
        {fixed.map((label, index) => (
          <li key={label} className="flex items-center gap-2 rounded-md border border-dashed px-2.5 py-1.5 text-sm text-muted-foreground">
            <span className="w-5 text-center text-xs">{index + 1}</span>
            {label}
          </li>
        ))}
        {value.map((key, index) => (
          <li key={key} className="flex items-center gap-2 rounded-md border bg-card px-2.5 py-1.5 text-sm">
            <span className="w-5 text-center text-xs text-muted-foreground">{index + fixed.length + 1}</span>
            <span className="flex-1">{optionLabel(key)}</span>
            <Button type="button" variant="ghost" size="icon-xs" aria-label={t("moveUp")} disabled={index === 0} onClick={() => move(index, -1)}>
              <ArrowUpIcon />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={t("moveDown")}
              disabled={index === value.length - 1}
              onClick={() => move(index, 1)}
            >
              <ArrowDownIcon />
            </Button>
            <Button type="button" variant="ghost" size="icon-xs" aria-label={t("remove")} onClick={() => onChange(value.filter((v) => v !== key))}>
              <XIcon />
            </Button>
          </li>
        ))}
      </ol>
      {unused.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {unused.map((key) => (
            <Button key={key} type="button" variant="outline" size="sm" onClick={() => onChange([...value, key])}>
              <PlusIcon />
              {optionLabel(key)}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
