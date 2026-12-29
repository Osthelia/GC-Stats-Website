/**
 * GC-Stats - page
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@osthelia/dashboard-ui/components/page-header";
import { TwitchBotPanel } from "@/components/dashboard/twitch-bot-panel";
import { requireTwitchAccess } from "@/lib/dashboard-rbac";
import { publicGames } from "@/lib/public-games";
import { getSubscriptionStatus, isTwitchBotConfigured } from "@/lib/twitch-bot/api";
import { getChannel, listCustomCommands, UNLINKED_REASON } from "@/lib/twitch-bot/channels";
import { getChannelContext, getChosenPlayer, getChosenTeam } from "@/lib/twitch-bot/replies";
import { BUILTIN_COMMANDS, COMMAND_TEXTS, resolveCommands, type BuiltinCommand, type CommandTextKey } from "@/lib/twitch-bot/shared";
import type { AppLocale } from "@/i18n/routing";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "dashboard.twitch" });
  return { title: t("title") };
}

export default async function DashboardTwitchPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ connect?: string }>;
}) {
  const [{ locale }, { connect }] = await Promise.all([params, searchParams]);
  const { twitchId } = await requireTwitchAccess(locale as AppLocale);
  const t = await getTranslations({ locale, namespace: "dashboard.twitch" });

  const channel = await getChannel(twitchId);
  const [context, customCommands] = channel
    ? await Promise.all([getChannelContext(channel, channel.broadcasterName ?? channel.broadcasterLogin), listCustomCommands(channel.broadcasterId)])
    : [null, []];

  // The settings keep both choices: the one of the other mode is looked up on its own, so saving does not replace it.
  const team = channel?.mode === "player" ? (channel.teamId ? await getChosenTeam(channel.game, channel.teamId) : null) : context?.team;
  const player = channel?.mode === "team" ? (channel.personId ? await getChosenPlayer(channel.game, channel.personId) : null) : context?.player;

  // A stored subscription may still await, or have failed, the verification of the webhook.
  const status = channel?.subscriptionId ? await getSubscriptionStatus(channel.broadcasterId, channel.subscriptionId) : "missing";
  // Twitch unreachable (null): the stored subscription is trusted.
  const connection = status === null || status === "enabled" ? "listening" : status === "webhook_callback_verification_pending" ? "pending" : "off";

  // Default texts in the language the bot speaks, shown as placeholders.
  const chat = await getTranslations({ locale: channel?.locale ?? locale, namespace: "twitchBot.chat" });
  const defaultTexts = Object.fromEntries(
    BUILTIN_COMMANDS.map((command) => [
      command,
      Object.fromEntries(
        (Object.keys(COMMAND_TEXTS[command]) as CommandTextKey[]).map((key) => [
          key,
          chat.raw(`${channel?.mode === "player" ? "player." : ""}${command}.${key}`) as string,
        ]),
      ),
    ]),
  ) as Record<BuiltinCommand, Partial<Record<CommandTextKey, string>>>;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader variant="plain" title={t("title")} subtitle={t("subtitle")} />
      <TwitchBotPanel
        outcome={connect ?? null}
        configured={isTwitchBotConfigured()}
        games={[...publicGames()]}
        defaultTexts={defaultTexts}
        channel={
          channel
            ? {
                login: channel.broadcasterLogin,
                connection,
                revoked: !!channel.disabledReason && channel.disabledReason !== UNLINKED_REASON,
                game: channel.game,
                teamId: channel.teamId,
                team: team ? { id: team.id, name: team.name } : null,
                mode: channel.mode,
                personId: channel.personId,
                player: player
                  ? { id: player.id, handle: player.handle, countryCode: player.countryCode, secondaryCountryCode: player.secondaryCountryCode }
                  : null,
                nameSource: channel.nameSource,
                sharedChatSourceOnly: channel.sharedChatSourceOnly,
                prefix: channel.prefix,
                locale: channel.locale,
                timezone: channel.timezone,
                cooldownSeconds: channel.cooldownSeconds,
                isEnabled: channel.isEnabled,
                commands: resolveCommands(channel.commands),
                customCommands: customCommands.map((c) => ({ id: c.id, name: c.name, response: c.response, isEnabled: c.isEnabled })),
              }
            : null
        }
      />
    </div>
  );
}
