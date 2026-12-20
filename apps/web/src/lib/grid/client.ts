/**
 * GC-Stats - client
 *
 * Client of GRID's Series State API (GraphQL), the live and final state of a series. Never throws.
 *
 * GRID_API_KEY is the key GRID gives. GRID_API_URL is its host: https://api-op.grid.gg (Open Access, default)
 * or https://api.grid.gg (commercial access).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { parseSeriesState, type LiveSeries } from "./series-state";

const DEFAULT_URL = "https://api-op.grid.gg";
const PATH = "/live-data-feed/series-state/graphql";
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

/** The series, null when GRID can't give it (not configured, unreachable, unknown series). The reason is logged. */
export async function fetchSeriesState(seriesId: string): Promise<LiveSeries | null> {
  const key = process.env.GRID_API_KEY;
  if (!key) return null;
  const base = (process.env.GRID_API_URL || DEFAULT_URL).replace(/\/$/, "");

  try {
    const response = await fetch(`${base}${PATH}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key },
      body: JSON.stringify({ query: QUERY, variables: { id: seriesId } }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      console.warn("[grid] series %s: HTTP %d", seriesId, response.status);
      return null;
    }
    const body = (await response.json()) as { data?: { seriesState?: unknown }; errors?: { message?: string }[] };
    const series = body.data?.seriesState ? parseSeriesState(body.data.seriesState) : null;
    if (!series) console.warn("[grid] series %s: no usable state (%s)", seriesId, body.errors?.map((e) => e.message).join(", ") ?? "empty answer");
    return series;
  } catch (error) {
    console.warn("[grid] series %s: request failed (%s)", seriesId, error instanceof Error ? error.message : String(error));
    return null;
  }
}
