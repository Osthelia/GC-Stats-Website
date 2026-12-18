/**
 * GC-Stats - replies
 *
 * Text the Twitch chat bot answers to a command: the roster, the next or live
 * matches and the last results of the team of the channel.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { db } from "@gc-stats/db/client";
import { gameTables } from "@gc-stats/db";
import { isGameSlug } from "@gc-stats/db/game";
import { getEntityMatches } from "@/lib/entity-matches";
import { visibleTeam } from "@/lib/ghost-visibility";
import { isGamePublic } from "@/lib/public-games";
import { getTeamRoster } from "@/lib/team-page-data";
import type { HomeMatch } from "@/lib/home-data";
import type { AppLocale } from "@/i18n/routing";
import type { TwitchBotChannel } from "./channels";
import { detectChannelTeam, type ChannelTeam } from "./team-detection";
import {
  MATCH_FIELDS,
  MATCH_SLOTS,
  matchesNeeded,
  renderText,
  type BuiltinCommand,
  type BuiltinCommandSettings,
  type CommandTextKey,
  type MatchField,
  type MatchSlot,
} from "./shared";

export type { ChannelTeam };

/** A team chosen in the settings, null when it cannot be shown. */
export async function getChosenTeam(game: string | null, teamId: number): Promise<ChannelTeam | null> {
  if (!game || !isGameSlug(game) || !isGamePublic(game)) return null;
  const { teams } = gameTables(game);
  const [row] = await db
    .select({ name: teams.name })
    .from(teams)
    .where(and(eq(teams.id, teamId), visibleTeam(game)))
    .limit(1);
  return row ? { game, id: teamId, name: row.name } : null;
}

const DETECTION_TTL_MS = 5 * 60 * 1000;
const DETECTION_CACHE_MAX = 500;
const detectionCache = new Map<string, { team: ChannelTeam | null; expires: number }>();

/** Detection scans the social links of teams and people, so a channel is detected at most once every few minutes. */
async function detectChannelTeamCached(channel: Pick<TwitchBotChannel, "game" | "userId" | "broadcasterLogin">): Promise<ChannelTeam | null> {
  const key = `${channel.userId}:${channel.broadcasterLogin}:${channel.game ?? ""}`;
  const now = Date.now();
  const hit = detectionCache.get(key);
  if (hit && hit.expires > now) return hit.team;
  const team = await detectChannelTeam(channel);
  if (detectionCache.size >= DETECTION_CACHE_MAX) detectionCache.delete(detectionCache.keys().next().value!);
  detectionCache.set(key, { team, expires: now + DETECTION_TTL_MS });
  return team;
}

/** Team the channel talks about: the chosen one, else the one detected from the linked accounts. */
export async function getChannelTeam(channel: Pick<TwitchBotChannel, "game" | "teamId" | "userId" | "broadcasterLogin">): Promise<ChannelTeam | null> {
  return channel.teamId ? getChosenTeam(channel.game, channel.teamId) : detectChannelTeamCached(channel);
}

export function formatMatchDate(date: Date, locale: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone, timeZoneName: "short" }).format(
    date,
  );
}

// A delayed match stays "pending" after its scheduled time.
const LATE_START_MS = 3 * 60 * 60 * 1000;

/** Live matches first, then the upcoming ones, soonest first. */
async function getNextMatches(team: ChannelTeam, limit: number): Promise<HomeMatch[]> {
  const entity = { kind: "team" as const, id: team.id };
  const live = await getEntityMatches(team.game, entity, { statuses: ["live"], limit });
  if (live.length >= limit) return live;
  const upcoming = await getEntityMatches(team.game, entity, {
    statuses: ["pending"],
    scheduledFrom: new Date(Date.now() - LATE_START_MS),
    limit: limit - live.length,
  });
  return [...live, ...upcoming];
}

const getLastMatches = (team: ChannelTeam, limit: number) => getEntityMatches(team.game, { kind: "team", id: team.id }, { statuses: ["completed"], limit });

// The team of the channel is always on side "a".
const resultOf = (m: HomeMatch) => (m.leader === "a" ? "win" : m.leader === "b" ? "loss" : "draw");

function matchVariables(m: HomeMatch, locale: string, timeZone: string) {
  return {
    opponent: m.bName,
    score: `${m.aScore} - ${m.bScore}`,
    date: formatMatchDate(m.scheduledAt, locale, timeZone),
    event: m.event,
    stage: m.stage,
    format: m.format,
  };
}

