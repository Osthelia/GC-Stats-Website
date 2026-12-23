/**
 * GC-Stats - search
 *
 * Finds the Riot custom games a map can be, from one of the players, and previews them.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, inArray, ne, sql } from "drizzle-orm";
// adminDb: these reads must see writes made moments earlier.
import { adminDb as db } from "@gc-stats/db/client";
import { gameTables, valorantTablesOf } from "@gc-stats/db";
import type { GameSlug } from "@gc-stats/db/game";
import { getAccountByRiotId, getMatch, type RiotRelayError, type RiotRelayRegion } from "@/lib/riot-relay-client";
import { getRiotContent, resolveAgentName, resolveMapName } from "@/lib/riot-content-client";
import { getMatchHeader, type MatchRound, type MatchSide } from "@/lib/match-page-data";
import { findSetOfContainer, type SetRiotClient } from "@/lib/map-fetch/set-riot-client";
import { resolveRiotRegion } from "@/lib/map-fetch/riot-region";
import { findPersonIdsByPuuids } from "@/lib/map-fetch/identity-resolution";
import { MAP_UNKNOWN } from "@/lib/valorant-maps";
import { decideTeamAColor, type TeamColor } from "@/lib/map-fetch/team-side";
import { loadSideSources, recentPlayerIds } from "@/lib/map-fetch/team-side-sources";
import { mapWinType } from "@/lib/map-fetch/raw-mapper";
import { listEsportsPuuids } from "@/lib/val-esports-accounts";
import { readAccountGames, readStoredGames } from "@/lib/matchlist-store";
import { historyReach, orderGames, orderSuggestions, PLAYING_ROLES, type HistoryReach } from "./suggestions";
import { searchTargets, type SearchTarget } from "./clients";
import { ENTRANT_PLAYER_ROLES } from "@/lib/roster-roles";

export type GameSearchError =
  | { kind: "mapNotFound" }
  | { kind: "regionNotConfigured" }
  | { kind: "noAccount" }
  | { kind: "noSuggestedAccount" }
  | { kind: "accountNotFound" }
  | { kind: "relay"; relayError: RiotRelayError };

export type SearchContext = {
  mapId: number;
  /** Null while the map is not defined. */
  mapName: string | null;
  matchId: number;
  scheduledAt: Date | null;
  entrantAId: number | null;
  entrantBId: number | null;
  region: RiotRelayRegion;
  setClient: SetRiotClient | null;
};

export async function loadSearchContext(game: GameSlug, mapId: number): Promise<{ ok: true; context: SearchContext } | { ok: false; error: GameSearchError }> {
  const { matches, stageContainers, stages, tournaments } = gameTables(game);
  const { maps } = valorantTablesOf(game);
  const [row] = await db
    .select({
      mapName: maps.mapName,
      scheduledAt: matches.scheduledAt,
      matchId: matches.id,
      containerId: matches.containerId,
      entrantAId: matches.entrantAId,
      entrantBId: matches.entrantBId,
      region: tournaments.region,
    })
    .from(maps)
    .innerJoin(matches, eq(matches.id, maps.matchId))
    .innerJoin(stageContainers, eq(stageContainers.id, matches.containerId))
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .innerJoin(tournaments, eq(tournaments.id, stages.tournamentId))
    .where(eq(maps.id, mapId))
    .limit(1);
  if (!row) return { ok: false, error: { kind: "mapNotFound" } };
  const region = resolveRiotRegion(row.region);
  if (!region) return { ok: false, error: { kind: "regionNotConfigured" } };
  const set = await findSetOfContainer(game, row.containerId);
  const { matchId, scheduledAt, entrantAId, entrantBId } = row;
  const mapName = row.mapName === MAP_UNKNOWN ? null : row.mapName;
  return { ok: true, context: { mapId, mapName, matchId, scheduledAt, entrantAId, entrantBId, region, setClient: set?.riotClient ?? null } };
}

export type SuggestedPlayer = { personId: number; handle: string; hasAccount: boolean; playedLastGame: boolean };
export type SuggestedTeam = { entrantId: number; name: string; players: SuggestedPlayer[] };

