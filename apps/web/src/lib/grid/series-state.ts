/**
 * GC-Stats - series-state
 *
 * The state of a GRID series as the site keeps it, and the reading of GRID's answer. Pure and free of
 * server imports, so client components can use the types.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { z } from "zod";

const MIN_REFRESH_SECONDS = 6;

const name = z.object({ name: z.string().nullish() }).nullish();
const int = z
  .number()
  .nullish()
  .transform((value) => Math.trunc(value ?? 0));
const list = <T extends z.ZodTypeAny>(item: T) =>
  z
    .array(item)
    .nullish()
    .transform((value) => value ?? []);
const flag = z
  .boolean()
  .nullish()
  .transform((value) => value ?? false);
const label = z
  .string()
  .nullish()
  .transform((value) => value ?? "");

const playerSchema = z.object({ name: label, kills: int, deaths: int, killAssistsGiven: int, character: name });
const gameTeamSchema = z.object({ name: label, side: z.string().nullish(), won: flag, score: int, kills: int, players: list(playerSchema) });
const gameSchema = z.object({ sequenceNumber: int, started: flag, finished: flag, map: name, teams: list(gameTeamSchema) });

export const seriesStateSchema = z.object({
  started: flag,
  finished: flag,
  teams: list(z.object({ name: label, score: int, won: flag })),
  games: list(gameSchema),
});

export type LivePlayer = { name: string; character: string | null; kills: number; deaths: number; assists: number };
export type LiveGameTeam = { name: string; side: string | null; won: boolean; score: number; kills: number; players: LivePlayer[] };
export type LiveGame = { number: number; map: string | null; started: boolean; finished: boolean; teams: LiveGameTeam[] };
export type LiveSeries = { started: boolean; finished: boolean; teams: { name: string; score: number; won: boolean }[]; games: LiveGame[] };

/** A `seriesState` of GRID's answer as a LiveSeries, null when it does not have the expected shape. */
export function parseSeriesState(raw: unknown): LiveSeries | null {
  const parsed = seriesStateSchema.safeParse(raw);
  if (!parsed.success) return null;
  const { started, finished, teams, games } = parsed.data;
  return {
    started,
    finished,
    teams,
    games: games
      .map((game) => ({
        number: game.sequenceNumber,
        map: game.map?.name ?? null,
        started: game.started,
        finished: game.finished,
        teams: game.teams.map((team) => ({
          name: team.name,
          side: team.side ?? null,
          won: team.won,
          score: team.score,
          kills: team.kills,
          players: team.players.map((player) => ({
            name: player.name,
            character: player.character?.name ?? null,
            kills: player.kills,
            deaths: player.deaths,
            assists: player.killAssistsGiven,
          })),
        })),
      }))
      .sort((a, b) => a.number - b.number),
  };
}

const teamKey = (value: string) =>
  value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

/**
 * The series with its teams in the order of the match header (team A first). GRID and the site each have their own team ids, so
 * the names are compared (full name or tag). Each game is ordered by its own team names, GRID's order can differ from one game
 * to another. When neither team is recognised, GRID's series order is kept.
 */
export function orderLikeMatch(series: LiveSeries, a: (string | null)[], b: (string | null)[]): LiveSeries {
  const keys = (names: (string | null)[]) => names.map((value) => teamKey(value ?? "")).filter(Boolean);
  const oriented = <T extends { name: string }>(teams: T[], first: string[], second: string[]) => {
    const [x, y] = teams;
    const swapped = teams.length === 2 && (second.includes(teamKey(x!.name)) || first.includes(teamKey(y!.name)));
    return swapped ? [y!, x!] : teams;
  };

  const [keysA, keysB] = [keys(a), keys(b)];
  const teams = oriented(series.teams, keysA, keysB);
  // Games follow the ordered series names, or the header's when GRID names no team on the series.
  const [first, second] = teams.length === 2 ? [keys([teams[0]!.name]), keys([teams[1]!.name])] : [keysA, keysB];
  return { ...series, teams, games: series.games.map((game) => ({ ...game, teams: oriented(game.teams, first!, second!) })) };
}

/** Seconds between two requests to GRID for one match, so that all watched matches share the budget for the whole minute. */
export function refreshSeconds(requestsPerMinute: number, watchedMatches: number): number {
  return Math.max(MIN_REFRESH_SECONDS, Math.ceil((60 * Math.max(1, watchedMatches)) / requestsPerMinute));
}

/** A GRID series id, as GRID writes it: digits only. */
export function isGridSeriesId(value: string): boolean {
  return /^[1-9]\d{0,19}$/.test(value);
}
