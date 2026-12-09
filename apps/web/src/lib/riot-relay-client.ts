/**
 * GC-Stats - riot-relay-client
 *
 * Client for RiotRelay's Valorant routes, a thin cache/proxy in front of the official Riot match-v1 API. On
 * GET/renew it returns the Riot payload byte-for-byte, so `RiotMatchDto` here is exactly Riot's own contract.
 * The request side (config, transport, error types) lives in riot-relay-transport, shared with the League client.
 * Mirrors twitch-client.ts conventions: env read at the point of use, never throws, `console.warn` on
 * unexpected failures.
 *
 * RiotRelay stays private: it is reached through RIOT_RELAY_URL, the
 * in-cluster Service URL, and has no public ingress.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { RiotMatchDto } from "@gc-stats/map-stats-engine";
import { callRelay, relayConfig, type RiotRelayError } from "./riot-relay-transport";

export type { RiotRelayError } from "./riot-relay-transport";

export type RiotRelayRegion = "ap" | "br" | "esports" | "eu" | "kr" | "latam" | "na";
export const RIOT_RELAY_REGIONS: RiotRelayRegion[] = ["ap", "br", "esports", "eu", "kr", "latam", "na"];

export type RiotRelayResult<T> = { ok: true; data: T; servedByRegion: RiotRelayRegion } | { ok: false; error: RiotRelayError };

function isOurSideError(error: RiotRelayError): boolean {
  return error.kind === "missingConfig" || error.kind === "invalidRequest" || error.kind === "relayUnauthorized";
}

/**
 * GET a match. Tries the region then the fixed `esports` region (VALORANT esports matches live on a separate Riot
 * dataset than the tournament's own region), or the other way round when `esportsFirst` is set.
 */
/** `allowRetry` is asked before the second relay call and can refuse it, to keep a request budget. */
export async function getMatch(
  region: RiotRelayRegion,
  matchId: string,
  { esportsFirst = false, allowRetry }: { esportsFirst?: boolean; allowRetry?: () => boolean } = {},
): Promise<RiotRelayResult<RiotMatchDto>> {
  const config = relayConfig();
  if (!config) return { ok: false, error: { kind: "missingConfig" } };

  const call = (target: RiotRelayRegion) => callRelay<RiotMatchDto>(`/match/${target}/${encodeURIComponent(matchId)}`, { method: "GET" }, config);
  const [preferred, other]: RiotRelayRegion[] = esportsFirst ? ["esports", region] : [region, "esports"];

  const first = await call(preferred!);
  if (first.ok) return { ...first, servedByRegion: preferred! };
  if (region === "esports" || isOurSideError(first.error) || (allowRetry && !allowRetry())) return first;

  const retry = await call(other!);
  return retry.ok ? { ...retry, servedByRegion: other! } : retry;
}

export type RiotMatchlistEntry = { matchId: string; gameStartTimeMillis: number; queueId: string };

/** `games` are the custom ones, newest first. `oldestAt` is how far back the whole history goes, null when it is empty. */
export type RiotMatchlist = { games: RiotMatchlistEntry[]; oldestAt: number | null };

/** The recent games of a player. Only custom games have an empty queue id. */
export async function getMatchlist(region: RiotRelayRegion, puuid: string): Promise<RiotRelayResult<RiotMatchlist>> {
  const config = relayConfig();
  if (!config) return { ok: false, error: { kind: "missingConfig" } };

  const result = await callRelay<{ history?: RiotMatchlistEntry[] }>(`/val/matches/${region}/by-puuid/${encodeURIComponent(puuid)}`, { method: "GET" }, config);
  if (!result.ok) return result;
  if (!Array.isArray(result.data.history)) return { ok: false, error: { kind: "invalidResponse" } };
  const { history } = result.data;
  const games = history.filter((entry) => entry.queueId === "").sort((a, b) => b.gameStartTimeMillis - a.gameStartTimeMillis);
  const oldestAt = history.length > 0 ? Math.min(...history.map((entry) => entry.gameStartTimeMillis)) : null;
  return { ok: true, data: { games, oldestAt }, servedByRegion: region };
}

export type RiotAccountRegion = "americas" | "asia" | "europe" | "esports";
export type RiotAccountDto = { puuid: string; gameName: string; tagLine: string };

export async function getAccountByRiotId(region: RiotAccountRegion, gameName: string, tagLine: string) {
  const config = relayConfig();
  if (!config) return { ok: false as const, error: { kind: "missingConfig" } as const };

  const path = `/val/account/${region}/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`;
  return callRelay<RiotAccountDto>(path, { method: "GET" }, config);
}

/** Forces the relay to refetch this match from Riot (cache refresh only, does not return the data). */
export async function renewMatch(
  region: RiotRelayRegion,
  matchId: string,
  { esportsFirst = false }: { esportsFirst?: boolean } = {},
): Promise<RiotRelayResult<void>> {
  const config = relayConfig();
  if (!config) return { ok: false, error: { kind: "missingConfig" } };

  const call = (target: RiotRelayRegion) => callRelay<void>(`/match/${target}/${encodeURIComponent(matchId)}/renew`, { method: "POST" }, config);
  const [preferred, other]: RiotRelayRegion[] = esportsFirst ? ["esports", region] : [region, "esports"];

  const first = await call(preferred!);
  if (first.ok) return { ...first, servedByRegion: preferred! };
  if (region === "esports" || isOurSideError(first.error)) return first;

  const retry = await call(other!);
  return retry.ok ? { ...retry, servedByRegion: other! } : retry;
}

export interface MergeSegmentInput {
  matchId: string;
  /** 1-indexed round numbers as entered by the operator; converted to Riot's 0-indexed `roundNum` before the call. */
  startRound: number;
  /** `null` takes every round up to the segment match's last one. */
  endRound: number | null;
  /** Appends the selected rounds after the previous segments instead of keeping their own numbering. */
  renumber: boolean;
}

/** Fuses 2-5 Riot match ids (a game split by a reconnection) into one synthetic "GCS-..." match id. No region retry — the operator picks the region explicitly. */
export async function mergeMatch(region: RiotRelayRegion, segments: MergeSegmentInput[]): Promise<RiotRelayResult<RiotMatchDto>> {
  const config = relayConfig();
  if (!config) return { ok: false, error: { kind: "missingConfig" } };

  const body = JSON.stringify({
    segments: segments.map((s) => ({
      matchId: s.matchId,
      startRound: s.startRound - 1,
      endRound: s.endRound === null ? null : s.endRound - 1,
      renumber: s.renumber,
    })),
  });

  const result = await callRelay<RiotMatchDto>(`/match/${region}/merge`, { method: "POST", headers: { "Content-Type": "application/json" }, body }, config);
  return result.ok ? { ...result, servedByRegion: region } : result;
}