async function suggestTeam(game: GameSlug, mapId: number, entrantId: number, scheduledAt: Date | null): Promise<SuggestedTeam | null> {
  const { entrants, entrantMembers, rosterMemberships, people } = gameTables(game);
  const [entrant] = await db.select({ teamId: entrants.teamId, name: entrants.displayName }).from(entrants).where(eq(entrants.id, entrantId)).limit(1);
  if (!entrant) return null;

  const [lastGame, members] = await Promise.all([
    entrant.teamId === null ? new Set<number>() : recentPlayerIds(game, entrant.teamId, mapId, scheduledAt, 1),
    db
      .select({ personId: entrantMembers.personId, role: entrantMembers.role, isStarter: entrantMembers.isStarter })
      .from(entrantMembers)
      .where(and(eq(entrantMembers.entrantId, entrantId), inArray(entrantMembers.role, ENTRANT_PLAYER_ROLES))),
  ]);
  let roster = members;
  if (roster.length === 0 && entrant.teamId !== null) {
    const current = await db
      .select({ personId: rosterMemberships.personId, role: rosterMemberships.role })
      .from(rosterMemberships)
      .where(
        and(
          eq(rosterMemberships.teamId, entrant.teamId),
          inArray(rosterMemberships.role, PLAYING_ROLES),
          eq(rosterMemberships.hasLeft, false),
          sql`${rosterMemberships.period} @> CURRENT_DATE`,
        ),
      );
    roster = current.map((row) => ({ ...row, isStarter: true }));
  }

  const ids = orderSuggestions(lastGame, roster);
  if (ids.length === 0) return { entrantId, name: entrant.name, players: [] };
  const rows = await db.select({ id: people.id, handle: people.handle, valId: people.valId }).from(people).where(inArray(people.id, ids));
  const players = await Promise.all(
    ids.map(async (id) => {
      const person = rows.find((row) => row.id === id);
      if (!person) return null;
      const hasAccount = person.valId !== null || (await listEsportsPuuids(id)).length > 0;
      return { personId: id, handle: person.handle, hasAccount, playedLastGame: lastGame.has(id) };
    }),
  );
  return { entrantId, name: entrant.name, players: players.filter((player) => player !== null) };
}

export async function suggestPlayers(game: GameSlug, context: SearchContext): Promise<SuggestedTeam[]> {
  const entrantIds = [context.entrantAId, context.entrantBId].filter((id) => id !== null);
  const teams = await Promise.all(entrantIds.map((id) => suggestTeam(game, context.mapId, id, context.scheduledAt)));
  return teams.filter((team) => team !== null);
}

export type FoundGame = { matchId: string; startedAt: number; onMatchDay: boolean };
/** `incomplete` when Riot failed for at least one account. */
export type GameListResult = { ok: true; games: FoundGame[]; history: HistoryReach; incomplete: boolean } | { ok: false; error: GameSearchError };

/** `player` tells the accounts of different players apart. */
type SearchAccount = { player: number; target: SearchTarget; puuid: string };

/** One matchlist per account, merged. A relay failure is an error when it leaves nothing to show. */
async function listGames(context: SearchContext, accounts: SearchAccount[]): Promise<GameListResult> {
  const games = new Map<string, number>();
  const answered: { player: number; oldestAt: number | null }[] = [];
  let failure: RiotRelayError | null = null;
  for (const { player, target, puuid } of accounts) {
    // Only the stored games are left to read once the limit is reached.
    if (failure?.kind === "rateLimited") {
      for (const game of await readStoredGames(target.matchRegion, puuid)) games.set(game.matchId, game.startedAt);
      continue;
    }
    const result = await readAccountGames(target.matchRegion, puuid);
    for (const game of result.games) games.set(game.matchId, game.startedAt);
    if (!result.error) answered.push({ player, oldestAt: result.oldestAt });
    else if (result.error.kind !== "notFound") failure = result.error;
  }
  if (failure && answered.length === 0 && games.size === 0) return { ok: false, error: { kind: "relay", relayError: failure } };
  const scheduledAt = context.scheduledAt?.getTime() ?? null;
  const found = [...games].map(([matchId, startedAt]) => ({ matchId, startedAt }));
  return { ok: true, games: orderGames(found, scheduledAt), history: historyReach(answered, scheduledAt), incomplete: failure !== null };
}

/** The accounts of a person on the clients the search goes through. */
async function accountsOfPerson(game: GameSlug, context: SearchContext, personId: number): Promise<SearchAccount[]> {
  const { people } = gameTables(game);
  const [[person], esports] = await Promise.all([
    db.select({ valId: people.valId }).from(people).where(eq(people.id, personId)).limit(1),
    listEsportsPuuids(personId),
  ]);
  return searchTargets(context.region, context.setClient).flatMap((target) => {
    const puuids = target.client === "esports" ? esports : person?.valId ? [person.valId] : [];
    return puuids.map((puuid) => ({ player: personId, target, puuid }));
  });
}

export async function searchPersonGames(game: GameSlug, context: SearchContext, personId: number): Promise<GameListResult> {
  const accounts = await accountsOfPerson(game, context, personId);
  if (accounts.length === 0) return { ok: false, error: { kind: "noAccount" } };
  return listGames(context, accounts);
}

/** The games of every suggested player at once. */
export async function searchSuggestedGames(game: GameSlug, context: SearchContext): Promise<GameListResult> {
  const players = (await suggestPlayers(game, context)).flatMap((team) => team.players);
  const accounts = (await Promise.all(players.map((player) => accountsOfPerson(game, context, player.personId)))).flat();
  if (accounts.length === 0) return { ok: false, error: { kind: "noSuggestedAccount" } };
  return listGames(context, accounts);
}