/** Answer of a custom command. A match variable without its match shows "-". */
export async function buildCustomReply(
  response: string,
  channel: Pick<TwitchBotChannel, "locale" | "timezone" | "broadcasterLogin">,
  team: ChannelTeam | null,
  user: string,
): Promise<string> {
  const variables: Record<string, string> = { user, channel: channel.broadcasterLogin, team: team?.name ?? "" };
  const needed = matchesNeeded(response);
  if (needed.nextmatch || needed.lastmatch) {
    const t = await getTranslations({ locale: channel.locale as AppLocale, namespace: "twitchBot.chat" });
    const matches: Record<MatchSlot, HomeMatch[]> = {
      nextmatch: team && needed.nextmatch ? await getNextMatches(team, needed.nextmatch) : [],
      lastmatch: team && needed.lastmatch ? await getLastMatches(team, needed.lastmatch) : [],
    };
    for (const slot of MATCH_SLOTS) {
      for (let index = 0; index < needed[slot]; index++) {
        const match = matches[slot][index];
        const values = match ? customMatchValues(match, channel, (key) => t(`result.${key}`)) : null;
        for (const field of MATCH_FIELDS) variables[`${slot}${index + 1}-${field}`] = values?.[field] ?? "-";
      }
    }
  }
  return renderText(response, variables);
}

function customMatchValues(
  m: HomeMatch,
  channel: Pick<TwitchBotChannel, "locale" | "timezone">,
  resultLabel: (result: ReturnType<typeof resultOf>) => string,
): Record<MatchField, string> {
  const base = matchVariables(m, channel.locale, channel.timezone);
  const result = m.status === "finished" ? resultLabel(resultOf(m)) : "-";
  // "W 2 - 1 vs TAG" once played, the live score, or the date of a match to come.
  const shortresult =
    m.status === "finished" ? `${result} ${base.score} vs ${m.bTag}` : m.status === "live" ? `${base.score} vs ${m.bTag}` : `vs ${m.bTag}, ${base.date}`;
  return { ...base, opponenttag: m.bTag, score: m.status === "upcoming" ? "-" : base.score, result, shortresult };
}

/** Answer to a built-in command, in the language and with the texts of the channel. */
export async function buildBuiltinReply(
  command: BuiltinCommand,
  settings: BuiltinCommandSettings,
  channel: Pick<TwitchBotChannel, "locale" | "timezone" | "broadcasterLogin">,
  team: ChannelTeam | null,
  user: string,
): Promise<string> {
  const locale = channel.locale as AppLocale;
  const t = await getTranslations({ locale, namespace: "twitchBot.chat" });
  if (!team) return t("noTeam", { channel: channel.broadcasterLogin });

  // Raw messages: their {variables} are filled by renderText, not by ICU.
  const text = (key: CommandTextKey) => settings.texts[key] || (t.raw(`${command}.${key}`) as string);
  const base = { team: team.name, user, channel: channel.broadcasterLogin };

  let items: string[];
  if (command === "team") {
    const tRole = await getTranslations({ locale, namespace: "teamPage" });
    const { current } = await getTeamRoster(team.game, team.id, { photos: false });
    items = current
      .filter((m) => settings.includeStaff || !m.isStaff)
      .sort((a, b) => Number(a.isStaff) - Number(b.isStaff) || a.handle.localeCompare(b.handle))
      .map((m) =>
        renderText(text("item"), {
          player: m.handle,
          role: tRole.has(`role.${m.role}` as "role.player") ? tRole(`role.${m.role}` as "role.player", { pronouns: m.pronouns ?? 2 }) : m.role,
        }),
      );
  } else {
    const variables = (m: HomeMatch) => ({ ...matchVariables(m, locale, channel.timezone), team: m.aName });
    if (command === "match") {
      const next = await getNextMatches(team, settings.count);
      items = next.map((m) => renderText(text(m.status === "live" ? "liveItem" : "item"), variables(m)));
    } else {
      const last = await getLastMatches(team, settings.count);
      items = last.map((m) => renderText(text("item"), { ...variables(m), result: t(`result.${resultOf(m)}`) }));
    }
  }

  if (items.length === 0) return renderText(text("empty"), base);
  return renderText(text("message"), { ...base, list: items.join(command === "team" ? ", " : " | ") });
}
