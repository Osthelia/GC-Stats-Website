/**
 * GC-Stats - admin-partner-accounts
 *
 * Partner API accounts listed on /admin/api-keys.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { asc, eq, sql } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { apiKeys, organizations, partnerApiAccounts, users } from "@gc-stats/db";
import { partnerAccountOfKey, type ApiKeyOwner } from "@/lib/partner-api/accounts";

export type AdminPartnerAccountRow = {
  id: number;
  owner: ApiKeyOwner;
  ownerName: string;
  rateLimit: number | null;
  keyCount: number;
};

export async function listAdminPartnerAccounts(): Promise<AdminPartnerAccountRow[]> {
  const rows = await db
    .select({
      id: partnerApiAccounts.id,
      userId: partnerApiAccounts.userId,
      organizationId: partnerApiAccounts.organizationId,
      username: users.username,
      organizationName: organizations.name,
      rateLimit: partnerApiAccounts.rateLimit,
      keyCount: sql<number>`(select count(*)::int from ${apiKeys} where ${apiKeys.kind} = 'partner' and ${apiKeys.deletedAt} is null and ${partnerAccountOfKey()})`,
    })
    .from(partnerApiAccounts)
    .leftJoin(users, eq(users.id, partnerApiAccounts.userId))
    .leftJoin(organizations, eq(organizations.id, partnerApiAccounts.organizationId))
    .orderBy(asc(partnerApiAccounts.id));

  return rows.map((r) => ({
    id: r.id,
    owner: r.userId !== null ? { type: "user", userId: r.userId } : { type: "organization", organizationId: r.organizationId! },
    ownerName: (r.userId !== null ? r.username : r.organizationName) ?? r.userId ?? `#${r.organizationId}`,
    rateLimit: r.rateLimit,
    keyCount: r.keyCount,
  }));
}
