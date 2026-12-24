/**
 * GC-Stats - data-explorer use-member-label
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { TRANSLATED_MEMBERS } from "@/lib/data-explorer/types";

/** Label of a measure or dimension. A member added to Cube before its translation shows its own name. */
export function useMemberLabel(): (name: string) => string {
  const t = useTranslations("dataExplorer.members");
  return (name) => (TRANSLATED_MEMBERS.includes(name) ? t(name) : name.replace(/_/g, " "));
}
