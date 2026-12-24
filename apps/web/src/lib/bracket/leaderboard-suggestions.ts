/**
 * GC-Stats - leaderboard-suggestions
 *
 * Reads the final placements out of the shape of a bracket, from its matches and links alone, so it works whatever
 * the containers are named. A known bracket is one connected graph with a single final, plus at most one 3rd place
 * match: single, double and triple elimination. A GSL group or a play-in has several deciding matches and is left out.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

export type LeaderboardMatch = { id: number; hasBye: boolean };
export type LeaderboardEdge = { fromMatchId: number; fromResult: "winner" | "loser"; toMatchId: number };
export type LeaderboardPlacement = { matchId: number; outcome: "winner" | "loser"; placement: number; placementTo: number };

/** Splits matches into the graphs their links form. */
export function connectedBrackets<M extends LeaderboardMatch>(matches: M[], edges: LeaderboardEdge[]): M[][] {
  const parent = new Map(matches.map((m) => [m.id, m.id]));
  const find = (id: number): number => {
    const next = parent.get(id)!;
    if (next === id) return id;
    const root = find(next);
    parent.set(id, root);
    return root;
  };
  for (const e of edges) {
    if (parent.has(e.fromMatchId) && parent.has(e.toMatchId)) parent.set(find(e.fromMatchId), find(e.toMatchId));
  }
  const groups = new Map<number, M[]>();
  for (const m of matches) {
    const root = find(m.id);
    groups.set(root, [...(groups.get(root) ?? []), m]);
  }
  return [...groups.values()];
}

export type StageMatch = LeaderboardMatch & { entrantAId: number | null; entrantBId: number | null; winnerId: number | null };

/**
 * A 3rd place match is often kept in a container of its own, with no link from the semifinals. Returns the loser
 * links that are missing when a stage is one bracket plus one lone match that can only be that match: its teams,
 * when known, are semifinal losers (any semifinalist while the semifinal is undecided).
 */
export function missingThirdPlaceEdges(stageMatches: StageMatch[], edges: LeaderboardEdge[]): LeaderboardEdge[] {
  const brackets = connectedBrackets(stageMatches, edges);
  const lone = brackets.find((b) => b.length === 1)?.[0];
  const main = brackets.find((b) => b.length > 1);
  if (brackets.length !== 2 || !lone || !main) return [];

  const placements = suggestPlacements(main, edges);
  const finalId = placements?.[0]?.matchId;
  // A bracket with its own 3rd place match already decides 4th place.
  if (finalId === undefined || placements!.some((p) => p.outcome === "winner" && p.placement === 3)) return [];
  const semiIds = new Set(edges.filter((e) => e.toMatchId === finalId && e.fromResult === "winner").map((e) => e.fromMatchId));
  const semis = main.filter((m) => semiIds.has(m.id));
  if (semis.length !== 2 || edges.some((e) => semiIds.has(e.fromMatchId) && e.fromResult === "loser")) return [];

  const candidates = new Set(semis.flatMap((m) => [m.entrantAId, m.entrantBId].filter((id) => id !== null && id !== m.winnerId)));
  const teams = [lone.entrantAId, lone.entrantBId].filter((id) => id !== null);
  if (teams.some((id) => !candidates.has(id))) return [];
  return semis.map((m) => ({ fromMatchId: m.id, fromResult: "loser", toMatchId: lone.id }));
}

/** The placements of one bracket (one of `connectedBrackets`), null when its shape is not a known one. */
export function suggestPlacements(matches: LeaderboardMatch[], edges: LeaderboardEdge[]): LeaderboardPlacement[] | null {
  const ids = new Set(matches.map((m) => m.id));
  const own = edges.filter((e) => ids.has(e.fromMatchId) && ids.has(e.toMatchId));
  const winnerTo = new Map(own.filter((e) => e.fromResult === "winner").map((e) => [e.fromMatchId, e.toMatchId]));
  const loserDrops = new Set(own.filter((e) => e.fromResult === "loser").map((e) => e.fromMatchId));

  const terminals = matches.filter((m) => !winnerTo.has(m.id));
  const thirdPlace = terminals.filter((m) => {
    const incoming = own.filter((e) => e.toMatchId === m.id);
    return incoming.length > 0 && incoming.every((e) => e.fromResult === "loser");
  });
  const finals = terminals.filter((m) => !thirdPlace.includes(m));
  const final = finals[0];
  if (!final || finals.length !== 1 || thirdPlace.length > 1) return null;

  // Matches still to win before the title, from each match. Infinity marks a path that never reaches the final.
  const depths = new Map<number, number>([[final.id, 0]]);
  const depth = (id: number, seen: Set<number>): number => {
    const known = depths.get(id);
    if (known !== undefined) return known;
    const next = winnerTo.get(id);
    const value = next === undefined || seen.has(id) ? Infinity : depth(next, seen.add(id)) + 1;
    depths.set(id, value);
    return value;
  };

  const out: LeaderboardPlacement[] = [];
  const single = (matchId: number, outcome: "winner" | "loser", placement: number) => out.push({ matchId, outcome, placement, placementTo: placement });
  single(final.id, "winner", 1);
  single(final.id, "loser", 2);

  let next = 3;
  const third = thirdPlace[0];
  if (third) {
    single(third.id, "winner", 3);
    single(third.id, "loser", 4);
    next = 5;
  }

  // Everyone else is out on a loss with nowhere to drop to. A bye has no loser.
  const byDepth = new Map<number, number[]>();
  for (const m of matches) {
    if (m === final || m === third || m.hasBye || loserDrops.has(m.id)) continue;
    const d = depth(m.id, new Set());
    if (!Number.isFinite(d)) return null;
    byDepth.set(d, [...(byDepth.get(d) ?? []), m.id]);
  }
  for (const [, matchIds] of [...byDepth].sort(([a], [b]) => a - b)) {
    const last = next + matchIds.length - 1;
    for (const matchId of matchIds.sort((a, b) => a - b)) out.push({ matchId, outcome: "loser", placement: next, placementTo: last });
    next = last + 1;
  }
  return out;
}
