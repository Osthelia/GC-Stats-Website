/**
 * GC-Stats - user-pronouns
 *
 * Account pronouns are free text. The values the site offers have translated labels (the keys of
 * `pronounsOption` in the messages); anything else is shown as written.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

const LABEL_KEYS: Record<string, "0" | "1" | "2" | "3" | "4"> = { "she/her": "0", "he/him": "1", "they/them": "2", "she/they": "3", "he/they": "4" };

/** The `pronounsOption` message key of a stored value, null when it has no translated label. */
export function pronounLabelKey(pronouns: string): "0" | "1" | "2" | "3" | "4" | null {
  return LABEL_KEYS[pronouns.trim().toLowerCase()] ?? null;
}
