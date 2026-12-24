/**
 * GC-Stats - token-resolve
 *
 * Validates a Bearer access token from an Authorization header: an Osthelia ID
 * access token for GC-Stats' API, or one GC-Stats issued itself (until its own
 * OAuth server is retired). GC-Stats' own tokens are looked up on every call,
 * never cached: a revoked token must stop working immediately on every replica.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { oauthAccessTokens, oauthClients, users } from "@gc-stats/db";
import { ostheliaServer } from "@/lib/osthelia";
import { syncMemberships } from "@/lib/osthelia-organizations";
import { mirrorOstheliaUser } from "@/lib/osthelia-user-mirror";
import { hashOpaqueToken } from "@/lib/oauth/token-crypto";
import { parseScopeParam } from "@/lib/oauth/scope-list";
import type { OAuthScope } from "@/lib/oauth/scopes";

export type ResolvedAccessToken = { userId: string; scopes: OAuthScope[] };

async function lookupAccessToken(hash: string): Promise<ResolvedAccessToken | null> {
  const [row] = await db
    .select({
      userId: oauthAccessTokens.userId,
      clientId: oauthAccessTokens.clientId,
      scopes: oauthAccessTokens.scopes,
      expiresAt: oauthAccessTokens.expiresAt,
      revokedAt: oauthAccessTokens.revokedAt,
    })
    .from(oauthAccessTokens)
    // A deactivated client's tokens stop working right away, not at expiry.
    .innerJoin(oauthClients, and(eq(oauthClients.id, oauthAccessTokens.clientId), eq(oauthClients.isActive, true)))
    .where(eq(oauthAccessTokens.tokenHash, hash))
    .limit(1);

  const valid = row && !row.revokedAt && row.expiresAt.getTime() > Date.now();
  const resolved = valid ? { userId: row.userId, scopes: row.scopes as OAuthScope[] } : null;
  return resolved;
}

/**
 * An Osthelia ID access token: signed by Osthelia ID, for GC-Stats' API (OSTHELIA_ID_API_AUDIENCE) and unexpired. A
 * user GC-Stats hasn't seen yet is copied first, so that what the token is used for can refer to the user's row.
 */
async function verifyOstheliaToken(token: string): Promise<ResolvedAccessToken | null> {
  const audience = process.env.OSTHELIA_ID_API_AUDIENCE;
  if (!audience) return null;
  const claims = await ostheliaServer.verifyAccessToken(token, { audience });
  if (!claims) return null;
  const [known] = await db.select({ id: users.id }).from(users).where(eq(users.id, claims.sub)).limit(1);
  if (!known) {
    const [profile] = await ostheliaServer.profiles.byIds([claims.sub]);
    if (!profile) return null;
    await mirrorOstheliaUser(profile);
    await syncMemberships(profile.id, profile.organizations);
  }
  return { userId: claims.sub, scopes: parseScopeParam(claims.scope) };
}

/** Validates a `Bearer` access token from an Authorization header — returns `null` when missing/unknown/expired/revoked. */
export async function resolveAccessToken(request: Request): Promise<ResolvedAccessToken | null> {
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  // Osthelia ID's access tokens are JWTs; the tokens GC-Stats issues are opaque, without dots.
  if (token.split(".").length === 3) return verifyOstheliaToken(token);
  return lookupAccessToken(hashOpaqueToken(token));
}
