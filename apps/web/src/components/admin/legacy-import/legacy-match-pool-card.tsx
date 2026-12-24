/**
 * GC-Stats - legacy-match-pool-card
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { formatSideScore } from "@/lib/match-score-format";
import type { EditorMatch } from "@/lib/admin-bracket-editor-data";

export function LegacyMatchPoolCard({
  match,
  slotALabel,
  slotBLabel,
  selected,
  disabled,
  onClick,
}: {
  match: EditorMatch;
  slotALabel: string;
  slotBLabel: string;
  selected: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const t = useTranslations("admin.tournaments.legacyImport");
  const locale = useLocale();

  const dateLabel = match.scheduledAt
    ? new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", year: "numeric" }).format(new Date(match.scheduledAt))
    : null;

  return (
    <Button
      type="button"
      variant="outline"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "h-auto w-full flex-col items-stretch gap-1 p-2 text-left text-xs font-normal whitespace-normal",
        !disabled && "cursor-pointer hover:border-primary/60",
        selected && "border-primary bg-primary/10 ring-1 ring-primary",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-medium">{slotALabel}</span>
        <span className="shrink-0 font-mono text-muted-foreground">{formatSideScore(match.scoreA, match.entrantAId)}</span>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-medium">{slotBLabel}</span>
        <span className="shrink-0 font-mono text-muted-foreground">{formatSideScore(match.scoreB, match.entrantBId)}</span>
      </div>
      <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
        <span>{selected ? t("selectedHint") : t(`status.${match.status}`)}</span>
        {dateLabel && <span>{dateLabel}</span>}
      </div>
    </Button>
  );
}
