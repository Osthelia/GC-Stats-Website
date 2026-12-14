/**
 * GC-Stats - player-pov-candidates
 *
 * Which Twitch channels are watched for the player POVs of an entrant.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */
import { twitchLoginFrom } from "./twitch-login";

export type PovCandidate = { login: string; entrantId: number; personId: number | null };

export type PovCandidateSources = {
  entrants: { id: number; teamId: number | null }[];
  /** Players of the roster locked for the tournament. */
  lockedMembers: { entrantId: number; personId: number }[];
  /** Players currently in a team, used for an entrant without a locked roster. */
  currentMembers: { teamId: number; personId: number }[];
  /** Raw Twitch social value by id. */
  teamTwitch: Map<number, unknown>;
  personTwitch: Map<number, unknown>;
};

/** Candidates by entrant id: the team channel first, then the players, one entry per login. */
export function buildPovCandidates(sources: PovCandidateSources): Map<number, PovCandidate[]> {
  const byEntrant = new Map<number, PovCandidate[]>();

  for (const entrant of sources.entrants) {
    const candidates = new Map<string, PovCandidate>();
    const push = (value: unknown, personId: number | null) => {
      const login = twitchLoginFrom(value);
      if (login && !candidates.has(login)) candidates.set(login, { login, entrantId: entrant.id, personId });
    };

    if (entrant.teamId !== null) push(sources.teamTwitch.get(entrant.teamId), null);

    const locked = sources.lockedMembers.filter((m) => m.entrantId === entrant.id);
    const players = locked.length > 0 ? locked : sources.currentMembers.filter((m) => m.teamId === entrant.teamId);
    for (const player of players) push(sources.personTwitch.get(player.personId), player.personId);

    if (candidates.size > 0) byEntrant.set(entrant.id, [...candidates.values()]);
  }

  return byEntrant;
}
