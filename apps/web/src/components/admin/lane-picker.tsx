/**
 * GC-Stats - lane-picker
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { LEAGUE_ROLES, type LeagueRole } from "@gc-stats/lol-stats-engine/lanes";
import { Label } from "@osthelia/dashboard-ui/components/label";
import { LaneIcons, laneIconUrl } from "@/components/match/lol-icon";
import { cn } from "@/lib/utils";

export function LanePicker({
  lanes,
  onChange,
  several,
  gameLanes = [],
  error,
  disabled = false,
}: {
  /** In the order they were selected, the latest last. */
  lanes: LeagueRole[];
  onChange: (lanes: LeagueRole[]) => void;
  /** Whether more than one lane can be selected. Otherwise choosing a lane replaces the selected one. */
  several: boolean;
  /** The lanes played in games, shown when none are selected. */
  gameLanes?: LeagueRole[];
  /** The lanes error of the save action. */
  error?: string;
  disabled?: boolean;
}) {
  const t = useTranslations("lanes");

  // Gone as soon as the selection is fine again, without waiting for the next save.
  const tooMany = error === "severalLanes" && !several && lanes.length > 1;

  function toggle(lane: LeagueRole) {
    if (several) onChange(lanes.includes(lane) ? lanes.filter((l) => l !== lane) : [...lanes, lane]);
    else onChange(lanes.length === 1 && lanes[0] === lane ? [] : [lane]);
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
      {(tooMany || error === "invalidLane") && (
        <p role="alert" className="text-sm text-destructive">
          {t(tooMany ? "onlyOne" : "invalid")}
        </p>
      )}
    </div>
  );
}
