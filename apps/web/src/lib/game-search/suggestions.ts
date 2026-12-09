/**
 * GC-Stats - suggestions
 *
 * Which players of a team are offered first to search for one of its games, and in which order games are listed.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

const MATCH_DAY_REACH = 12 * 60 * 60 * 1000;

/** The games of the match day first, newest first in each part. A match without a date has no match day. */
export function orderGames<T extends { startedAt: number }>(games: T[], scheduledAt: number | null): (T & { onMatchDay: boolean })[] {
  return games
    .map((game) => ({ ...game, onMatchDay: scheduledAt !== null && Math.abs(game.startedAt - scheduledAt) <= MATCH_DAY_REACH }))
    .sort((x, y) => Number(y.onMatchDay) - Number(x.onMatchDay) || y.startedAt - x.startedAt);
}

export type HistoryReach = { players: number; limited: number; since: number | null };

/** How many players have an account whose history starts after the match, `since` being the latest such start. */
export function historyReach(accounts: { player: number; oldestAt: number | null }[], scheduledAt: number | null): HistoryReach {
  const short = accounts.filter((account) => scheduledAt !== null && account.oldestAt !== null && account.oldestAt > scheduledAt);
  return {
    players: new Set(accounts.map((account) => account.player)).size,
    limited: new Set(short.map((account) => account.player)).size,
    since: short.length > 0 ? Math.max(...short.map((account) => account.oldestAt!)) : null,
  };
}

export type RosterCandidate = { personId: number; role: string; isStarter: boolean };

export const SUGGESTION_LIMIT = 7;

const SUBSTITUTE_ROLES = new Set(["sub", "stand_in"]);
export const PLAYING_ROLES = ["player", "player-igl", ...SUBSTITUTE_ROLES];

/** The players of the last game first, then the roster with its substitutes last. */
export function orderSuggestions(lastGame: Iterable<number>, roster: RosterCandidate[], limit = SUGGESTION_LIMIT): number[] {
  const isSubstitute = (candidate: RosterCandidate) => !candidate.isStarter || SUBSTITUTE_ROLES.has(candidate.role);
  const playing = roster.filter((candidate) => PLAYING_ROLES.includes(candidate.role)).sort((x, y) => Number(isSubstitute(x)) - Number(isSubstitute(y)));
  return [...new Set([...lastGame, ...playing.map((candidate) => candidate.personId)])].slice(0, limit);
}
