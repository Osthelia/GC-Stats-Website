/**
 * GC-Stats - osthelia-user-mirror
 *
 * Keeps the local `users` and `accounts` rows in step with Osthelia ID, which
 * owns the accounts. The IDs are the same, so every FK to `users.id` holds.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, inArray, ne, notInArray } from "drizzle-orm";
import type { Profile } from "@osthelia/auth/server";
import { adminDb as db } from "@gc-stats/db/client";
import { accounts, users } from "@gc-stats/db";

const PLACEHOLDER_EMAIL_DOMAIN = "@no-email.invalid";
// Order of the `pronounsOption` labels.
const PRONOUNS = ["She/her", "He/him", "They/them", "She/they", "He/they"];
const PROVIDERS = ["discord", "twitch", "twitter"];

export async function mirrorOstheliaUser(profile: Profile): Promise<void> {
  // Placeholder addresses must never receive notifications.
  const email = profile.email.endsWith(PLACEHOLDER_EMAIL_DOMAIN) ? null : profile.email;
  const pronouns = PRONOUNS.indexOf(profile.pronouns ?? "");
  const fields = {
    name: profile.name,
    username: profile.username,
    email,
    image: profile.picture,
    bio: profile.bio,
    pronouns: pronouns === -1 ? null : pronouns,
    socials: Object.fromEntries(profile.socials.map((social) => [social.platform, social.handle])),
  };

  await db.transaction(async (tx) => {
    // Osthelia ID guarantees uniqueness: another local row still holding one of these values is out of date.
    if (email)
      await tx
        .update(users)
        .set({ email: null })
        .where(and(eq(users.email, email), ne(users.id, profile.id)));
    if (profile.username)
      await tx
        .update(users)
        .set({ username: null })
        .where(and(eq(users.username, profile.username), ne(users.id, profile.id)));

    const [current] = await tx.select({ emailVerified: users.emailVerified }).from(users).where(eq(users.id, profile.id)).limit(1);
    const emailVerified = email && profile.email_verified ? (current?.emailVerified ?? new Date()) : null;
    await tx
      .insert(users)
      .values({ id: profile.id, ...fields, emailVerified })
      .onConflictDoUpdate({ target: users.id, set: { ...fields, emailVerified } });

    const linked = profile.linked_accounts.map((account) => account.provider as string);
    await tx
      .delete(accounts)
      .where(and(eq(accounts.userId, profile.id), inArray(accounts.provider, PROVIDERS), linked.length ? notInArray(accounts.provider, linked) : undefined));
    for (const account of profile.linked_accounts) {
      const values = { userId: profile.id, providerUsername: account.username };
      await tx
        .insert(accounts)
        .values({ ...values, type: "oauth", provider: account.provider, providerAccountId: account.id })
        .onConflictDoUpdate({ target: [accounts.provider, accounts.providerAccountId], set: values });
    }
  });
}
