/**
 * GC-Stats - lane-picker
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { LEAGUE_ROLES, sortLanes, type LeagueRole } from "@gc-stats/lol-stats-engine/lanes";
import { Label } from "@osthelia/dashboard-ui/components/label";
import { LaneIcons, laneIconUrl } from "@/components/match/lol-icon";
import { cn } from "@/lib/utils";

export function LanePicker({
  lanes,
  onChange,
  gameLanes = [],
  invalid = false,
  disabled = false,
}: {
  lanes: LeagueRole[];
  onChange: (lanes: LeagueRole[]) => void;
  /** The lanes played in games, shown when none are selected. */
  gameLanes?: LeagueRole[];
  invalid?: boolean;
  disabled?: boolean;
}) {
  const t = useTranslations("lanes");

  function toggle(lane: LeagueRole) {
    onChange(sortLanes(lanes.includes(lane) ? lanes.filter((l) => l !== lane) : [...lanes, lane]));
  }

  return (
    <div className="flex flex-col gap-3">
      <Label>{t("label")}</Label>
      <div role="group" aria-label={t("label")} className="flex gap-1.5">
        {LEAGUE_ROLES.map((lane) => {
          const selected = lanes.includes(lane);
          return (
            <button
              key={lane}
              type="button"
              aria-pressed={selected}
              title={t(lane)}
              disabled={disabled}
              onClick={() => toggle(lane)}
              className={cn(
                "flex size-10 cursor-pointer items-center justify-center rounded-xl border transition-all outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50",
                selected ? "border-primary bg-primary/10" : "border-input opacity-50 hover:bg-accent hover:opacity-100",
              )}
            >
              <img src={laneIconUrl(lane)} alt={t(lane)} width={20} height={20} />
            </button>
          );
        })}
      </div>
      {lanes.length === 0 && gameLanes.length > 0 && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {t("fromGames")}
          <LaneIcons lanes={gameLanes} size={14} />
        </p>
      )}
      {invalid && (
        <p role="alert" className="text-sm text-destructive">
          {t("invalid")}
        </p>
      )}
    </div>
  );
}
