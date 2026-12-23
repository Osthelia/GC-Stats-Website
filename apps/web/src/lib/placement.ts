/**
 * GC-Stats - placement
 *
 * The text of a final placement, built from the places a rule awards ("5th to 6th"), never typed by hand.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

const PODIUM = ["first", "second", "third"] as const;

/** A translator of the `placement` namespace. */
export type PlacementTranslator = (key: (typeof PODIUM)[number] | "single" | "range", values?: { rank?: number; from?: number; to?: number }) => string;

export function placementLabel(t: PlacementTranslator, from: number, to: number): string {
  if (to > from) return t("range", { from, to });
  const podium = PODIUM[from - 1];
  return podium ? t(podium) : t("single", { rank: from });
}
