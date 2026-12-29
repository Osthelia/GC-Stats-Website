/**
 * GC-Stats - channels
 *
 * Database access of the Twitch chat bot: channels, their custom commands and
 * the Twitch account a user linked.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, asc, eq } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { accounts, twitchBotChannels, twitchBotCustomCommands } from "@gc-stats/db";
import { unsubscribe } from "./api";

export type TwitchBotChannel = typeof twitchBotChannels.$inferSelect;
export type TwitchBotCustomCommand = typeof twitchBotCustomCommands.$inferSelect;

/** Twitch user id of the account linked to the user, the channel they can configure. */
export async function getLinkedTwitchId(userId: string): Promise<string | null> {
  const [row] = await db
    .select({ providerAccountId: accounts.providerAccountId })
    .from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.provider, "twitch")))
    .limit(1);
  return row?.providerAccountId ?? null;
}

export async function getChannel(broadcasterId: string): Promise<TwitchBotChannel | null> {
  const [row] = await db.select().from(twitchBotChannels).where(eq(twitchBotChannels.broadcasterId, broadcasterId)).limit(1);
  return row ?? null;
}

export async function saveBroadcasterName(broadcasterId: string, broadcasterName: string): Promise<void> {
  await db.update(twitchBotChannels).set({ broadcasterName }).where(eq(twitchBotChannels.broadcasterId, broadcasterId));
}

/** Disabled reason of a channel whose owner unlinked their Twitch account. */
export const UNLINKED_REASON = "unlinked";

/**
 * Makes the bot leave the channels of a user who unlinks Twitch. Settings and custom
 * commands are kept, connecting the bot again restores them.
 */
export async function disconnectUserChannels(userId: string): Promise<void> {
  const channels = await db.select().from(twitchBotChannels).where(eq(twitchBotChannels.userId, userId));
  for (const channel of channels) {
    // Disabled first: the channel is ignored even if Twitch cannot be reached.
    await db
      .update(twitchBotChannels)
      .set({ subscriptionId: null, disabledReason: UNLINKED_REASON, updatedAt: new Date() })
      .where(eq(twitchBotChannels.broadcasterId, channel.broadcasterId));
    if (channel.subscriptionId) await unsubscribe(channel.subscriptionId);
  }
}

export async function listCustomCommands(broadcasterId: string): Promise<TwitchBotCustomCommand[]> {
  return db.select().from(twitchBotCustomCommands).where(eq(twitchBotCustomCommands.broadcasterId, broadcasterId)).orderBy(asc(twitchBotCustomCommands.name));
}
