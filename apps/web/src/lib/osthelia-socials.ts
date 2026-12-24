/**
 * GC-Stats - osthelia-socials
 *
 * Converts the socials of an Osthelia profile (an ordered list of platform and handle) to the form GC-Stats edits (a link per platform) and back, keeping the platforms other sites stored.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { USER_SOCIAL_KEYS } from "@/lib/user-profile-validation";

export type SocialLink = { platform: string; handle: string };

const known = new Set<string>(USER_SOCIAL_KEYS);

/** The links the form edits: only GC-Stats' platforms. */
export function socialsToForm(socials: readonly SocialLink[]): Record<string, string> {
  return Object.fromEntries(socials.filter(({ platform }) => known.has(platform)).map(({ platform, handle }) => [platform, handle]));
}

/**
 * The list to save: the form's links in the form's order, after the platforms this site doesn't edit, which stay as
 * they are because saving replaces the whole list.
 */
export function socialsFromForm(previous: readonly SocialLink[], form: Record<string, string>): SocialLink[] {
  const others = previous.filter(({ platform }) => !known.has(platform));
  const edited = USER_SOCIAL_KEYS.flatMap((platform) => (form[platform]?.trim() ? [{ platform, handle: form[platform].trim() }] : []));
  return [...others, ...edited];
}
