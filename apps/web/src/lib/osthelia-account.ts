/**
 * GC-Stats - osthelia-account
 *
 * What GC-Stats does when Osthelia ID ends a user's sessions or deletes the account. Both run from its webhooks and
 * are safe to run again for the same user.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { eq } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { users } from "@gc-stats/db";
import { revokeOAuthTokens } from "@/lib/oauth/revoke-tokens";
import { logAccountActivity } from "@/lib/account-activity-log";

/**
 * Webhook `sessions.revoked`. Osthelia ID sessions are checked on every request, so nothing is cached here; what is
 * left are the site's own credentials: old Auth.js cookies (rejected once `sessionsInvalidatedAt` is newer) and the
 * OAuth tokens GC-Stats issued to other apps.
 */
export async function revokeSiteSessions(userId: string): Promise<void> {
  await db.update(users).set({ sessionsInvalidatedAt: new Date() }).where(eq(users.id, userId));
  await revokeOAuthTokens({ userId });
}

/**
 * Webhook `user.deleted`: the same hard delete as the self-service deletion. Every foreign key into `users.id` is
 * `set null` or `cascade`, so linked people, reports and change requests survive de-linked.
 */
export async function deleteSiteUser(userId: string): Promise<void> {
  const deleted = await db.delete(users).where(eq(users.id, userId)).returning({ id: users.id });
  if (deleted.length === 0) return;
  // Osthelia ID doesn't say who deleted the account: the user or an Osthelia admin.
  await logAccountActivity({ userId, actorUserId: null, event: "deleted", description: "Account deleted in Osthelia ID", properties: { section: "account" } });
}
