/**
 * GC-Stats - team-side
 *
 * Which Riot team colour played as entrant A, voted by the players known on either side.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

export type TeamColor = "Red" | "Blue";

/** The players tied to each entrant according to one source of truth. */
export type SideSource = { a: Set<number>; b: Set<number> };

/** `certain` is false when too few players agree to apply the colour without an admin. */
export type TeamSideDecision = { color: TeamColor; certain: boolean };

const CERTAIN_PLAYERS = 3;

function voteBySource(source: SideSource, players: { puuid: string; teamId: TeamColor }[], known: Map<string, number>): TeamSideDecision | null {
  const votes = { Red: 0, Blue: 0 };
  for (const player of players) {
    const personId = known.get(player.puuid);
    if (personId === undefined) continue;
    const inA = source.a.has(personId);
    // Listed on both sides, or on neither, says nothing.
    if (inA === source.b.has(personId)) continue;
    votes[inA ? player.teamId : player.teamId === "Red" ? "Blue" : "Red"]++;
  }
  if (votes.Red === votes.Blue) return null;
  const color: TeamColor = votes.Red > votes.Blue ? "Red" : "Blue";
  return { color, certain: votes[color] >= CERTAIN_PLAYERS };
}

/** Sources are given by priority: the first certain one decides, else the first with a majority is suggested. */
export function decideTeamAColor(sources: SideSource[], players: { puuid: string; teamId: TeamColor }[], known: Map<string, number>): TeamSideDecision | null {
  const decisions = sources.map((source) => voteBySource(source, players, known)).filter((decision) => decision !== null);
  return decisions.find((decision) => decision.certain) ?? decisions[0] ?? null;
}
