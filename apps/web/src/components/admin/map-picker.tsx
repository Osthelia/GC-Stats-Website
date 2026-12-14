/**
 * GC-Stats - map-picker
 *
 * Searchable map select. A map can only be picked or banned once per veto, so the maps already used on another row are left out (Unknown is exempt).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { AdminSelectField } from "@/components/admin/admin-select-field";
import { MAP_OPTIONS, MAP_UNKNOWN } from "@/lib/valorant-maps";

const CLEAR = "";

export function MapPicker({
  id,
  value,
  onChange,
  excludedMaps,
  placeholder,
  clearLabel,
  unknownLabel,
  searchPlaceholder,
  noResultsLabel,
  disabled,
  invalid,
  allowClear = true,
}: {
  id?: string;
  value: string | null;
  /** Receives the map name, or "none" when the choice is cleared. */
  onChange: (mapName: string) => void;
  excludedMaps: string[];
  placeholder: string;
  /** Only used when `allowClear` is true. */
  clearLabel?: string;
  unknownLabel: string;
  searchPlaceholder: string;
  noResultsLabel: string;
  disabled?: boolean;
  invalid?: boolean;
  /** False for a required field (map creation or edit): Unknown already covers "not decided yet", so no empty choice is offered. */
  allowClear?: boolean;
}) {
  const excluded = new Set(excludedMaps.filter((m) => m !== MAP_UNKNOWN));
  const maps = MAP_OPTIONS.filter((m) => !excluded.has(m) || m === value).map((m) => ({ value: m, label: m === MAP_UNKNOWN ? unknownLabel : m }));

  return (
    <AdminSelectField
      id={id}
      value={value ?? CLEAR}
      options={allowClear ? [{ value: CLEAR, label: clearLabel ?? placeholder }, ...maps] : maps}
      onValueChange={(next) => onChange(next === CLEAR ? "none" : next)}
      labels={{ placeholder, search: searchPlaceholder, empty: noResultsLabel }}
      invalid={invalid}
      disabled={disabled}
      className="w-full"
    />
  );
}
