/**
 * GC-Stats - discord-guild-membership
 *
 * The user's linked Discord account, and whether it belongs to the GC-Stats
 * server. Osthelia ID keeps the Discord tokens and answers the second.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { accounts } from "@gc-stats/db";
import { ostheliaServer } from "@/lib/osthelia";

/** Discord account linked to the user, from the local copy of the Osthelia accounts. Null if none. */
export async function getLinkedDiscordId(userId: string): Promise<string | null> {
  const [row] = await db
    .select({ providerAccountId: accounts.providerAccountId })
    .from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.provider, "discord")))
    .limit(1);
  return row?.providerAccountId ?? null;
}

/**
 * Checks the linked Discord account is a member of DISCORD_GUILD_ID. Never
 * throws: a failure reads as "not joined" rather than blocking the page or the
 * notification.
 */
export async function hasJoinedDiscordGuild(userId: string): Promise<boolean> {
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) return false;

  try {
    const { guild_member: member } = await ostheliaServer.discord.membership(userId, guildId);
    return member === true;
  } catch (error) {
    console.warn("[discord-guild-membership] failed to check guild membership", error);
    return false;
  }
}
