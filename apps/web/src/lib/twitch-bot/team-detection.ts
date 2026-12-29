/**
 * GC-Stats - team-detection
 *
 * Team or player of a Twitch channel found from the linked accounts: the team owning the
 * channel, then the roster of the player behind it (claimed profile first,
 * then a profile listing that Twitch channel).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { gameTables, sharedPeople } from "@gc-stats/db";
import { isGameSlug, type GameSlug } from "@gc-stats/db/game";
import { rangeLower } from "@/lib/daterange";
import { visiblePerson, visibleTeam } from "@/lib/ghost-visibility";
import { publicGames } from "@/lib/public-games";
import { twitchLoginFrom } from "@/lib/twitch-login";
import { pickCurrentTeam } from "./roster-pick";

export type ChannelTeam = { game: GameSlug; id: number; name: string };

export type ChannelPlayer = { game: GameSlug; id: number; handle: string; countryCode: string | null; secondaryCountryCode: string | null };

export type ChannelIdentity = { game: string | null; userId: string; broadcasterLogin: string };

/** Broad match on the stored link, the exact login is checked by the caller. */
const twitchMentions = (socials: unknown, login: string) => sql`${socials}->>'twitch' ilike ${`%${login}%`}`;

async function teamOwningChannel(game: GameSlug, login: string): Promise<ChannelTeam | null> {
  const { teams } = gameTables(game);
  const rows = await db
    .select({ id: teams.id, name: teams.name, socials: teams.socials })
    .from(teams)
    .where(and(twitchMentions(teams.socials, login), visibleTeam(game)));
  const owned = rows.filter((r) => twitchLoginFrom((r.socials as Record<string, unknown>).twitch) === login);
  // Two teams claiming the same channel: nothing tells which one is meant.
  return owned.length === 1 ? { game, id: owned[0]!.id, name: owned[0]!.name } : null;
}

export async function teamOfPlayers(game: GameSlug, personIds: number[]): Promise<ChannelTeam | null> {
  if (personIds.length === 0) return null;
  const { teams, rosterMemberships } = gameTables(game);
  const rows = await db
    .select({
      id: teams.id,
      name: teams.name,
      role: rosterMemberships.role,
      period: rosterMemberships.period,
      inactiveSince: rosterMemberships.inactiveSince,
    })
    .from(rosterMemberships)
    .innerJoin(teams, eq(teams.id, rosterMemberships.teamId))
    .where(and(inArray(rosterMemberships.personId, personIds), eq(rosterMemberships.hasLeft, false), visibleTeam(game)));
  const picked = pickCurrentTeam(rows.map((r) => ({ ...r, since: rangeLower(r.period) })));
  return picked ? { game, id: picked.id, name: picked.name } : null;
}

/** Public games, the one picked in the settings first: it wins when the channel is found in several. */
const gamesPreferring = (game: string | null) => [...publicGames()].sort((a, b) => Number(b === game) - Number(a === game)).filter(isGameSlug);

/** People behind a channel: the profiles claimed by the user, and the ones listing that Twitch channel. */
async function channelPeople(userId: string, login: string) {
  const claimed = await db.select({ id: sharedPeople.id }).from(sharedPeople).where(eq(sharedPeople.userId, userId));
  const listed = (
    await db.select({ id: sharedPeople.id, socials: sharedPeople.socials }).from(sharedPeople).where(twitchMentions(sharedPeople.socials, login))
  ).filter((p) => twitchLoginFrom((p.socials as Record<string, unknown>).twitch) === login);
  // A channel listed on several profiles is ambiguous.
  return { claimed: claimed.map((p) => p.id), listed: listed.length === 1 ? [listed[0]!.id] : [] };
}

/** A player as one game shows them, null without a public profile in it. */
export async function getGamePlayer(game: GameSlug, personId: number): Promise<ChannelPlayer | null> {
  const { people } = gameTables(game);
  const [row] = await db
    .select({ handle: people.handle, countryCode: people.countryCode, secondaryCountryCode: people.secondaryCountryCode })
    .from(people)
    .where(and(eq(people.id, personId), visiblePerson(game)))
    .limit(1);
  return row ? { game, id: personId, ...row } : null;
}

export async function detectChannelPlayer({ game, userId, broadcasterLogin }: ChannelIdentity): Promise<ChannelPlayer | null> {
  const { claimed, listed } = await channelPeople(userId, broadcasterLogin.toLowerCase());
  for (const id of [...claimed, ...listed]) {
    for (const candidate of gamesPreferring(game)) {
      const player = await getGamePlayer(candidate, id);
      if (player) return player;
    }
  }
  return null;
}

export async function detectChannelTeam({ game, userId, broadcasterLogin }: ChannelIdentity): Promise<ChannelTeam | null> {
  const login = broadcasterLogin.toLowerCase();
  const games = gamesPreferring(game);
  const { claimed, listed } = await channelPeople(userId, login);

  const sources = [(g: GameSlug) => teamOwningChannel(g, login), (g: GameSlug) => teamOfPlayers(g, claimed), (g: GameSlug) => teamOfPlayers(g, listed)];
  for (const source of sources) {
    for (const candidate of games) {
      const team = await source(candidate);
      if (team) return team;
    }
  }
  return null;
}
