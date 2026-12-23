/**
 * GC-Stats - queries
 *
 * Queries of the League of Legends only API answers: a match with its games, and player and tournament stats.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, gte, inArray, isNotNull, lt, type SQL } from "drizzle-orm";
import { readDb as db } from "@gc-stats/db/client";
import { gameTables, leagueTablesOf } from "@gc-stats/db";
import { getMatchLeagueGames } from "@/lib/match-league-games";
import { getMatchEncounters } from "@/lib/match-page-data";
import { aggregateLeaguePlayerStatsSql } from "@/lib/stats-aggregate-sql";
import type { LeagueStatRow } from "@/lib/stats-aggregate";
import { resolveEntrantTeamIds } from "../v1/entrant-teams";
import { getMatchFullResponse } from "../v1/queries/matches";
import { exclusiveUpperBound } from "../v1/params";
import { personExists, resolvePersonIdByName } from "../v2/queries/players";
import { resolveTournamentIdByName, tournamentExists } from "../v2/queries/tournaments";
import { getMatchMedia } from "../v3/queries/match-media";
import { withPhase } from "../v3/queries/phases";
import { API_GAME as GAME } from "../lol-game";
import type { LolStatsFilter } from "./params";

/** A match with every game of the series: scoreboard, draft and objectives. */
export async function getLolMatch(matchId: number) {
  const full = await getMatchFullResponse(GAME, matchId);
  if (!full) return null;
  const { matches } = gameTables(GAME);
  const [row] = await db
    .select({ entrantAId: matches.entrantAId, entrantBId: matches.entrantBId, patch: matches.patch })
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);
  const entrants = { entrantAId: row?.entrantAId ?? null, entrantBId: row?.entrantBId ?? null };
  const teamAId = full.team_a?.team.id ?? null;
  const teamBId = full.team_b?.team.id ?? null;

  const [core, series, media, encounters] = await Promise.all([
    withPhase(GAME, full),
    getMatchLeagueGames(matchId, row?.patch ?? null, entrants),
    getMatchMedia(GAME, matchId),
    getMatchEncounters(GAME, matchId, teamAId, teamBId),
  ]);

  const entrantIds = series.games.flatMap((game) => [...game.players.map((player) => player.entrantId), ...game.objectives.map((team) => team.entrantId)]);
  const teams = await resolveEntrantTeamIds(GAME, [...new Set(entrantIds)]);
  const teamOf = (entrantId: number | null) => (entrantId === null ? null : (teams.get(entrantId) ?? null));
  // Maps and veto are Valorant notions.
  const { maps: _maps, vetos: _vetos, ...match } = core;

  return {
    ...match,
    ...media,
    games: series.games.map((game) => ({
      id: game.id,
      order: game.order,
      is_completed: game.isCompleted,
      is_forfeit: game.isForfeit,
      duration_seconds: game.durationSeconds,
      winner_team_id: teamOf(game.winnerEntrantId),
      teams: game.objectives.map((team) => ({
        team_id: teamOf(team.entrantId),
        side: team.side,
        kills: team.kills,
        gold: team.gold,
        towers: team.towers,
        inhibitors: team.inhibitors,
        dragons: team.dragons,
        dragon_types: team.dragonTypes,
        barons: team.barons,
        heralds: team.heralds,
        grubs: team.grubs,
      })),
      draft: (game.draft?.steps ?? []).map((step) => ({ step: step.step, type: step.type, side: step.side, champion_name: step.championName })),
      players: game.players.map((player) => ({
        person_id: player.personId,
        handle: player.handle,
        team_id: teamOf(player.entrantId),
        champion_name: player.championName,
        role: player.role,
        has_stats: player.hasStats,
        kills: player.kills,
        deaths: player.deaths,
        assists: player.assists,
        kill_participation: player.killParticipation,
        cs_per_minute: player.csPerMinute,
        gold_per_minute: player.goldPerMinute,
        items: player.items.flatMap((item) => (item ? [item.name] : [])),
        summoner_spells: player.summoners.map((spell) => spell.name),
        keystone: player.runes.keystoneName,
        secondary_tree: player.runes.secondaryName,
      })),
    })),
    encounters: {
      team_a_wins: encounters.teamAWins,
      team_b_wins: encounters.teamBWins,
      items: encounters.items.map((item) => ({
        match_id: item.id,
        scheduled_at: item.scheduledAt ? item.scheduledAt.toISOString() : null,
        tournament_name: item.tournamentName,
        score_a: item.scoreA,
        score_b: item.scoreB,
        result: item.result,
      })),
    },
  };
}

