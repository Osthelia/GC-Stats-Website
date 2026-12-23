/**
 * GC-Stats - osthelia-account
 *
 * What GC-Stats does when Osthelia ID ends a user's sessions. It runs from the webhook and is safe to run again.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { eq } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { users } from "@gc-stats/db";
import { revokeOAuthTokens } from "@/lib/oauth/revoke-tokens";

/**
 * Webhook `sessions.revoked`. Osthelia ID sessions are checked on every request, so nothing is cached here; what is
 * left are the site's own credentials: old Auth.js cookies (rejected once `sessionsInvalidatedAt` is newer) and the
 * OAuth tokens GC-Stats issued to other apps.
 */
export async function revokeSiteSessions(userId: string): Promise<void> {
  await db.update(users).set({ sessionsInvalidatedAt: new Date() }).where(eq(users.id, userId));
  await revokeOAuthTokens({ userId });
}
