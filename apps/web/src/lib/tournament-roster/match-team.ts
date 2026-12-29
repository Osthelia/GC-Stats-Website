/**
 * GC-Stats - match-team
 *
 * Finds the GCS team a parsed roster names, among teams already loaded.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { teamHandleKey, teamNameKey } from "./keys";

export type MatchableTeam = { id: number; name: string; shortName: string | null; isActive: boolean; isGhost: boolean; twitter: string | null };

export type ResolvedTeam = {
  team: { id: number; name: string } | null;
  /** Several teams match and none could be picked. */
  ambiguous: boolean;
};

/**
 * A team an admin already picked for this text comes first, then the public teams. A ghost team is only looked for
 * when no public one matches, so it is reused instead of created again as a public team.
 */
export function matchTeam(
  parsed: { name: string | null; twitter: string | null },
  teams: MatchableTeam[],
  history: { teamId: number; name: string }[],
  linked: Map<string, number>,
): ResolvedTeam {
  const nameKey = parsed.name ? teamNameKey(parsed.name) : "";
  const handle = parsed.twitter?.toLowerCase() ?? null;

  const linkedId = (handle ? linked.get(teamHandleKey(handle)) : undefined) ?? (nameKey ? linked.get(nameKey) : undefined);
  const linkedTeam = teams.find((team) => team.id === linkedId);
  if (linkedTeam) return { team: { id: linkedTeam.id, name: linkedTeam.name }, ambiguous: false };

  const matchAmong = (pool: MatchableTeam[]): ResolvedTeam => {
    const formerIds = new Set(nameKey ? history.filter((row) => teamNameKey(row.name) === nameKey).map((row) => row.teamId) : []);
    const matches = [
      handle ? pool.filter((team) => team.twitter === handle) : [],
      nameKey ? pool.filter((team) => teamNameKey(team.name) === nameKey) : [],
      pool.filter((team) => formerIds.has(team.id)),
      nameKey ? pool.filter((team) => team.shortName && teamNameKey(team.shortName) === nameKey) : [],
    ];
    for (const found of matches) {
      // The only team among these, or the only active one.
      const active = found.filter((team) => team.isActive);
      const team = found.length === 1 ? found[0]! : active.length === 1 ? active[0]! : null;
      if (team) return { team: { id: team.id, name: team.name }, ambiguous: false };
    }
    return { team: null, ambiguous: matches.some((found) => found.length > 0) };
  };

  const match = matchAmong(teams.filter((team) => !team.isGhost));
  return match.team || match.ambiguous ? match : matchAmong(teams.filter((team) => team.isGhost));
}