/** Two decimals, null when there is nothing to divide by. */
function ratio(value: number, by: number): number | null {
  return by > 0 && Number.isFinite(value) ? Math.round((value / by) * 100) / 100 : null;
}

const average = (value: number) => (Number.isFinite(value) ? Math.round(value * 10) / 10 : null);

function toStats({ totals, averages, mapsPlayed }: LeagueStatRow) {
  return {
    games_played: mapsPlayed,
    games_with_stats: totals.statGames,
    wins: totals.wins,
    kills: totals.kills,
    deaths: totals.deaths,
    assists: totals.assists,
    kda: ratio(totals.kills + totals.assists, totals.deaths),
    kill_participation: ratio((totals.kills + totals.assists) * 100, totals.teamKills),
    cs_per_minute: ratio(totals.cs, totals.minutes),
    gold_per_minute: ratio(totals.gold, totals.goldMinutes),
    damage_per_minute: ratio(totals.damage, totals.damageMinutes),
    vision_per_minute: ratio(totals.vision, totals.visionMinutes),
    gold_diff_15: average(averages.goldDiff15),
    xp_diff_15: average(averages.xpDiff15),
    cs_diff_15: average(averages.csDiff15),
  };
}

/** Ids of the completed game lineups matching the filters, the scope of the aggregation. */
function statsScope(conditions: SQL[], filter: LolStatsFilter) {
  const { matches, stageContainers, stages } = gameTables(GAME);
  const { games, gamePlayerStats } = leagueTablesOf(GAME);
  const where = [...conditions, eq(games.isCompleted, true)];
  if (filter.tournamentId) where.push(eq(stages.tournamentId, filter.tournamentId));
  if (filter.from) where.push(gte(matches.scheduledAt, new Date(`${filter.from}T00:00:00.000Z`)));
  if (filter.to) where.push(lt(matches.scheduledAt, exclusiveUpperBound(filter.to)));
  if (filter.champion) where.push(eq(gamePlayerStats.championName, filter.champion));
  if (filter.role) where.push(eq(gamePlayerStats.role, filter.role));
  if (filter.patch) where.push(eq(matches.patch, filter.patch));

  return db
    .select({ id: gamePlayerStats.id })
    .from(gamePlayerStats)
    .innerJoin(games, eq(games.id, gamePlayerStats.gameId))
    .innerJoin(matches, eq(matches.id, games.matchId))
    .innerJoin(stageContainers, eq(stageContainers.id, matches.containerId))
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .where(and(...where));
}

/** A player's stats, one entry per champion played. */
export async function getLolPlayerStats(personId: number, filter: LolStatsFilter) {
  if (!(await personExists(GAME, personId))) return null;
  const { gamePlayerStats } = leagueTablesOf(GAME);
  const rows = await aggregateLeaguePlayerStatsSql(GAME, statsScope([eq(gamePlayerStats.personId, personId)], filter), "championName");
  return rows
    .sort((a, b) => b.mapsPlayed - a.mapsPlayed || a.groupKey.localeCompare(b.groupKey))
    .map((row) => ({ champion_name: row.groupKey, ...toStats(row) }));
}

export async function getLolPlayerStatsByName(name: string, filter: LolStatsFilter) {
  const personId = await resolvePersonIdByName(GAME, name);
  return personId === null ? null : getLolPlayerStats(personId, filter);
}

/** The stats of every player of a tournament, one entry per player. */
export async function getLolTournamentStats(tournamentId: number, filter: LolStatsFilter) {
  if (!(await tournamentExists(GAME, tournamentId))) return null;
  const { gamePlayerStats } = leagueTablesOf(GAME);
  const { people } = gameTables(GAME);
  const scope = statsScope([isNotNull(gamePlayerStats.personId)], { ...filter, tournamentId });
  const rows = await aggregateLeaguePlayerStatsSql(GAME, scope, "personId");
  const ids = rows.map((row) => Number(row.groupKey));
  const handles = new Map(
    ids.length ? (await db.select({ id: people.id, handle: people.handle }).from(people).where(inArray(people.id, ids))).map((p) => [p.id, p.handle]) : [],
  );
  return rows
    .sort((a, b) => b.mapsPlayed - a.mapsPlayed || Number(a.groupKey) - Number(b.groupKey))
    .map((row) => ({ person_id: Number(row.groupKey), handle: handles.get(Number(row.groupKey)) ?? null, ...toStats(row) }));
}

export async function getLolTournamentStatsByName(name: string, filter: LolStatsFilter) {
  const tournamentId = await resolveTournamentIdByName(GAME, name);
  return tournamentId === null ? null : getLolTournamentStats(tournamentId, filter);
}
