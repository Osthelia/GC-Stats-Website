/**
 * GC-Stats - open-coverage removals
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Snapshot } from "@osthelia/open-coverage";

/**
 * Members of a tournament roster the site no longer lists for this team: only people known from the site,
 * and only when it publishes a roster, an empty one says nothing.
 */
export function goneMembers<T extends { personId: number }>(
  snapshot: Snapshot,
  externalTeamId: string,
  mappings: { player: Map<string, number> },
  members: T[],
): T[] {
  const roster = snapshot.teams.find((t) => t.team.id === externalTeamId)?.roster ?? [];
  if (roster.length === 0) return [];
  const played = snapshot.results.flatMap((r) => [...r.players, ...r.games.flatMap((g) => g.players)]).filter((p) => p.teamId === externalTeamId);
  const listed = new Set([...roster, ...played].map((p) => mappings.player.get(p.playerId)));
  const fromSite = new Set(mappings.player.values());
  return members.filter((m) => fromSite.has(m.personId) && !listed.has(m.personId));
}

/** Groups to delete: not sent by the site anymore, empty, and with no child group that stays. Children come first. */
export function removableContainers(containers: { id: number; parentId: number | null }[], kept: Set<number>, occupied: Set<number | null>): number[] {
  const gone: number[] = [];
  let found = true;
  while (found) {
    found = false;
    for (const { id } of containers) {
      if (kept.has(id) || occupied.has(id) || gone.includes(id)) continue;
      if (containers.some((c) => c.parentId === id && !gone.includes(c.id))) continue;
      gone.push(id);
      found = true;
    }
  }
  return gone;
}
