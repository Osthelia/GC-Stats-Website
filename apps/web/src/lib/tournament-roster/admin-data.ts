/**
 * GC-Stats - admin-data
 *
 * The entrants of a tournament with their saved rosters, for the admin roster page.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { asc, eq, inArray } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { gameTables } from "@gc-stats/db";
import type { GameSlug } from "@gc-stats/db/game";
import { displayRosterRole } from "@/lib/roster-roles";

export type RosterEntrant = {
  id: number;
  displayName: string;
  team: { id: number; name: string } | null;
  members: { personId: number; handle: string; role: string }[];
};

export async function listEntrantRosters(game: GameSlug, tournamentId: number): Promise<RosterEntrant[]> {
  const { entrants, entrantMembers, teams, people } = gameTables(game);
  const rows = await db
    .select({ id: entrants.id, displayName: entrants.displayName, teamId: entrants.teamId, teamName: teams.name })
    .from(entrants)
    .leftJoin(teams, eq(teams.id, entrants.teamId))
    .where(eq(entrants.tournamentId, tournamentId))
    .orderBy(asc(entrants.seed), asc(entrants.id));
  if (rows.length === 0) return [];

  const members = await db
    .select({ entrantId: entrantMembers.entrantId, personId: entrantMembers.personId, role: entrantMembers.role, handle: people.handle })
    .from(entrantMembers)
    .innerJoin(people, eq(people.id, entrantMembers.personId))
    .where(
      inArray(
        entrantMembers.entrantId,
        rows.map((row) => row.id),
      ),
    )
    .orderBy(asc(entrantMembers.id));

  return rows.map((row) => ({
    id: row.id,
    displayName: row.displayName,
    team: row.teamId !== null && row.teamName !== null ? { id: row.teamId, name: row.teamName } : null,
    members: members
      .filter((member) => member.entrantId === row.id)
      .map(({ personId, handle, role }) => ({ personId, handle, role: displayRosterRole(game, role) })),
  }));
}
