/**
 * GC-Stats - access-explainer-data
 *
 * What the "How it works" panel needs. Only reads what any member of the
 * organization already sees on the Members and Access pages.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { GameSlug } from "@gc-stats/db/game";
import { getAdminOrganizationMembers } from "@/lib/admin-organizations";
import { listOrganizationAccess } from "@/lib/organization-access-data";
import { listOrganizationMemberRoleLinks, listOrganizationRoles } from "@/lib/organization-roles-data";
import type { ExplainerGrant, ExplainerMember } from "@/lib/access-explainer";

export type ExplainerRule = { memberRole: string; accessRole: string };

export async function getExplainerData(organizationId: number, games: GameSlug[]) {
  const [membersByGame, grants, links, roles] = await Promise.all([
    Promise.all(games.map(async (game) => (await getAdminOrganizationMembers(game, organizationId)).map((member): ExplainerMember => ({ ...member, game })))),
    listOrganizationAccess(organizationId),
    listOrganizationMemberRoleLinks(organizationId),
    listOrganizationRoles(organizationId),
  ]);
  const roleName = new Map(roles.map((role) => [role.id, role.name]));

  return {
    members: membersByGame.flat(),
    // Email is admin only, it never reaches the client.
    grants: grants.map(({ userId, username, isOwner, roleNames }): ExplainerGrant => ({ userId, username, isOwner, roleNames })),
    rules: links.flatMap(({ memberRole, permissionRoleId }): ExplainerRule[] => {
      const accessRole = roleName.get(permissionRoleId);
      return accessRole ? [{ memberRole, accessRole }] : [];
    }),
    roles,
  };
}
