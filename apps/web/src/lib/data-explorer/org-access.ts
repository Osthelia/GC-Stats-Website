/**
 * GC-Stats - data-explorer org-access
 *
 * The organizations a user may spend questions of, from their real dashboard
 * access (never the site admin override) and the rules of each. Server only.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, asc, eq, inArray } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { dataExplorerOrgGrants, organizationAccess, organizationAccessRoles, organizations } from "@gc-stats/db";
import { matchingRules, type ExplorerLimit, type OrgGrant } from "./org-rules";

export type ExplorerOrg = { organizationId: number; name: string; quota: number; rules: ExplorerLimit[][] };

export async function getExplorerOrgs(userId: string): Promise<ExplorerOrg[]> {
  const rows = await db
    .select({
      organizationId: organizations.id,
      name: organizations.name,
      quota: organizations.dataExplorerMonthlyQuota,
      isOwner: organizationAccess.isOwner,
    })
    .from(organizationAccess)
    .innerJoin(organizations, eq(organizations.id, organizationAccess.organizationId))
    .where(and(eq(organizationAccess.userId, userId), eq(organizations.dataExplorerEnabled, true)))
    .orderBy(asc(organizations.id));
  if (rows.length === 0) return [];

  const [roles, grants] = await Promise.all([
    db
      .select({ organizationId: organizationAccessRoles.organizationId, roleId: organizationAccessRoles.roleId })
      .from(organizationAccessRoles)
      .where(
        and(
          eq(organizationAccessRoles.userId, userId),
          inArray(
            organizationAccessRoles.organizationId,
            rows.map((r) => r.organizationId),
          ),
        ),
      ),
    db
      .select()
      .from(dataExplorerOrgGrants)
      .where(
        inArray(
          dataExplorerOrgGrants.organizationId,
          rows.map((r) => r.organizationId),
        ),
      ),
  ]);

  return rows.flatMap((row) => {
    const rules = matchingRules(grants.filter((g) => g.organizationId === row.organizationId) as OrgGrant[], {
      userId,
      isOwner: row.isOwner,
      roleIds: roles.filter((r) => r.organizationId === row.organizationId).map((r) => r.roleId),
    });
    return rules.length > 0 ? [{ organizationId: row.organizationId, name: row.name, quota: row.quota, rules }] : [];
  });
}
