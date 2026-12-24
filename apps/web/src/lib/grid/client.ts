/**
 * GC-Stats - client
 *
 * Client of GRID's GraphQL APIs: Series State (live and final state of a series) and Central Data (the series of a
 * tournament). Never throws.
 *
 * GRID_API_KEY is the key GRID gives. GRID_API_URL is its host: https://api-op.grid.gg (Open Access, default)
 * or https://api.grid.gg (commercial access).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { GridScheduledSeries } from "./match-detection";
import { isGridId, parseSeriesState, type LiveSeries } from "./series-state";

const DEFAULT_URL = "https://api-op.grid.gg";
const STATE_PATH = "/live-data-feed/series-state/graphql";
const CENTRAL_PATH = "/central-data/graphql";
/** GRID caps a page at 50 series; a tournament has far fewer than this many pages. */
const MAX_SERIES_PAGES = 10;
const TIMEOUT_MS = 5000;

const QUERY = `query GcsSeriesState($id: ID!) {
  seriesState(id: $id) {
    started
    finished
    teams { name score won }
    games {
      sequenceNumber
      started
      finished
      map { name }
      teams {
        name
        side
        won
        score
        kills
        players { name kills deaths killAssistsGiven character { name } }
      }
    }
  }
}`;

export function isGridConfigured(): boolean {
  return !!process.env.GRID_API_KEY;
}

type GraphqlAnswer<T> = { data?: T | null; errors?: { message?: string }[] };

/** GRID's answer, null when it can't be had (not configured, unreachable, HTTP error). The reason is logged. */
async function gridRequest<T>(path: string, query: string, variables?: Record<string, unknown>): Promise<GraphqlAnswer<T> | null> {
  const key = process.env.GRID_API_KEY;
  if (!key) return null;
  const base = (process.env.GRID_API_URL || DEFAULT_URL).replace(/\/$/, "");

  try {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key },
      body: JSON.stringify({ query, variables }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      console.warn("[grid] %s: HTTP %d", path, response.status);
      return null;
    }
    return (await response.json()) as GraphqlAnswer<T>;
  } catch (error) {
    console.warn("[grid] %s: request failed (%s)", path, error instanceof Error ? error.message : String(error));
    return null;
  }
}

const errorText = (answer: GraphqlAnswer<unknown>) => answer.errors?.map((e) => e.message).join(", ") ?? "empty answer";

/** The series, null when GRID can't give it (not configured, unreachable, unknown series). The reason is logged. */
export async function fetchSeriesState(seriesId: string): Promise<LiveSeries | null> {
  const body = await gridRequest<{ seriesState?: unknown }>(STATE_PATH, QUERY, { id: seriesId });
  if (!body) return null;
  const series = body.data?.seriesState ? parseSeriesState(body.data.seriesState) : null;
  if (!series) console.warn("[grid] series %s: no usable state (%s)", seriesId, errorText(body));
  return series;
}

export type TournamentSeries = { ok: true; series: GridScheduledSeries[] } | { ok: false; error: "notFound" | "unavailable" };

type SeriesPage = {
  allSeries?: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    edges: { node: { id: string; startTimeScheduled: string | null; teams: { baseInfo: { name: string } | null }[] } }[];
  };
};

/** The series of a GRID tournament and of its sub tournaments (stages, brackets). `tournamentId` must be digits only. */
export async function fetchTournamentSeries(tournamentId: string): Promise<TournamentSeries> {
  if (!isGridId(tournamentId)) return { ok: false, error: "notFound" };
  const known = await gridRequest<{ tournament?: { id: string } | null }>(CENTRAL_PATH, `{ tournament(id: "${tournamentId}") { id } }`);
  if (!known) return { ok: false, error: "unavailable" };
  if (!known.data?.tournament) {
    console.warn("[grid] tournament %s: not found (%s)", tournamentId, errorText(known));
    return { ok: false, error: "notFound" };
  }

  const series: GridScheduledSeries[] = [];
  let after: string | null = null;
  for (let page = 0; page < MAX_SERIES_PAGES; page++) {
    const body: GraphqlAnswer<SeriesPage> | null = await gridRequest<SeriesPage>(
      CENTRAL_PATH,
      `{ allSeries(filter: { tournament: { id: { in: ["${tournamentId}"] }, includeChildren: { equals: true } } }, first: 50${
        after ? `, after: ${JSON.stringify(after)}` : ""
      }) { pageInfo { hasNextPage endCursor } edges { node { id startTimeScheduled teams { baseInfo { name } } } } } }`,
    );
    const result: SeriesPage["allSeries"] = body?.data?.allSeries;
    if (!result) return { ok: false, error: "unavailable" };
    series.push(
      ...result.edges.map(({ node }) => ({
        id: node.id,
        startTime: node.startTimeScheduled,
        teams: node.teams.map((team) => team.baseInfo?.name ?? ""),
      })),
    );
    if (!result.pageInfo.hasNextPage) break;
    after = result.pageInfo.endCursor;
  }
  return { ok: true, series };
}
