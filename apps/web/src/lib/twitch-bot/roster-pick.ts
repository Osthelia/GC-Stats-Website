/**
 * GC-Stats - roster-pick
 *
 * Which of a person's open roster entries is their team now. Pure.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

const PLAYER_ROLES = new Set(["player", "player-igl", "sub"]);

export type RosterEntry = { role: string; since: string | null; inactiveSince: string | null };

/** Active before inactive, playing before staff, then the most recently joined. */
export function pickCurrentTeam<T extends RosterEntry>(entries: T[]): T | null {
  const rank = (e: T) => (e.inactiveSince ? 2 : 0) + (PLAYER_ROLES.has(e.role) ? 0 : 1);
  return [...entries].sort((a, b) => rank(a) - rank(b) || (b.since ?? "").localeCompare(a.since ?? ""))[0] ?? null;
}
