/**
 * GC-Stats - twitch-login
 *
 * Socials and stream channels store a Twitch link, the Helix API expects the
 * channel login alone.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

const LOGIN_RE = /^[a-z0-9_]{1,25}$/;
const TWITCH_URL_RE = /^(?:https?:\/\/)?(?:(?:www|m)\.)?twitch\.tv\/([^/?#]+)/;

/** Lowercased login of a Twitch link or bare login, null for anything else (other site, short link). */
export function twitchLoginFrom(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  const login = TWITCH_URL_RE.exec(trimmed)?.[1] ?? trimmed;
  return LOGIN_RE.test(login) ? login : null;
}
