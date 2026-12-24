/**
 * GC-Stats - session
 *
 * The one place the server reads who is signed in: the Osthelia ID session,
 * in the Session shape the rest of the site already uses, keyed by the same
 * user IDs as before, so callers and the RBAC checks stay as they were.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { cache } from "react";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import type { Session } from "next-auth";
import { SESSION_COOKIE, type Profile } from "@osthelia/auth/server";
import { adminDb as db } from "@gc-stats/db/client";
import { users } from "@gc-stats/db";
import { ostheliaServer } from "@/lib/osthelia";
import { syncMemberships } from "@/lib/osthelia-organizations";
import { mirrorOstheliaUser } from "@/lib/osthelia-user-mirror";

/**
 * The webhook keeps the site's copy of an account current. Only a user without a row yet (a first visit) is copied
 * here, so that the row exists before anything reads it. The row can also come from a webhook or a token, so the
 * organizations are checked at every visit.
 */
export async function ensureUserRow(profile: Profile): Promise<void> {
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.id, profile.id)).limit(1);
  if (!row) await mirrorOstheliaUser(profile);
  await syncMemberships(profile.id, profile.organizations);
}

/**
 * Once per request: the site layout and the page both need it, and each read
 * costs a call to Osthelia ID.
 */
export const getSession = cache(async (): Promise<Session | null> => {
  const session = await ostheliaServer.getSession(await headers());
  if (!session) return null;
  // The site's own row (foreign keys, site columns) exists before anything reads it.
  await ostheliaServer.ensureSiteUser(session, ensureUserRow);
  const { user } = session;
  return {
    user: { id: user.id, name: user.name, email: user.email, image: user.picture, username: user.username },
    expires: session.session.expires_at,
  };
});

/** Whether a request carries a session cookie, to skip optional session reads without one. */
export function hasSessionCookie(cookieHeader: string | null): boolean {
  return (cookieHeader ?? "").includes(SESSION_COOKIE);
}

export async function getCurrentUserId(): Promise<string | null> {
  const session = await getSession();
  return session?.user?.id ?? null;
}
