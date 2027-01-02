/**
 * GC-Stats - public-lane-picker
 *
 * Lane toggle of the suggest-edit form for a League roster entry, in the public form styling. A sub can have
 * several lanes, a player has one.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia License v1.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { LEAGUE_ROLES, type LeagueRole } from "@gc-stats/lol-stats-engine/lanes";
import { laneIconUrl } from "@/components/match/lol-icon";

export function PublicLanePicker({
  lanes,
  onChange,
  several,
}: {
  /** In the order they were selected, the latest last. */
  lanes: LeagueRole[];
  onChange: (lanes: LeagueRole[]) => void;
  /** Whether more than one lane can be selected. Otherwise choosing a lane replaces the selected one. */
  several: boolean;
}) {
  const t = useTranslations("lanes");

  function toggle(lane: LeagueRole) {
    if (several) onChange(lanes.includes(lane) ? lanes.filter((l) => l !== lane) : [...lanes, lane]);
    else onChange(lanes.length === 1 && lanes[0] === lane ? [] : [lane]);
  }

  return (
    <div className="flex flex-col gap-1">
      <span className="text-[11px] text-neutral-500">{t("label")}</span>
      <div role="group" aria-label={t("label")} className="flex gap-1.5">
        {LEAGUE_ROLES.map((lane) => {
          const selected = lanes.includes(lane);
          return (
            <button
              key={lane}
              type="button"
              aria-pressed={selected}
              title={t(lane)}
              onClick={() => toggle(lane)}
              className={`flex size-8 items-center justify-center rounded-[9px] border transition-colors ${selected ? "border-[#e4ae22]/70 bg-[#e4ae22]/15" : "border-neutral-700 bg-[var(--gcs-surface-2)] opacity-50 hover:opacity-100"}`}
            >
              <img src={laneIconUrl(lane)} alt={t(lane)} width={20} height={20} />
            </button>
          );
        })}
      </div>
      {/* Only an entry saved with several lanes before players had one gets here. */}
      {!several && lanes.length > 1 && <span className="text-[11px] text-[#e08585]">{t("onlyOne")}</span>}
    </div>
  );
}
