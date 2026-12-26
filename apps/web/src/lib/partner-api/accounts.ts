/**
 * GC-Stats - partner-api accounts
 *
 * Partner access of an account or organization: its per minute budget, shared by all its partner keys.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { eq, or } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { apiKeys, partnerApiAccounts } from "@gc-stats/db";

export type ApiKeyOwner = { type: "user"; userId: string } | { type: "organization"; organizationId: number };
export type PartnerAccount = { id: number; rateLimit: number | null };

/** Join condition between a partner key and the account of its owner (the key has exactly one of the two owners). */
export const partnerAccountOfKey = () => or(eq(partnerApiAccounts.userId, apiKeys.userId), eq(partnerApiAccounts.organizationId, apiKeys.organizationId))!;

export const accountOwnerCondition = (owner: ApiKeyOwner) =>
  owner.type === "user" ? eq(partnerApiAccounts.userId, owner.userId) : eq(partnerApiAccounts.organizationId, owner.organizationId);

export const keyOwnerCondition = (owner: ApiKeyOwner) =>
  owner.type === "user" ? eq(apiKeys.userId, owner.userId) : eq(apiKeys.organizationId, owner.organizationId);

/** `null` when the owner has no partner access. */
export async function getPartnerAccount(owner: ApiKeyOwner): Promise<PartnerAccount | null> {
  const [row] = await db
    .select({ id: partnerApiAccounts.id, rateLimit: partnerApiAccounts.rateLimit })
    .from(partnerApiAccounts)
    .where(accountOwnerCondition(owner))
    .limit(1);
  return row ?? null;
}
