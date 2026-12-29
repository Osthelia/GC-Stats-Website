/**
 * GC-Stats - handler
 *
 * Answers one chat message received from Twitch: finds the command, applies
 * the cooldowns and sends the reply.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { checkRateLimit, isRateLimitSpent } from "@/lib/rate-limit";
import { sendChatMessage, getBotUserId } from "./api";
import { getChannel, listCustomCommands, saveBroadcasterName } from "./channels";
import { buildBuiltinReply, buildCustomReply, getChannelContext } from "./replies";
import { BUILTIN_COMMANDS, parseChatCommand, resolveCommands, toChatMessage } from "./shared";

export type ChatMessageEvent = {
  broadcaster_user_id: string;
  broadcaster_user_name: string;
  chatter_user_id: string;
  chatter_user_name: string;
  message_id: string;
  message: { text: string };
  // Set in a shared chat session when the message was typed in another channel.
  source_broadcaster_user_id?: string | null;
};

// Stays under the Twitch send limit of a bot that is not moderator.
const CHANNEL_WINDOW_MS = 30_000;
const CHANNEL_MAX_REPLIES = 20;
// Twitch redelivers a message it thinks was lost.
const DEDUPE_WINDOW_MS = 10 * 60 * 1000;

export async function handleChatMessage(event: ChatMessageEvent): Promise<void> {
  const broadcasterId = event.broadcaster_user_id;
  if (event.source_broadcaster_user_id && event.source_broadcaster_user_id !== broadcasterId) return;
  if (event.chatter_user_id === (await getBotUserId())) return;

  const channel = await getChannel(broadcasterId);
  if (!channel?.isEnabled || channel.disabledReason) return;
  const typed = parseChatCommand(event.message.text, channel.prefix);
  if (!typed) return;

  const commands = resolveCommands(channel.commands);
  const builtin = BUILTIN_COMMANDS.find((c) => commands[c].enabled && commands[c].name === typed);
  const custom = builtin ? null : (await listCustomCommands(broadcasterId)).find((c) => c.isEnabled && c.name === typed);
  if (!builtin && !custom) return;

  // Checked before anything is built, so a spammed command costs no query for its reply.
  const cooldown = channel.cooldownSeconds * 1000;
  const commandKey = `twitch-bot:command:${broadcasterId}:${typed}`;
  const channelKey = `twitch-bot:channel:${broadcasterId}`;
  if (cooldown > 0 && (await isRateLimitSpent(commandKey, cooldown, 1))) return;
  if (await isRateLimitSpent(channelKey, CHANNEL_WINDOW_MS, CHANNEL_MAX_REPLIES)) return;

  // Only commands are deduplicated, so ordinary chat never writes to the database.
  if (!(await checkRateLimit(`twitch-bot:event:${event.message_id}`, DEDUPE_WINDOW_MS, 1))) return;

  // Follows a streamer who changes the capitals of their name.
  if (event.broadcaster_user_name !== channel.broadcasterName) await saveBroadcasterName(broadcasterId, event.broadcaster_user_name);

  const context = await getChannelContext(channel, event.broadcaster_user_name);
  const reply = builtin
    ? await buildBuiltinReply(builtin, commands[builtin], channel, context, event.chatter_user_name)
    : await buildCustomReply(custom!.response, channel, context, event.chatter_user_name);

  const message = toChatMessage(reply);
  if (!message) return;

  // Taken once the reply is ready, so a failed build does not spend the cooldown.
  if (cooldown > 0 && !(await checkRateLimit(commandKey, cooldown, 1))) return;
  if (!(await checkRateLimit(channelKey, CHANNEL_WINDOW_MS, CHANNEL_MAX_REPLIES))) return;
  await sendChatMessage(broadcasterId, message, { replyTo: event.message_id, sourceOnly: channel.sharedChatSourceOnly });
}
