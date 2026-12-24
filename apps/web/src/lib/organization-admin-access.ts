/**
 * GC-Stats - organization-admin-access
 *
 * Staff permissions over organizations. They are held per game, and an
 * organization is listed on one or both games: holding the permission on one of
 * them is enough. Only its members are managed game by game.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { eq } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { organizations } from "@gc-stats/db";
import { GAMES, type GameSlug } from "@gc-stats/db/game";
import { getGlobalAccess, hasAccess, requireActorAccess, type CurrentUserAccess } from "@/lib/rbac";

/** The games of an organization, every game when it is listed on none. */
export function organizationGames(games: readonly string[]): GameSlug[] {
  const known = GAMES.filter((game) => games.includes(game));
  return known.length > 0 ? known : [...GAMES];
}

/** The games among `games` on which the user holds `permission`. */
export async function gamesWithPermission(userId: string, permission: string, games: readonly GameSlug[] = GAMES): Promise<GameSlug[]> {
  const access = await Promise.all(games.map((game) => getGlobalAccess(userId, game)));
  return games.filter((_, i) => hasAccess(access[i]!, permission));
}

export async function canOnOrganization(userId: string, permission: string, games: readonly string[]): Promise<boolean> {
  return (await gamesWithPermission(userId, permission, organizationGames(games))).length > 0;
}

/** Server action check for a change to a whole organization. */
export async function requireOrganizationActor(permission: string, organizationId: number): Promise<CurrentUserAccess> {
  const access = await requireActorAccess();
  const [row] = await db.select({ games: organizations.games }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  if (!(await canOnOrganization(access.userId, permission, row?.games ?? []))) throw new Error("Not authorized");
  return access;
}
