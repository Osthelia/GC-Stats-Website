/**
 * GC-Stats - twitch-bot
 *
 * Dashboard server actions of the Twitch chat bot. Every action only touches
 * the channel of the Twitch account linked to the actor.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { and, count, eq } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { twitchBotChannels, twitchBotCustomCommands } from "@gc-stats/db";
import { isGameSlug } from "@gc-stats/db/game";
import { getCurrentUserId } from "@/lib/session";
import { checkRateLimit } from "@/lib/rate-limit";
import { isGamePublic } from "@/lib/public-games";
import { searchTeamsQuery, type TeamPickerResult } from "@/lib/team-search";
import { TIMEZONE_IDS } from "@/lib/timezones";
import { routing } from "@/i18n/routing";
import { searchPeopleQuery, type PersonPickerResult } from "@/lib/person-search";
import { getDisplayName, unsubscribe } from "@/lib/twitch-bot/api";
import { getChannel, getLinkedTwitchId, listCustomCommands, type TwitchBotChannel } from "@/lib/twitch-bot/channels";
import { buildBuiltinReply, getChannelContext, getChosenPlayer, getChosenTeam } from "@/lib/twitch-bot/replies";
import {
  BOT_MODES,
  BUILTIN_COMMANDS,
  checkCooldown,
  checkName,
  checkPrefix,
  checkText,
  CUSTOM_COMMAND_VARIABLES,
  NAME_SOURCES,
  normalizeName,
  parseBuiltinCommand,
  resolveCommands,
  toChatMessage,
  TWITCH_BOT_LIMITS,
  type BotMode,
  type BuiltinCommand,
  type FieldErrors,
  type NameSource,
} from "@/lib/twitch-bot/shared";

export type TwitchActionResult =
  { ok: true } | { ok: false; error: "validation" | "notFound" | "rateLimited" | "limit" | "unavailable"; fieldErrors?: FieldErrors };

const OK = { ok: true } as const;
const NOT_FOUND = { ok: false, error: "notFound" } as const;
const invalid = (fieldErrors: FieldErrors) => ({ ok: false, error: "validation", fieldErrors }) as const;

async function actorChannel(): Promise<TwitchBotChannel | null> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error("Not authenticated");
  const twitchId = await getLinkedTwitchId(userId);
  if (!twitchId) throw new Error("Not authorized");
  return getChannel(twitchId);
}

const allowed = (channel: TwitchBotChannel) => checkRateLimit(`twitch-bot:dashboard:${channel.broadcasterId}`, 60_000, 60);

export async function searchTwitchBotTeams(game: unknown, query: unknown): Promise<TeamPickerResult[]> {
  await actorChannel();
  if (typeof game !== "string" || !isGameSlug(game) || !isGamePublic(game) || typeof query !== "string") return [];
  return searchTeamsQuery(game, query.slice(0, 100));
}

export async function searchTwitchBotPlayers(game: unknown, query: unknown): Promise<PersonPickerResult[]> {
  await actorChannel();
  if (typeof game !== "string" || !isGameSlug(game) || !isGamePublic(game) || typeof query !== "string") return [];
  return searchPeopleQuery(game, query.slice(0, 100));
}

export async function saveTwitchBotSettings(input: {
  game: unknown;
  teamId: unknown;
  mode: unknown;
  personId: unknown;
  nameSource: unknown;
  sharedChatSourceOnly: unknown;
  prefix: unknown;
  locale: unknown;
  timezone: unknown;
  cooldownSeconds: unknown;
  isEnabled: unknown;
}): Promise<TwitchActionResult> {
  const channel = await actorChannel();
  if (!channel) return NOT_FOUND;
  if (!(await allowed(channel))) return { ok: false, error: "rateLimited" };

  const errors: FieldErrors = {};
  const { game, teamId, mode, personId, nameSource, sharedChatSourceOnly, locale, timezone, cooldownSeconds, isEnabled } = input;
  const prefix = typeof input.prefix === "string" ? input.prefix.trim() : "";

  if (typeof game !== "string" || !isGameSlug(game) || !isGamePublic(game)) errors.game = { code: "invalid" };
  // Null = team detected from the linked accounts.
  // The stored choice is not checked again: a team that became unavailable must not block the other settings.
  const unchangedTeam = teamId === channel.teamId && game === channel.game;
  if (teamId !== null && !unchangedTeam && !errors.game && (!Number.isInteger(teamId) || !(await getChosenTeam(game as string, teamId as number)))) {
    errors.teamId = { code: "invalid" };
  }
  const unchangedPlayer = personId === channel.personId && game === channel.game;
  if (personId !== null && !unchangedPlayer && !errors.game && (!Number.isInteger(personId) || !(await getChosenPlayer(game as string, personId as number)))) {
    errors.personId = { code: "invalid" };
  }
  if (!BOT_MODES.includes(mode as BotMode)) errors.mode = { code: "invalid" };
  if (!NAME_SOURCES.includes(nameSource as NameSource)) errors.nameSource = { code: "invalid" };
  if (typeof sharedChatSourceOnly !== "boolean") errors.sharedChatSourceOnly = { code: "invalid" };
  const prefixError = checkPrefix(prefix);
  if (prefixError) errors.prefix = prefixError;
  if (typeof locale !== "string" || !(routing.locales as readonly string[]).includes(locale)) errors.locale = { code: "invalid" };
  if (typeof timezone !== "string" || !(TIMEZONE_IDS as readonly string[]).includes(timezone)) errors.timezone = { code: "invalid" };
  const cooldownError = checkCooldown(cooldownSeconds);
  if (cooldownError) errors.cooldownSeconds = cooldownError;
  if (typeof isEnabled !== "boolean") errors.isEnabled = { code: "invalid" };
  if (Object.keys(errors).length) return invalid(errors);

  await db
    .update(twitchBotChannels)
    .set({
      game: game as string,
      teamId: teamId as number | null,
      mode: mode as BotMode,
      personId: personId as number | null,
      nameSource: nameSource as NameSource,
      sharedChatSourceOnly: sharedChatSourceOnly as boolean,
      prefix,
      locale: locale as string,
      timezone: timezone as string,
      cooldownSeconds: cooldownSeconds as number,
      isEnabled: isEnabled as boolean,
      updatedAt: new Date(),
    })
    .where(eq(twitchBotChannels.broadcasterId, channel.broadcasterId));
  return OK;
}

export async function saveTwitchBotCommand(command: unknown, input: unknown): Promise<TwitchActionResult> {
  const channel = await actorChannel();
  if (!channel || !BUILTIN_COMMANDS.includes(command as BuiltinCommand)) return NOT_FOUND;
  if (!(await allowed(channel))) return { ok: false, error: "rateLimited" };

  const commands = resolveCommands(channel.commands);
  const taken = [
    ...BUILTIN_COMMANDS.filter((c) => c !== command).map((c) => commands[c].name),
    ...(await listCustomCommands(channel.broadcasterId)).map((c) => c.name),
  ];
  const parsed = parseBuiltinCommand(command as BuiltinCommand, input, taken);
  if (!parsed.ok) return invalid(parsed.errors);

  await db
    .update(twitchBotChannels)
    .set({ commands: { ...channel.commands, [command as BuiltinCommand]: parsed.value }, updatedAt: new Date() })
    .where(eq(twitchBotChannels.broadcasterId, channel.broadcasterId));
  return OK;
}

export async function saveTwitchBotCustomCommand(id: unknown, input: { name: unknown; response: unknown; isEnabled: unknown }): Promise<TwitchActionResult> {
  const channel = await actorChannel();
  if (!channel || (id !== null && !Number.isInteger(id))) return NOT_FOUND;
  if (!(await allowed(channel))) return { ok: false, error: "rateLimited" };

  const existing = await listCustomCommands(channel.broadcasterId);
  const commands = resolveCommands(channel.commands);
  const taken = [...BUILTIN_COMMANDS.map((c) => commands[c].name), ...existing.filter((c) => c.id !== id).map((c) => c.name)];

  const errors: FieldErrors = {};
  const name = normalizeName(input.name);
  const nameError = checkName(name) ?? (taken.includes(name) ? { code: "taken" as const } : null);
  if (nameError) errors.name = nameError;
  const response = typeof input.response === "string" ? input.response.trim() : "";
  const responseError = checkText(response, CUSTOM_COMMAND_VARIABLES);
  if (responseError) errors.response = responseError;
  if (typeof input.isEnabled !== "boolean") errors.isEnabled = { code: "invalid" };
  if (Object.keys(errors).length) return invalid(errors);

  const values = { name, response, isEnabled: input.isEnabled as boolean, updatedAt: new Date() };
  if (id === null) {
    const [{ total } = { total: 0 }] = await db
      .select({ total: count() })
      .from(twitchBotCustomCommands)
      .where(eq(twitchBotCustomCommands.broadcasterId, channel.broadcasterId));
    if (total >= TWITCH_BOT_LIMITS.customCommands) return { ok: false, error: "limit" };
    const inserted = await db
      .insert(twitchBotCustomCommands)
      .values({ ...values, broadcasterId: channel.broadcasterId })
      .onConflictDoNothing()
      .returning({ id: twitchBotCustomCommands.id });
    return inserted.length ? OK : invalid({ name: { code: "taken" } });
  }
  const updated = await db
    .update(twitchBotCustomCommands)
    .set(values)
    .where(and(eq(twitchBotCustomCommands.id, id as number), eq(twitchBotCustomCommands.broadcasterId, channel.broadcasterId)))
    .returning({ id: twitchBotCustomCommands.id });
  return updated.length ? OK : NOT_FOUND;
}

export async function deleteTwitchBotCustomCommand(id: unknown): Promise<TwitchActionResult> {
  const channel = await actorChannel();
  if (!channel || !Number.isInteger(id)) return NOT_FOUND;
  await db
    .delete(twitchBotCustomCommands)
    .where(and(eq(twitchBotCustomCommands.id, id as number), eq(twitchBotCustomCommands.broadcasterId, channel.broadcasterId)));
  return OK;
}

/** Stops listening to the channel and forgets its settings and commands. */
export async function removeTwitchBot(): Promise<TwitchActionResult> {
  const channel = await actorChannel();
  if (!channel) return NOT_FOUND;
  // The row holds the subscription id: keep it when Twitch refuses, so the removal can be retried.
  if (channel.subscriptionId && !(await unsubscribe(channel.subscriptionId))) return { ok: false, error: "unavailable" };
  await db.delete(twitchBotChannels).where(eq(twitchBotChannels.broadcasterId, channel.broadcasterId));
  return OK;
}

/** What the bot would answer now to a built-in command, with the saved settings. Nothing is sent to the chat. */
export async function previewTwitchBotCommand(command: unknown): Promise<string | null> {
  const channel = await actorChannel();
  if (!channel || !BUILTIN_COMMANDS.includes(command as BuiltinCommand) || !(await allowed(channel))) return null;
  const settings = resolveCommands(channel.commands)[command as BuiltinCommand];
  const name = channel.broadcasterName ?? (await getDisplayName(channel.broadcasterId)) ?? channel.broadcasterLogin;
  const context = await getChannelContext(channel, name);
  return toChatMessage(await buildBuiltinReply(command as BuiltinCommand, settings, channel, context, name));
}
