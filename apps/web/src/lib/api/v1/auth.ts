/**
 * GC-Stats - auth
 *
 * Resolves the `x-api-key` header against `api_key` for /api/v1 routes.
 * Looked up on every request, never cached: several replicas run side by side,
 * so a disabled or rotated key must stop working on all of them at once.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */
import { eq } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { apiKeys, partnerApiAccounts } from "@gc-stats/db";
import { hashApiKey } from "@/lib/api-key-crypto";
import { partnerAccountOfKey, type PartnerAccount } from "@/lib/partner-api/accounts";
export type ResolvedApiKey = {
  id: number;
  clientName: string;
  rateLimit: number | null;
  kind: "partner" | "public";
  userId: string | null;
  scopes: string[];
  /** Partner access of the key's owner, `null` for public keys and for owners whose access was removed. */
  account: PartnerAccount | null;
};
/** A suspended key is told so instead of getting a plain 401. */
export type ApiKeyLookup = ResolvedApiKey | { suspended: true } | null;
async function lookupApiKey(hash: string): Promise<ApiKeyLookup> {
  const [row] = await db
    .select({
      id: apiKeys.id,
      clientName: apiKeys.clientName,
      rateLimit: apiKeys.rateLimit,
      isActive: apiKeys.isActive,
      kind: apiKeys.kind,
      userId: apiKeys.userId,
      scopes: apiKeys.scopes,
      suspendedAt: apiKeys.suspendedAt,
      accountId: partnerApiAccounts.id,
      accountRateLimit: partnerApiAccounts.rateLimit,
    })
    .from(apiKeys)
    .leftJoin(partnerApiAccounts, partnerAccountOfKey())
    .where(eq(apiKeys.keyHash, hash))
    .limit(1);
  if (!row) return null;
  if (row.suspendedAt) return { suspended: true };
  if (!row.isActive) return null;
  const kind = row.kind === "public" ? "public" : "partner";
  const account = kind === "partner" && row.accountId !== null ? { id: row.accountId, rateLimit: row.accountRateLimit } : null;
  return { id: row.id, clientName: row.clientName, rateLimit: row.rateLimit, kind, userId: row.userId, scopes: row.scopes, account };
}
/** Validates the `x-api-key` header against `api_key`, `null` when missing, unknown or inactive. */
export async function resolveApiKey(request: Request): Promise<ApiKeyLookup> {
  const rawKey = request.headers.get("x-api-key");
  if (!rawKey) return null;
  return lookupApiKey(hashApiKey(rawKey));
}
