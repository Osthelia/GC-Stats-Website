/**
 * GC-Stats - placement-en
 *
 * English placement text for the public API, which is not localized.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { createTranslator } from "next-intl";
import en from "@/messages/en.json";
import { placementLabel, type PlacementTranslator } from "@/lib/placement";

const t = createTranslator({ locale: "en", messages: en, namespace: "placement" }) as PlacementTranslator;

export function englishPlacementLabel(from: number, to: number): string {
  return placementLabel(t, from, to);
}
