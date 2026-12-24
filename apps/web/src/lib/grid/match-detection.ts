/**
 * GC-Stats - match-detection
 *
 * Pairs the matches of a tournament with the series GRID schedules for it, from the team names and start times. Pure.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { teamNameScore } from "./series-state";

export type GridScheduledSeries = { id: string; startTime: string | null; teams: string[] };
/** `teamA` and `teamB`: every name the team is known under. */
export type DetectableMatch = { id: number; scheduledAt: Date | null; teamA: (string | null)[]; teamB: (string | null)[] };

/** Both teams recognised: the schedules may differ by this much (postponed match, time zone mistake). */
const BOTH_TEAMS_HOURS = 36;
/** A single team recognised (GRID names the other one too differently): the start times must nearly agree. */
const ONE_TEAM_HOURS = 3;

type Candidate = { matchId: number; seriesId: string; teams: number; hours: number; strength: number };

function candidate(match: DetectableMatch, series: GridScheduledSeries): Candidate | null {
  const [x, y] = series.teams;
  if (series.teams.length !== 2) return null;
  const sides = [
    [teamNameScore(x!, match.teamA), teamNameScore(y!, match.teamB)],
    [teamNameScore(x!, match.teamB), teamNameScore(y!, match.teamA)],
  ].map((scores) => ({ teams: scores.filter(Boolean).length, strength: scores[0]! + scores[1]! }));
  const best = sides.sort((a, b) => b.teams - a.teams || b.strength - a.strength)[0]!;

  const start = series.startTime ? Date.parse(series.startTime) : NaN;
  const hours = match.scheduledAt && !Number.isNaN(start) ? Math.abs(match.scheduledAt.getTime() - start) / 3_600_000 : Infinity;
  // Without both start times, only the two names can tell.
  const eligible = best.teams === 2 ? hours <= BOTH_TEAMS_HOURS || hours === Infinity : best.teams === 1 && hours <= ONE_TEAM_HOURS;
  return eligible ? { matchId: match.id, seriesId: series.id, hours, ...best } : null;
}

const compare = (a: Candidate, b: Candidate) => b.teams - a.teams || (a.hours === b.hours ? 0 : a.hours < b.hours ? -1 : 1) || b.strength - a.strength;

/**
 * Series id of each match that can be told apart, surest pairs first. A match or series with two equally good pairs is left
 * out, for an admin to link by hand.
 */
export function detectSeries(matches: DetectableMatch[], series: GridScheduledSeries[]): Map<number, string> {
  const candidates = matches.flatMap((match) => series.map((s) => candidate(match, s)).filter((c) => c !== null)).sort(compare);
  const found = new Map<number, string>();
  const takenSeries = new Set<string>();
  const ambiguous = new Set<number>();

  for (const current of candidates) {
    if (found.has(current.matchId) || ambiguous.has(current.matchId) || takenSeries.has(current.seriesId)) continue;
    const tied = candidates.some(
      (other) =>
        other !== current &&
        compare(other, current) === 0 &&
        !found.has(other.matchId) &&
        !takenSeries.has(other.seriesId) &&
        (other.matchId === current.matchId || other.seriesId === current.seriesId),
    );
    if (tied) {
      ambiguous.add(current.matchId);
      continue;
    }
    found.set(current.matchId, current.seriesId);
    takenSeries.add(current.seriesId);
  }
  return found;
}
