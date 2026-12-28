/**
 * GC-Stats - qualification-color
 *
 * The colors a rank based qualification rule can take in the standings.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

export const QUALIFICATION_COLORS = ["green", "blue", "orange"] as const;
export type QualificationColor = (typeof QUALIFICATION_COLORS)[number];

export const DEFAULT_QUALIFICATION_COLOR: QualificationColor = "green";

export const QUALIFICATION_COLOR_HEX: Record<QualificationColor, string> = {
  green: "#3fb950",
  blue: "#4c9aff",
  orange: "#f0883e",
};

export function isQualificationColor(value: unknown): value is QualificationColor {
  return typeof value === "string" && (QUALIFICATION_COLORS as readonly string[]).includes(value);
}
