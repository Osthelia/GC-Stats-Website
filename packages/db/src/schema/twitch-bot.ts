/**
 * GC-Stats - twitch bot module
 *
 * Twitch channels the chat bot joined, with their command settings, and the
 * custom commands of each channel.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { pgTable, bigserial, bigint, text, boolean, integer, jsonb, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { users } from "./auth";

export const twitchBotChannels = pgTable("twitch_bot_channels", {
  broadcasterId: text("broadcaster_id").primaryKey(),
  broadcasterLogin: text("broadcaster_login").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  // Team answered about. No foreign key: the id belongs to the table of `game`.
  game: text("game"),
  teamId: bigint("team_id", { mode: "number" }),
  // 'team' answers about a team, 'player' about the player behind the channel.
  mode: text("mode").$type<"team" | "player">().notNull().default("team"),
  // Player of the 'player' mode, null = detected from the linked accounts.
  personId: bigint("person_id", { mode: "number" }),
  // Name the bot gives to the channel: its Twitch display name or its GC Stats handle.
  nameSource: text("name_source").$type<"twitch" | "gcs">().notNull().default("twitch"),
  // Twitch display name, with the capitals chosen by the streamer.
  broadcasterName: text("broadcaster_name"),
  // In a shared chat session, answers stay in this channel's chat.
  sharedChatSourceOnly: boolean("shared_chat_source_only").notNull().default(true),
  prefix: text("prefix").notNull().default("!"),
  locale: text("locale").notNull().default("en"),
  timezone: text("timezone").notNull().default("Europe/Paris"),
  cooldownSeconds: integer("cooldown_seconds").notNull().default(5),
  // Overrides of the built-in commands (lib/twitch-bot/shared.ts), a missing key = default of the locale.
  commands: jsonb("commands").$type<Record<string, unknown>>().notNull().default({}),
  isEnabled: boolean("is_enabled").notNull().default(true),
  // EventSub subscription of the channel chat, null while the bot is not listening.
  subscriptionId: text("subscription_id"),
  // Set when Twitch revoked the subscription.
  disabledReason: text("disabled_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const twitchBotCustomCommands = pgTable(
  "twitch_bot_custom_commands",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    broadcasterId: text("broadcaster_id")
      .notNull()
      .references(() => twitchBotChannels.broadcasterId, { onDelete: "cascade" }),
    name: text("name").notNull(), // lowercase, without prefix
    response: text("response").notNull(),
    isEnabled: boolean("is_enabled").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("twitch_bot_custom_commands_broadcaster_idx").on(t.broadcasterId),
    uniqueIndex("twitch_bot_custom_commands_name_unique").on(t.broadcasterId, t.name),
  ],
);