export async function searchRiotIdGames(context: SearchContext, gameName: string, tagLine: string): Promise<GameListResult> {
  const accounts: SearchAccount[] = [];
  let failure: RiotRelayError | null = null;
  for (const target of searchTargets(context.region, context.setClient)) {
    const result = await getAccountByRiotId(target.accountRegion, gameName, tagLine);
    if (result.ok) accounts.push({ player: 0, target, puuid: result.data.puuid });
    else if (result.error.kind !== "notFound") failure = result.error;
  }
  if (accounts.length === 0) return { ok: false, error: failure ? { kind: "relay", relayError: failure } : { kind: "accountNotFound" } };
  return listGames(context, accounts);
}

export type PreviewPlayer = { riotId: string; handle: string | null; agent: string; kills: number; deaths: number; assists: number; acs: number };
export type PreviewTeam = { color: TeamColor; score: number; players: PreviewPlayer[] };
export type GamePreview = {
  matchId: string;
  startedAt: number;
  mapName: string;
  /** Left team first: entrant A when `sidesKnown`, else the blue one. */
  teams: [PreviewTeam, PreviewTeam];
  sidesKnown: boolean;
  /** `winningEntrantId` is 1 for the left team, 2 for the right one. */
  rounds: MatchRound[];
  usedByAnotherMap: boolean;
};
export type GamePreviewResult =
  { ok: true; previews: GamePreview[]; unreadable: number; a: MatchSide | null; b: MatchSide | null } | { ok: false; error: GameSearchError };

/** Only the games played on the map are previewed, all of them while it is not defined. */
export async function previewGames(game: GameSlug, context: SearchContext, matchIds: string[]): Promise<GamePreviewResult> {
  const { maps } = valorantTablesOf(game);
  // Content has no esports shard.
  const [content, header, sources, used] = await Promise.all([
    getRiotContent(context.region === "esports" ? "eu" : context.region),
    getMatchHeader(game, context.matchId),
    context.entrantAId !== null && context.entrantBId !== null ? loadSideSources(game, context.mapId, context.entrantAId, context.entrantBId) : [],
    db
      .select({ apiMatchId: maps.apiMatchId })
      .from(maps)
      .where(and(inArray(maps.apiMatchId, matchIds), ne(maps.id, context.mapId))),
  ]);
  const usedIds = new Set(used.map((row) => row.apiMatchId));

  const previews: GamePreview[] = [];
  let unreadable = 0;
  for (const matchId of matchIds) {
    const result = await getMatch(context.region, matchId, { esportsFirst: context.setClient === "esports" });
    if (!result.ok) {
      // Nothing else would answer once the limit is reached.
      if (result.error.kind === "rateLimited") return { ok: false, error: { kind: "relay", relayError: result.error } };
      unreadable++;
      continue;
    }
    const match = result.data;
    if (!match.matchInfo || !Array.isArray(match.players) || !Array.isArray(match.teams) || !Array.isArray(match.roundResults)) {
      unreadable++;
      continue;
    }

    const mapName = resolveMapName(content, match.matchInfo.mapId);
    // Without the content, map names can't be compared.
    if (context.mapName && Object.keys(content.maps).length > 0 && mapName !== context.mapName) continue;

    const players = match.players.filter((p) => p.teamId === "Red" || p.teamId === "Blue");
    const known = await findPersonIdsByPuuids(
      game,
      players.map((p) => p.puuid),
      result.servedByRegion === "esports" ? "esports" : "live",
    );
    const personIds = [...known.values()];
    const { people } = gameTables(game);
    const handles = new Map(
      personIds.length
        ? (await db.select({ id: people.id, handle: people.handle }).from(people).where(inArray(people.id, personIds))).map((p) => [p.id, p.handle])
        : [],
    );

    const side = decideTeamAColor(sources, players, known);
    const left: TeamColor = side?.color ?? "Blue";
    const teamOf = (color: TeamColor): PreviewTeam => ({
      color,
      score: match.teams.find((t) => t.teamId === color)?.roundsWon ?? 0,
      players: players
        .filter((p) => p.teamId === color)
        .map((p) => ({
          riotId: `${p.gameName}#${p.tagLine}`,
          handle: handles.get(known.get(p.puuid) ?? -1) ?? null,
          agent: resolveAgentName(content, p.characterId),
          kills: p.stats?.kills ?? 0,
          deaths: p.stats?.deaths ?? 0,
          assists: p.stats?.assists ?? 0,
          acs: p.stats?.roundsPlayed ? Math.round(p.stats.score / p.stats.roundsPlayed) : 0,
        }))
        .sort((a, b) => b.acs - a.acs),
    });

    previews.push({
      matchId,
      startedAt: match.matchInfo.gameStartMillis,
      mapName,
      teams: [teamOf(left), teamOf(left === "Red" ? "Blue" : "Red")],
      sidesKnown: side !== null,
      rounds: [...match.roundResults]
        .sort((x, y) => x.roundNum - y.roundNum)
        .map((round) => ({
          roundNumber: round.roundNum + 1,
          winningEntrantId: round.winningTeam === left ? 1 : 2,
          winType: mapWinType(round.roundResult, round.roundResultCode),
        })),
      usedByAnotherMap: usedIds.has(matchId),
    });
  }

  return { ok: true, previews, unreadable, a: header?.a ?? null, b: header?.b ?? null };
}
