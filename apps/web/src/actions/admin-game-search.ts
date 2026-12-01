/**
 * GC-Stats - admin-game-search
 *
 * Admin server actions of the game search tool of a map.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { PERMISSIONS } from "@gc-stats/db";
import type { GameSlug } from "@gc-stats/db/game";
import { requireActorPermission } from "@/lib/rbac";
import { dismissFetchCandidate } from "@/lib/auto-fetch/candidates";
import { logActivity } from "@/lib/activity-log";
import {
  loadSearchContext,
  previewGames,
  searchPersonGames,
  searchRiotIdGames,
  searchSuggestedGames,
  suggestPlayers,
  type GameListResult,
  type GamePreviewResult,
  type GameSearchError,
  type SuggestedTeam,
} from "@/lib/game-search/search";

export type { FoundGame, GamePreview, GameSearchError, PreviewTeam, SuggestedPlayer, SuggestedTeam } from "@/lib/game-search/search";

export type RiotIdFieldErrors = Partial<Record<"gameName" | "tagLine", "required" | "invalid">>;
export type RiotIdSearchResult = GameListResult | { ok: false; fieldErrors: RiotIdFieldErrors };

/** Rejects a game the auto fetch offered for a map, it is not offered again. */
export async function dismissFetchSuggestion(game: GameSlug, mapId: number, apiMatchId: string): Promise<{ ok: true } | { ok: false }> {
  const access = await requireActorPermission(PERMISSIONS.tournamentsManage, game);
  if (game !== "valorant" || !Number.isSafeInteger(mapId) || mapId <= 0 || !MATCH_ID_RE.test(String(apiMatchId))) return { ok: false };
  if (!(await dismissFetchCandidate(mapId, apiMatchId))) return { ok: false };
  await logActivity({
    subject: "map",
    subjectId: mapId,
    event: "updated",
    description: `Dismissed a suggested game of map #${mapId}`,
    actorUserId: access.userId,
    properties: { section: "fetch", apiMatchId },
  });
  return { ok: true };
}

const MATCH_ID_RE = /^[A-Za-z0-9_-]{1,100}$/;
const PREVIEW_BATCH = 8;

async function contextOf(game: GameSlug, mapId: number) {
  await requireActorPermission(PERMISSIONS.tournamentsManage, game);
  if (game !== "valorant" || !Number.isSafeInteger(mapId) || mapId <= 0) return { ok: false as const, error: { kind: "mapNotFound" } as const };
  return loadSearchContext(game, mapId);
}

export async function getSuggestedPlayers(
  game: GameSlug,
  mapId: number,
): Promise<{ ok: true; teams: SuggestedTeam[] } | { ok: false; error: GameSearchError }> {
  const loaded = await contextOf(game, mapId);
  if (!loaded.ok) return loaded;
  return { ok: true, teams: await suggestPlayers(game, loaded.context) };
}

export async function searchGamesOfPerson(game: GameSlug, mapId: number, personId: number): Promise<GameListResult> {
  const loaded = await contextOf(game, mapId);
  if (!loaded.ok) return loaded;
  if (!Number.isSafeInteger(personId) || personId <= 0) return { ok: false, error: { kind: "noAccount" } };
  return searchPersonGames(game, loaded.context, personId);
}

export async function searchGamesOfSuggested(game: GameSlug, mapId: number): Promise<GameListResult> {
  const loaded = await contextOf(game, mapId);
  if (!loaded.ok) return loaded;
  return searchSuggestedGames(game, loaded.context);
}

export async function searchGamesOfRiotId(game: GameSlug, mapId: number, input: { gameName: string; tagLine: string }): Promise<RiotIdSearchResult> {
  const loaded = await contextOf(game, mapId);
  if (!loaded.ok) return loaded;

  const gameName = String(input.gameName ?? "").trim();
  const tagLine = String(input.tagLine ?? "")
    .trim()
    .replace(/^#/, "");
  const fieldErrors: RiotIdFieldErrors = {};
  if (!gameName) fieldErrors.gameName = "required";
  else if ([...gameName].length < 3 || [...gameName].length > 16 || /[#/\p{Cc}]/u.test(gameName)) fieldErrors.gameName = "invalid";
  if (!tagLine) fieldErrors.tagLine = "required";
  else if (!/^[\p{L}\p{N}]{3,5}$/u.test(tagLine)) fieldErrors.tagLine = "invalid";
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  return searchRiotIdGames(loaded.context, gameName, tagLine);
}

export async function getGamePreviews(game: GameSlug, mapId: number, matchIds: string[]): Promise<GamePreviewResult> {
  const loaded = await contextOf(game, mapId);
  if (!loaded.ok) return loaded;
  const ids = Array.isArray(matchIds) ? matchIds.filter((id) => typeof id === "string" && MATCH_ID_RE.test(id)).slice(0, PREVIEW_BATCH) : [];
  if (ids.length === 0) return { ok: true, previews: [], unreadable: 0, a: null, b: null };
  return previewGames(game, loaded.context, ids);
}
