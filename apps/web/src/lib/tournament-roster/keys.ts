/**
 * GC-Stats - keys
 *
 * Keys under which a team named by an outside source is remembered.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { stripAccents } from "@/lib/search-typo";

/** Case, accents, spaces and punctuation don't change which team is meant. */
export function teamNameKey(name: string): string {
  return stripAccents(name.toLowerCase()).replace(/[^\p{L}\p{N}]/gu, "");
}

export function teamHandleKey(handle: string): string {
  return `@${handle.toLowerCase()}`;
}
