/**
 * GC-Stats - passkey-reset-notice
 *
 * Who gets the one-time notice that their passkeys were reset in the move to Osthelia ID, and when it is hidden.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

/**
 * Stored in `users.preferences` under `passkeyReset`:
 *
 *   { "hadPasskey": true, "dismissedUntil": "2027-01-19T10:00:00.000Z" }
 *
 * - `hadPasskey`: written by the migration import for every user who had a passkey in GC-Stats. Without it (or without
 *   the key) the notice never shows.
 * - `dismissedUntil`: an ISO 8601 time, set by "Not now" to 30 days ahead. The notice is hidden until then.
 * The whole `passkeyReset` key is removed once the user adds a passkey.
 */
export type PasskeyResetPreference = { hadPasskey?: boolean; dismissedUntil?: string };

export const PASSKEY_NOTICE_SNOOZE_DAYS = 30;

export function passkeyNoticeApplies(preferences: unknown, now = new Date()): boolean {
  const stored = (preferences as { passkeyReset?: PasskeyResetPreference } | null)?.passkeyReset;
  if (!stored?.hadPasskey) return false;
  const until = stored.dismissedUntil ? Date.parse(stored.dismissedUntil) : NaN;
  return !(until > now.getTime());
}

export function snoozedUntil(now = new Date()): string {
  return new Date(now.getTime() + PASSKEY_NOTICE_SNOOZE_DAYS * 24 * 60 * 60 * 1000).toISOString();
}
