/**
 * GC-Stats - fetch-map-data
 *
 * Orchestrates fetching one map's data from the Riot relay: resolves the
 * tournament's region, pulls the raw match, resolves player identities
 * (failing with `missingPuuids`/`teamColorAmbiguous` when admin input is
 * needed), then stores the result and tries to auto-complete the match.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, isNull, or } from "drizzle-orm";
// adminDb: these reads must see writes made moments earlier.
import { adminDb as db } from "@gc-stats/db/client";
import { gameTables, valorantTablesOf } from "@gc-stats/db";
import { getMatch, type RiotRelayRegion } from "@/lib/riot-relay-client";
import { getRiotContent, resolveAgentName } from "@/lib/riot-content-client";
import { maybeAutoCompleteMatchFromMaps } from "@/lib/bracket/auto-complete-match";
import { findMissingPuuids, findPersonIdsByPuuids, persistPuuidMapping, type RiotPlayerRef, type RiotIdClient } from "./identity-resolution";
import { resolveRiotRegion } from "./riot-region";
import { storeMapData } from "./store-map-data";
import { decideTeamAColor } from "./team-side";
import { loadSideSources } from "./team-side-sources";
import { findSetOfContainer, rememberSetRiotClient } from "./set-riot-client";
import { linkCoveragePlayers } from "@/lib/open-coverage/identity";
import { recordSeenEsportsAccounts } from "@/lib/val-esports-accounts";
import type { FetchMapResult } from "./types";
import type { GameSlug } from "@gc-stats/db/game";

export interface FetchMapOptions {
  puuidMapping?: Map<string, number>;
  teamAColor?: "Red" | "Blue";
}

export async function fetchMapData(game: GameSlug, mapId: number, options: FetchMapOptions = {}): Promise<FetchMapResult> {
  const { matches, stageContainers, stages, tournaments } = gameTables(game);
  const { maps } = valorantTablesOf(game);
  const [row] = await db
    .select({
      mapId: maps.id,
      apiMatchId: maps.apiMatchId,
      matchId: matches.id,
      containerId: matches.containerId,
      entrantAId: matches.entrantAId,
      entrantBId: matches.entrantBId,
      tournamentRegion: tournaments.region,
    })
    .from(maps)
    .innerJoin(matches, eq(matches.id, maps.matchId))
    .innerJoin(stageContainers, eq(stageContainers.id, matches.containerId))
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .innerJoin(tournaments, eq(tournaments.id, stages.tournamentId))
    .where(eq(maps.id, mapId))
    .limit(1);

  if (!row) return { ok: false, error: { kind: "mapNotFound" } };
  if (!row.apiMatchId) return { ok: false, error: { kind: "noMatchId" } };
  if (row.entrantAId === null || row.entrantBId === null) return { ok: false, error: { kind: "entrantsNotSet" } };

  const region: RiotRelayRegion | null = resolveRiotRegion(row.tournamentRegion);
  if (!region) return { ok: false, error: { kind: "regionNotConfigured" } };

  const set = await findSetOfContainer(game, row.containerId);
  const relayResult = await getMatch(region, row.apiMatchId, { esportsFirst: set?.riotClient === "esports" });
  if (!relayResult.ok) return { ok: false, error: { kind: "relay", relayError: relayResult.error } };

  const match = relayResult.data;
  if (!match.matchInfo || !Array.isArray(match.players) || !Array.isArray(match.teams)) {
    return { ok: false, error: { kind: "invalidResponse" } };
  }

  // Content is fetched for the tournament's actual region, never `servedByRegion`:
  // "esports" is a valid match-v1 shard for the relay's retry but not a valid
  // content-v1 shard, so using it here would silently return empty content.
  const content = await getRiotContent(region);
  const riotClient: RiotIdClient = relayResult.servedByRegion === "esports" ? "esports" : "live";

  const playerRefs: RiotPlayerRef[] = match.players
    .filter((p) => !p.isObserver)
    .map((p) => ({ puuid: p.puuid, gameName: p.gameName, tagLine: p.tagLine, teamId: p.teamId, characterId: p.characterId }));

  const manualMapping = options.puuidMapping ?? new Map<string, number>();
  if (manualMapping.size > 0) {
    const persistResult = await persistPuuidMapping(game, manualMapping, riotClient);
    if (!persistResult.ok) return { ok: false, error: persistResult.error };
  }

  // A followed tournament names its players, they are linked or created before anyone is asked
  if (game === "valorant") {
    try {
      await linkCoveragePlayers(row.mapId, playerRefs, riotClient);
    } catch (err) {
      console.warn("[map-fetch] coverage players of map #%s failed: %s", row.mapId, err instanceof Error ? err.message : String(err));
    }
  }

  const known = await findPersonIdsByPuuids(
    game,
    playerRefs.map((p) => p.puuid),
    riotClient,
  );

  const missing = findMissingPuuids(playerRefs, known, new Map(), content);
  if (missing.length > 0) {
    return { ok: false, error: { kind: "missingPuuids", players: missing } };
  }

  const side = options.teamAColor ? null : decideTeamAColor(await loadSideSources(game, row.mapId, row.entrantAId, row.entrantBId), playerRefs, known);
  const teamAColor = options.teamAColor ?? (side?.certain ? side.color : null);
  if (!teamAColor) {
    const rosters = (["Red", "Blue"] as const).map((color) => ({
      color,
      score: match.teams.find((t) => t.teamId === color)?.roundsWon ?? null,
      players: playerRefs
        .filter((p) => p.teamId === color)
        .map((p) => ({ displayName: `${p.gameName}#${p.tagLine}`, agentName: resolveAgentName(content, p.characterId) })),
    }));
    return { ok: false, error: { kind: "teamColorAmbiguous", rosters, suggested: side?.color ?? null } };
  }

  await storeMapData(match, {
    mapId: row.mapId,
    entrantAId: row.entrantAId,
    entrantBId: row.entrantBId,
    teamAColor,
    personIdByPuuid: known,
    content,
  });

  if (set && !set.riotClient) await rememberSetRiotClient(game, set.id, riotClient === "esports" ? "esports" : "region");

  if (riotClient === "esports") {
    try {
      await recordSeenEsportsAccounts(playerRefs, new Date(match.matchInfo.gameStartMillis));
    } catch (err) {
      console.warn("[map-fetch] esports account update failed for map #%s: %s", row.mapId, err instanceof Error ? err.message : String(err));
    }
  }

  // "release-13.05-shipping-11-5350494" -> "13.05"
  const patch = match.matchInfo.gameVersion?.match(/^release-(\d+(?:\.\d+)*)/)?.[1];
  if (patch) {
    await db
      .update(matches)
      .set({ patch })
      .where(and(eq(matches.id, row.matchId), or(isNull(matches.patch), eq(matches.patch, ""))));
  }

  try {
    await maybeAutoCompleteMatchFromMaps(game, row.matchId);
  } catch (err) {
    console.warn("[map-fetch] auto-complete failed for match #%s: %s", row.matchId, err instanceof Error ? err.message : String(err));
  }

  return { ok: true };
}
