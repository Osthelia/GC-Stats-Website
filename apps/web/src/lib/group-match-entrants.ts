/**
 * GC-Stats - group-match-entrants
 *
 * Which teams can be picked when adding matches to a group, and how many
 * matches a full round of that group holds.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { AdminContainerRow, AdminEntrantRow } from "@/lib/admin-tournament-detail";

/** Teams of the group, or every team of the tournament while the group has none. */
export function groupMatchEntrants(container: Pick<AdminContainerRow, "groupEntryEntrantIds">, entrants: AdminEntrantRow[]): AdminEntrantRow[] {
  if (container.groupEntryEntrantIds.length === 0) return entrants;
  const inGroup = new Set(container.groupEntryEntrantIds);
  return entrants.filter((e) => inGroup.has(e.id));
}

/** One match per pair of teams (6 or 7 teams = 3 matches), at least 1. */
export function matchesPerRound(teamCount: number): number {
  return Math.max(1, Math.floor(teamCount / 2));
}
