/**
 * GC-Stats - osthelia-profile
 *
 * The shared profile (name, username, email, picture, pronouns, bio, socials) as GC-Stats stores it: a read-only copy on
 * `users`, written from what Osthelia ID sends: its webhooks and the signed-in user's session.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { eq, sql } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { users } from "@gc-stats/db";
import type { Profile } from "@osthelia/auth/server";
import { isUniqueViolation } from "@/lib/db-errors";

/** The `users` columns that are a copy of the Osthelia profile. */
export function profileCopy(profile: Profile) {
  return {
    name: profile.name,
    username: profile.username,
    // Where GC-Stats sends its emails. Whether it is verified stays with Osthelia ID.
    email: profile.email,
    image: profile.picture,
    pronouns: profile.pronouns,
    bio: profile.bio,
    // GC-Stats keeps socials as { platform: value }; Osthelia ID keeps them as an ordered list.
    socials: Object.fromEntries(profile.socials.map(({ platform, handle }) => [platform, handle])),
  };
}

/** Webhook `user.updated`: refreshes the copy of a user this site already has. A user without a row is created at their next sign-in. */
export async function updateProfileCopy(profile: Profile): Promise<void> {
  await db.update(users).set(profileCopy(profile)).where(eq(users.id, profile.id));
}

/**
 * For `ostheliaServer.ensureSiteUser`: the site's row for a signed-in user, created the first time with only the ID
 * and the profile copy, and refreshed from the session afterwards. Runs on every signed-in request, so the row is only
 * written when the copy changed.
 */
export async function upsertGcStatsUser(profile: Profile): Promise<void> {
  const copy = profileCopy(profile);
  const columns = Object.keys(copy).map((key) => users[key as keyof typeof copy]);
  const changed = sql`(${sql.join(columns, sql`, `)}) is distinct from (${sql.join(
    columns.map((column) => sql.raw(`excluded."${column.name}"`)),
    sql`, `,
  )})`;
  try {
    await db
      .insert(users)
      .values({ id: profile.id, ...copy })
      .onConflictDoUpdate({ target: users.id, set: copy, setWhere: changed });
  } catch (error) {
    // Another row still holds the username or email until its own update arrives. A refresh can wait for that; a user
    // without a row can't be signed in.
    const field = isUniqueViolation(error, "users_username_unique") ? "username" : isUniqueViolation(error, "users_email_unique") ? "email" : null;
    if (!field) throw error;
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.id, profile.id)).limit(1);
    if (!existing) throw error;
    console.error(`Profile copy of user ${profile.id} not refreshed: its ${field} is still taken in the copy`);
  }
}
