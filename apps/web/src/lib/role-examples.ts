/**
 * GC-Stats - role-examples
 *
 * A few accounts of an organization with what they can actually do, for the
 * "How it works" panel of the Roles and permissions page (owners only).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { RoleExample } from "@/components/dashboard/org-roles-explainer";
import { applyLinkedPermissions } from "@/lib/dashboard-rbac";
import { listOrganizationAccess } from "@/lib/organization-access-data";
import { listOrganizationRolesWithPermissions } from "@/lib/organization-roles-data";

const MAX_EXAMPLES = 4;

/** Same rule as lib/dashboard-rbac.ts: an owner gets the ceiling, anyone else the union of their roles within it, then the team linked adjustments. */
export async function listRoleExamples(organizationId: number, ceiling: string[], isTeamLinked: boolean): Promise<RoleExample[]> {
  const [grants, roles] = await Promise.all([listOrganizationAccess(organizationId), listOrganizationRolesWithPermissions(organizationId)]);
  const permissionsOfRole = new Map(roles.map((role) => [role.id, role.permissions]));

  // Accounts with the most roles first, they show the union; one owner last.
  const members = grants.filter((grant) => !grant.isOwner).sort((a, b) => b.roleIds.length - a.roleIds.length);
  const examples = [...members.slice(0, MAX_EXAMPLES - 1), ...grants.filter((grant) => grant.isOwner).slice(0, 1)];

  return examples.map((grant) => {
    const held = new Set(grant.roleIds.flatMap((roleId) => permissionsOfRole.get(roleId) ?? []));
    const granted = grant.isOwner ? ceiling : ceiling.filter((permission) => held.has(permission));
    return {
      userId: grant.userId,
      name: grant.username ?? "?",
      isOwner: grant.isOwner,
      roleNames: grant.roleNames,
      permissions: isTeamLinked ? [...applyLinkedPermissions(granted)] : granted,
    };
  });
}
