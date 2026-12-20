/**
 * GC-Stats - osthelia-profile
 *
 * The shared profile (name, username, picture, pronouns, bio, socials) as GC-Stats stores it: a read-only copy on
 * `users`, written from what Osthelia ID sends: its webhooks and the signed-in user's session.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { eq } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { users } from "@gc-stats/db";
import type { Profile } from "@osthelia/auth/server";

/** The `users` columns that are a copy of the Osthelia profile. */
export function profileCopy(profile: Profile) {
  return {
    name: profile.name,
    username: profile.username,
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
 * and the profile copy, and refreshed from the session afterwards.
 */
export async function upsertGcStatsUser(profile: Profile): Promise<void> {
  const copy = profileCopy(profile);
  await db
    .insert(users)
    .values({ id: profile.id, ...copy })
    .onConflictDoUpdate({ target: users.id, set: copy });
}
