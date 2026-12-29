/**
 * GC-Stats - replies
 *
 * Text the Twitch chat bot answers to a command: the roster, the next or live
 * matches and the last results of the team, or of the player, of the channel.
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
import { getEntityMatches, type MatchEntity } from "@/lib/entity-matches";
import { visibleTeam } from "@/lib/ghost-visibility";
import { isGamePublic } from "@/lib/public-games";
import { getTeamRoster } from "@/lib/team-page-data";
import type { HomeMatch } from "@/lib/home-data";
import type { AppLocale } from "@/i18n/routing";
import type { TwitchBotChannel } from "./channels";
import { detectChannelPlayer, detectChannelTeam, getGamePlayer, teamOfPlayers, type ChannelPlayer, type ChannelTeam } from "./team-detection";
import {
  MATCH_FIELDS,
  MATCH_SLOTS,
  matchesNeeded,
  renderText,
  textsField,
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

/** A player chosen in the settings, null when they cannot be shown. */
export async function getChosenPlayer(game: string | null, personId: number): Promise<ChannelPlayer | null> {
  if (!game || !isGameSlug(game) || !isGamePublic(game)) return null;
  return getGamePlayer(game, personId);
}

const DETECTION_TTL_MS = 5 * 60 * 1000;
const DETECTION_CACHE_MAX = 500;
const detectionCache = new Map<string, { value: unknown; expires: number }>();

type Identity = Pick<TwitchBotChannel, "game" | "userId" | "broadcasterLogin">;

/** Detection scans the social links of teams and people, so a channel is detected at most once every few minutes. */
async function cachedDetection<T>(kind: string, channel: Identity, detect: (identity: Identity) => Promise<T>): Promise<T> {
  const key = `${kind}:${channel.userId}:${channel.broadcasterLogin}:${channel.game ?? ""}`;
  const now = Date.now();
  const hit = detectionCache.get(key);
  if (hit && hit.expires > now) return hit.value as T;
  const value = await detect(channel);
  if (detectionCache.size >= DETECTION_CACHE_MAX) detectionCache.delete(detectionCache.keys().next().value!);
  detectionCache.set(key, { value, expires: now + DETECTION_TTL_MS });
  return value;
}

/** What the channel talks about and how the bot names it. */
export type ChannelContext = {
  /** Player of the "player" mode, always null in "team" mode. */
  player: ChannelPlayer | null;
  /** Chosen or detected team in "team" mode, current team of the player in "player" mode. */
  team: ChannelTeam | null;
  name: string;
};

type ContextChannel = Identity & Pick<TwitchBotChannel, "mode" | "teamId" | "personId" | "nameSource">;

export async function getChannelContext(channel: ContextChannel, twitchName: string): Promise<ChannelContext> {
  const detectPlayer = () => cachedDetection("player", channel, detectChannelPlayer);
  let player: ChannelPlayer | null = null;
  let team: ChannelTeam | null;
  if (channel.mode === "player") {
    player = channel.personId ? await getChosenPlayer(channel.game, channel.personId) : await detectPlayer();
    team = player ? await teamOfPlayers(player.game, [player.id]) : null;
  } else {
    team = channel.teamId ? await getChosenTeam(channel.game, channel.teamId) : await cachedDetection("team", channel, detectChannelTeam);
  }
  // The GC Stats handle of the streamer, their Twitch name when GC Stats does not know them.
  // In "player" mode that is the player the bot talks about, chosen or detected.
  const handle = channel.nameSource === "gcs" ? (channel.mode === "player" ? player : await detectPlayer())?.handle : null;
  return { player, team, name: handle ?? twitchName };
}

/** Whose matches a command lists, null when the channel has nobody to talk about. */
function matchSource(
  { player, team }: ChannelContext,
  mode: TwitchBotChannel["mode"],
  ahead: boolean,
): { game: ChannelTeam["game"]; entity: MatchEntity } | null {
  if (mode !== "player") return team && { game: team.game, entity: { kind: "team", id: team.id } };
  if (!player) return null;
  return { game: player.game, entity: ahead ? { kind: "playerSchedule", id: player.id, teamId: team?.id ?? null } : { kind: "player", id: player.id } };
}

type MatchSource = NonNullable<ReturnType<typeof matchSource>>;

export function formatMatchDate(date: Date, locale: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone, timeZoneName: "short" }).format(
    date,
  );
}

