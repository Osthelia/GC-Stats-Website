/**
 * GC-Stats - data-explorer org-data
 *
 * What the management page of an organization shows: its access rules and the
 * questions it paid this month. Server only.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { dataExplorerOrgGrants, dataExplorerOrgUsages, organizationRoles, organizations, users } from "@gc-stats/db";
import { periodStart, type ExplorerLimit } from "./org-rules";

export type OrgGrantRow = { id: number; userId: string | null; roleId: number | null; label: string; limits: ExplorerLimit[] };
export type OrgUsageRow = { userId: string; username: string | null; platform: number; orgKey: number };

export async function getOrgExplorerSettings(organizationId: number) {
  const [organization] = await db
    .select({ enabled: organizations.dataExplorerEnabled, quota: organizations.dataExplorerMonthlyQuota })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);
  return organization ?? null;
}

export async function listOrgGrants(organizationId: number): Promise<OrgGrantRow[]> {
  const rows = await db
    .select({
      id: dataExplorerOrgGrants.id,
      userId: dataExplorerOrgGrants.userId,
      roleId: dataExplorerOrgGrants.roleId,
      limits: dataExplorerOrgGrants.limits,
      username: users.username,
      roleName: organizationRoles.name,
    })
    .from(dataExplorerOrgGrants)
    .leftJoin(users, eq(users.id, dataExplorerOrgGrants.userId))
    .leftJoin(organizationRoles, eq(organizationRoles.id, dataExplorerOrgGrants.roleId))
    .where(eq(dataExplorerOrgGrants.organizationId, organizationId))
    // The default first, then roles, then accounts.
    .orderBy(sql`(${dataExplorerOrgGrants.userId} is null and ${dataExplorerOrgGrants.roleId} is null) desc`, asc(organizationRoles.name), asc(users.username));
  return rows.map(({ username, roleName, limits, ...row }) => ({ ...row, limits: limits as ExplorerLimit[], label: roleName ?? username ?? "-" }));
}

export async function listOrgUsage(organizationId: number): Promise<OrgUsageRow[]> {
  const platform = sql<number>`sum(${dataExplorerOrgUsages.platformRequestsCount})::int`;
  const orgKey = sql<number>`sum(${dataExplorerOrgUsages.orgKeyRequestsCount})::int`;
  return db
    .select({ userId: dataExplorerOrgUsages.userId, username: users.username, platform, orgKey })
    .from(dataExplorerOrgUsages)
    .innerJoin(users, eq(users.id, dataExplorerOrgUsages.userId))
    .where(and(eq(dataExplorerOrgUsages.organizationId, organizationId), gte(dataExplorerOrgUsages.day, periodStart("month"))))
    .groupBy(dataExplorerOrgUsages.userId, users.username)
    .orderBy(desc(sql`${platform} + ${orgKey}`), asc(users.username));
}
