/**
 * GC-Stats - passkey-reset-notice
 *
 * Server actions for the passkey reset notice: remember "Not now" for 30 days, forget the notice once a passkey is added.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { eq, sql } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { users } from "@gc-stats/db";
import { getCurrentUserId } from "@/lib/session";
import { snoozedUntil } from "@/lib/passkey-reset-notice";

async function requireUserId(): Promise<string> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error("Not authenticated");
  return userId;
}

/** "Not now": hides the notice for 30 days, keeping the rest of `preferences` as it is. */
export async function snoozePasskeyResetNotice(): Promise<void> {
  const userId = await requireUserId();
  const patch = JSON.stringify({ passkeyReset: { hadPasskey: true, dismissedUntil: snoozedUntil() } });
  await db
    .update(users)
    .set({ preferences: sql`${users.preferences} || ${patch}::jsonb` })
    .where(eq(users.id, userId));
}

/** A passkey was added: the notice is done for good. */
export async function clearPasskeyResetNotice(): Promise<void> {
  const userId = await requireUserId();
  await db
    .update(users)
    .set({ preferences: sql`${users.preferences} - 'passkeyReset'` })
    .where(eq(users.id, userId));
}