// A delayed match stays "pending" after its scheduled time.
const LATE_START_MS = 3 * 60 * 60 * 1000;

/** Live matches first, then the upcoming ones, soonest first. */
async function getNextMatches({ game, entity }: MatchSource, limit: number): Promise<HomeMatch[]> {
  const live = await getEntityMatches(game, entity, { statuses: ["live"], limit });
  if (live.length >= limit) return live;
  const upcoming = await getEntityMatches(game, entity, {
    statuses: ["pending"],
    scheduledFrom: new Date(Date.now() - LATE_START_MS),
    limit: limit - live.length,
  });
  return [...live, ...upcoming];
}

const getLastMatches = ({ game, entity }: MatchSource, limit: number) => getEntityMatches(game, entity, { statuses: ["completed"], limit });

// The team, or the player, of the channel is always on side "a".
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
  channel: Pick<TwitchBotChannel, "locale" | "timezone" | "mode">,
  context: ChannelContext,
  user: string,
): Promise<string> {
  const variables: Record<string, string> = { user, channel: context.name, team: context.team?.name ?? "" };
  const needed = matchesNeeded(response);
  if (needed.nextmatch || needed.lastmatch) {
    const t = await getTranslations({ locale: channel.locale as AppLocale, namespace: "twitchBot.chat" });
    const matches: Record<MatchSlot, HomeMatch[]> = {
      nextmatch: [],
      lastmatch: [],
    };
    const ahead = matchSource(context, channel.mode, true);
    const past = matchSource(context, channel.mode, false);
    if (ahead && needed.nextmatch) matches.nextmatch = await getNextMatches(ahead, needed.nextmatch);
    if (past && needed.lastmatch) matches.lastmatch = await getLastMatches(past, needed.lastmatch);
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
  channel: Pick<TwitchBotChannel, "locale" | "timezone" | "mode">,
  context: ChannelContext,
  user: string,
): Promise<string> {
  const locale = channel.locale as AppLocale;
  const t = await getTranslations({ locale, namespace: "twitchBot.chat" });
  const { player, team, name } = context;
  const isPlayer = channel.mode === "player";
  if (isPlayer && !player) return t("noPlayer", { channel: name });
  // A player without a team still has results, and may be on a tournament roster.
  if (!team && (!isPlayer || command === "team")) return t(isPlayer ? "player.noTeam" : "noTeam", { channel: name });

  // Raw messages: their {variables} are filled by renderText, not by ICU.
  const custom = settings[textsField(channel.mode)];
  const text = (key: CommandTextKey) => custom[key] || (t.raw(`${isPlayer ? "player." : ""}${command}.${key}`) as string);
  // A player may have no team: "-" rather than a hole in a custom text.
  const base = { team: team?.name ?? "-", user, channel: name };

  let items: string[];
  if (command === "team") {
    // Checked above: this command always has a team.
    const { game, id } = team!;
    const tRole = await getTranslations({ locale, namespace: "teamPage" });
    const { current } = await getTeamRoster(game, id, { photos: false });
    items = current
      // In "player" mode the list is their teammates.
      .filter((m) => (settings.includeStaff || !m.isStaff) && m.personId !== player?.id)
      .sort((a, b) => Number(a.isStaff) - Number(b.isStaff) || a.handle.localeCompare(b.handle))
      .map((m) =>
        renderText(text("item"), {
          player: m.handle,
          role: tRole.has(`role.${m.role}` as "role.player") ? tRole(`role.${m.role}` as "role.player", { pronouns: m.pronouns ?? 2 }) : m.role,
        }),
      );
  } else {
    const variables = (m: HomeMatch) => ({ ...matchVariables(m, locale, channel.timezone), team: m.aName });
    // Never null here: the missing team or player is answered above.
    const source = matchSource(context, channel.mode, command === "match")!;
    if (command === "match") {
      const next = await getNextMatches(source, settings.count);
      items = next.map((m) => renderText(text(m.status === "live" ? "liveItem" : "item"), variables(m)));
    } else {
      const last = await getLastMatches(source, settings.count);
      items = last.map((m) => renderText(text("item"), { ...variables(m), result: t(`result.${resultOf(m)}`) }));
    }
  }

  if (items.length === 0) return renderText(text("empty"), base);
  return renderText(text("message"), { ...base, list: items.join(command === "team" ? ", " : " | ") });
}
