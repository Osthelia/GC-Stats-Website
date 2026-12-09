/**
 * GC-Stats - checks
 *
 * What makes a Riot game the one of a map: each condition on its own, then whether the game can be imported,
 * needs an admin, or is not the right one.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { normalizeRoundKills, type RiotMatchDto } from "@gc-stats/map-stats-engine";

export type CheckId = "searchPlayer" | "mapName" | "gameType" | "score" | "rounds" | "knownPlayers" | "timing" | "players" | "fetch";

/** `detail` holds the figures shown beside the check. */
export type CheckResult = { id: CheckId; passed: boolean; detail?: Record<string, string | number> };

export type FetchOutcome = "auto" | "review" | "ignore";

const MINUTE = 60_000;
const ROUNDS_TO_WIN = 13;
const EARLY_START = 5 * MINUTE;
const LATE_START = 20 * MINUTE;
// A previous game can be reported as ending a moment after the next one starts.
const END_TOLERANCE = 1 * MINUTE;
const PLAYERS_PER_TEAM = 3;
const FEWEST_PLAYERS = 3;

/** A custom game of the standard mode, played to its end. */
export function isStandardGame(match: RiotMatchDto): boolean {
  const { queueId, gameMode, isCompleted } = match.matchInfo;
  return !queueId && !!gameMode?.includes("/Bomb/") && isCompleted;
}

/** 13 rounds against 11 at most, or two rounds ahead in overtime. */
export function isCoherentScore(first: number, second: number): boolean {
  const high = Math.max(first, second);
  const low = Math.min(first, second);
  if (high === ROUNDS_TO_WIN) return low <= ROUNDS_TO_WIN - 2;
  return high > ROUNDS_TO_WIN && high - low === 2;
}

/** Every round of the score is there once, with a winner and, unless surrendered, kills. */
export function areRoundsLogical(match: RiotMatchDto): boolean {
  const wins = { Red: 0, Blue: 0 };
  const numbers = new Set<number>();
  for (const round of match.roundResults) {
    if (round.winningTeam !== "Red" && round.winningTeam !== "Blue") return false;
    wins[round.winningTeam]++;
    numbers.add(round.roundNum);
    const surrendered = round.roundResultCode?.toLowerCase() === "surrendered";
    if (!surrendered && normalizeRoundKills(round).length === 0) return false;
  }
  if (numbers.size !== match.roundResults.length || [...numbers].some((n) => n < 0 || n >= numbers.size)) return false;
  return match.teams.every((team) => (team.teamId !== "Red" && team.teamId !== "Blue") || team.roundsWon === wins[team.teamId]);
}

/**
 * A game following others starts within 20 minutes of one of their ends. The first of a day starts around the
 * scheduled time.
 */
export function isOnTime(startedAt: number, scheduledAt: number, previousEnds: number[]): boolean {
  if (previousEnds.length === 0) return startedAt >= scheduledAt - EARLY_START && startedAt <= scheduledAt + LATE_START;
  return previousEnds.some((end) => startedAt >= end - END_TOLERANCE && startedAt <= end + LATE_START);
}

/** Who played lately for a team, and its roster when the team page can be trusted (null otherwise). */
export type TeamReference = { recent: Set<number>; saneRoster: Set<number> | null };

export type PlayerMatch = { passed: boolean; a: number; b: number; hasReference: boolean };

/** Latest games of both teams when both have some, their rosters otherwise. */
export function matchPlayers(participants: number[], a: TeamReference, b: TeamReference): PlayerMatch {
  const useRecent = a.recent.size > 0 && b.recent.size > 0;
  const setA = useRecent ? a.recent : a.saneRoster;
  const setB = useRecent ? b.recent : b.saneRoster;
  if (!setA || !setB) return { passed: false, a: 0, b: 0, hasReference: false };
  const inA = participants.filter((id) => setA.has(id) && !setB.has(id)).length;
  const inB = participants.filter((id) => setB.has(id) && !setA.has(id)).length;
  return { passed: inA >= PLAYERS_PER_TEAM && inB >= PLAYERS_PER_TEAM, a: inA, b: inB, hasReference: true };
}

const ROSTER_MIN = 5;
const ROSTER_MAX = 6;
const ROSTER_MAX_AGE_YEARS = 3;

/** A team page looks up to date with five or six current players, none listed for years. */
export function isSaneRoster(joinDates: Date[], now: Date): boolean {
  const oldest = new Date(now);
  oldest.setUTCFullYear(oldest.getUTCFullYear() - ROSTER_MAX_AGE_YEARS);
  return joinDates.length >= ROSTER_MIN && joinDates.length <= ROSTER_MAX && joinDates.every((date) => date >= oldest);
}

const RULED_OUT_BY: CheckId[] = ["mapName", "gameType", "score", "rounds"];

export function decideOutcome(checks: CheckResult[], players: PlayerMatch): FetchOutcome {
  const failed = new Set(checks.filter((check) => !check.passed).map((check) => check.id));
  if (failed.size === 0) return "auto";
  if (RULED_OUT_BY.some((id) => failed.has(id))) return "ignore";
  if (players.hasReference && players.a + players.b < FEWEST_PLAYERS) return "ignore";
  // Nothing ties the game to these teams, neither its time nor its players.
  if (failed.has("timing") && failed.has("players")) return "ignore";
  return "review";
}
