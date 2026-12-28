/**
 * GC-Stats - data-explorer access
 *
 * Who can run Data Explorer queries, according to the access mode chosen in
 * /admin, and without an active global suspension or ban. Checked by the page
 * and again by every query. Server only.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { cache } from "react";
import { and, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { apiKeys, organizationAccess, partnerApiAccounts, PERMISSIONS, sanctions, users } from "@gc-stats/db";
import type { ResolvedApiKey } from "@/lib/api/v1/auth";
import { getGlobalAccess, hasAccess } from "@/lib/rbac";
import { getCurrentUserId } from "@/lib/session";
import { partnerAccountOfKey } from "@/lib/partner-api/accounts";
import { accessDenial, explorerTier, type AccessDenial } from "./access-rules";
import { getExplorerConfig } from "./config";
import type { ExplorerTier } from "./config-shared";
import { getExplorerOrgs } from "./org-access";

export type ExplorerAccess = { ok: true; userId: string | null; tier: ExplorerTier } | { ok: false; reason: AccessDenial | "sanctioned" };

/** An active partner key with partner access, their own or one of an organization they have access to. */
async function isApiPartner(userId: string): Promise<boolean> {
  const theirOrgs = db.select({ id: organizationAccess.organizationId }).from(organizationAccess).where(eq(organizationAccess.userId, userId));
  const [key] = await db
    .select({ id: apiKeys.id })
    .from(apiKeys)
    .innerJoin(partnerApiAccounts, partnerAccountOfKey())
    .where(
      and(
        eq(apiKeys.kind, "partner"),
        eq(apiKeys.isActive, true),
        isNull(apiKeys.suspendedAt),
        or(eq(apiKeys.userId, userId), inArray(apiKeys.organizationId, theirOrgs)),
      ),
    )
    .limit(1);
  return key !== undefined;
}

async function isSanctioned(userId: string): Promise<boolean> {
  const now = new Date();
  const [sanction] = await db
    .select({ id: sanctions.id })
    .from(sanctions)
    .where(
      and(
        eq(sanctions.userId, userId),
        isNull(sanctions.teamId),
        isNull(sanctions.revokedAt),
        inArray(sanctions.type, ["suspension", "ban"]),
        sql`${sanctions.startsAt} <= ${now}`,
        or(isNull(sanctions.endsAt), gt(sanctions.endsAt, now)),
      ),
    )
    .limit(1);
  return sanction !== undefined;
}

// Uncached pool: a removed access or a new ban applies to the very next query.
async function userAccess(userId: string | null): Promise<ExplorerAccess> {
  const { accessMode } = await getExplorerConfig();

  let tier: ExplorerTier = "anonymous";
  if (userId) {
    const [sanctioned, rights, [user], orgs, partner] = await Promise.all([
      isSanctioned(userId),
      getGlobalAccess(userId),
      db.select({ enabled: users.dataExplorerEnabled }).from(users).where(eq(users.id, userId)).limit(1),
      getExplorerOrgs(userId),
      isApiPartner(userId),
    ]);
    if (sanctioned) return { ok: false, reason: "sanctioned" };
    tier = explorerTier({
      signedIn: true,
      staff: hasAccess(rights, PERMISSIONS.apiKeysManage),
      invited: Boolean(user?.enabled) || orgs.length > 0 || partner,
    });
  }

  const reason = accessDenial(accessMode, tier);
  return reason ? { ok: false, reason } : { ok: true, userId, tier };
}

export const getExplorerAccess = cache(async (): Promise<ExplorerAccess> => userAccess(await getCurrentUserId()));

/**
 * Access of an API call: the rights of the account that owns the key. A key of
 * an organization has no account, it counts as an API partner, with limits
 * shared by all the keys of that organization.
 */
export async function getExplorerKeyAccess(key: ResolvedApiKey): Promise<ExplorerAccess & { client?: string }> {
  if (key.userId) return userAccess(key.userId);
  const { accessMode } = await getExplorerConfig();
  const tier: ExplorerTier = key.account ? "api" : "user";
  const reason = accessDenial(accessMode, tier);
  if (reason) return { ok: false, reason };
  return { ok: true, userId: null, tier, client: key.account ? `partner:${key.account.id}` : `key:${key.id}` };
}
