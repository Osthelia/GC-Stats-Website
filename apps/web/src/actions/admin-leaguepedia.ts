/**
 * GC-Stats - admin-leaguepedia
 *
 * Admin server actions of a LoL tournament's games: the Leaguepedia link (base page and game list, each a
 * request to Leaguepedia whose result says what happened to the list) and the games of a series, from loading a
 * game into the import preview and storing it (from Leaguepedia or Riot) to "Find games".
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia License v1.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { eq } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { PERMISSIONS, lolTournaments } from "@gc-stats/db";
import { requireActorPermission } from "@/lib/rbac";
import { logActivity } from "@/lib/activity-log";
import { getLeaguepediaLinkStatus, normalizeBasePage } from "@/lib/admin-leaguepedia";
import { refreshGameList, type GameListError } from "@/lib/leaguepedia-games";
import { isGameListOnCooldown } from "@/lib/leaguepedia-game-list-cooldown";
import { getAdminMatch } from "@/lib/admin-matches";
import {
  prepareGame,
  commitGame,
  type GameLoadMode,
  type GameRef,
  type PrepareResult,
  type CommitResult,
  type PlayerMapping,
} from "@/lib/lol-import/fetch-league-game";
import { listPersonAccounts, type PersonAccountSummary } from "@/lib/lol-accounts";
import { isRiotCluster, type LeagueSide } from "@gc-stats/lol-stats-engine";
import { findGames, getFindGamesBasis, type FindGamesBasis, type FindGamesInput, type FindGamesResult } from "@/lib/lol-import/find-games";
import { matchTag } from "@/lib/cache-tags";
import { updateTag } from "next/cache";

export type { LeaguepediaGameOption } from "@/lib/admin-leaguepedia";

export type LeaguepediaLinkError = "invalidBasePage" | "notFound" | "notLinked" | "cooldown" | "missingConfig" | "fetch" | "gameClaimed";

export type LeaguepediaLinkResult = { ok: true; games: number } | { ok: false; error: LeaguepediaLinkError };

async function requireLolActor(): Promise<string> {
  const access = await requireActorPermission(PERMISSIONS.tournamentsManage, "lol");
  return access.userId;
}

/** Saves the base page and reads the game list. The link is only saved when the list was read. */
export async function saveLeaguepediaBasePage(tournamentId: number, basePage: string): Promise<LeaguepediaLinkResult> {
  const actorUserId = await requireLolActor();
  const overviewPage = normalizeBasePage(basePage);
  if (!overviewPage) return { ok: false, error: "invalidBasePage" };

  const [tournament] = await db.select({ id: lolTournaments.id }).from(lolTournaments).where(eq(lolTournaments.id, tournamentId));
  if (!tournament) return { ok: false, error: "notFound" };

  const result = await refreshGameList(tournamentId, overviewPage);
  if (!result.ok) return { ok: false, error: fetchError(result.error) };

  await logActivity({
    game: "lol",
    subject: "tournament",
    subjectId: tournamentId,
    event: "updated",
    description: `Set the Leaguepedia base page of tournament #${tournamentId} to ${overviewPage} (${result.data} games)`,
    actorUserId,
  });
  return { ok: true, games: result.data };
}

/** Reads the game list again from the saved base page, at most once an hour (the Leaguepedia bot account is rate limited). */
export async function refreshLeaguepediaGameList(tournamentId: number): Promise<LeaguepediaLinkResult> {
  const actorUserId = await requireLolActor();
  const { overviewPage, gamesFetchedAt } = await getLeaguepediaLinkStatus(tournamentId);
  if (!overviewPage) return { ok: false, error: "notLinked" };
  if (isGameListOnCooldown(gamesFetchedAt)) return { ok: false, error: "cooldown" };

  const result = await refreshGameList(tournamentId, overviewPage);
  if (!result.ok) return { ok: false, error: fetchError(result.error) };

  await logActivity({
    game: "lol",
    subject: "tournament",
    subjectId: tournamentId,
    event: "updated",
    description: `Refreshed the Leaguepedia game list of tournament #${tournamentId} (${result.data} games)`,
    actorUserId,
  });
  return { ok: true, games: result.data };
}

export type { GamePreview, PreviewPlayer, PlayerMapping, PersonRef, GameImportError, GameRef } from "@/lib/lol-import/fetch-league-game";
export type { PersonAccountSummary } from "@/lib/lol-accounts";
export type { FindGamesBasis, FindGamesError, FindGamesIncomplete, FindGamesResult, FoundGame, FoundGameSide } from "@/lib/lol-import/find-games";

export type FindGamesRequest = Pick<FindGamesInput, "cluster" | "start" | "end" | "riotIds">;

export type PrepareGameInput = { game: GameRef; mode: GameLoadMode; gameId: number | null };
export type CommitGameInput = {
  mode: GameLoadMode;
  gameId: number | null;
  game: GameRef;
  order: number;
  entrantIdBySide: Record<LeagueSide, number>;
  mappings: PlayerMapping[];
  roleOverrides: Record<string, string | null>;
};

/** The match, when it exists and belongs to the tournament in the URL. */
async function matchOfTournament(tournamentId: number, matchId: number) {
  const match = await getAdminMatch("lol", matchId);
  return match && match.tournamentId === tournamentId ? match : null;
}

/** Loads a Leaguepedia game for the preview. Nothing is written except the raw copy in the bucket. */
export async function prepareGameForMatch(tournamentId: number, matchId: number, input: PrepareGameInput): Promise<PrepareResult> {
  await requireLolActor();
  if (!(await matchOfTournament(tournamentId, matchId))) return { ok: false, error: { kind: "noData" } };
  return prepareGame({ tournamentId, matchId, ...input });
}

/** Stores the game with the admin's player links and entrant sides. */
export async function commitGameForMatch(tournamentId: number, matchId: number, input: CommitGameInput): Promise<CommitResult> {
  const actorUserId = await requireLolActor();
  if (!(await matchOfTournament(tournamentId, matchId))) return { ok: false, error: { kind: "noData" } };

  const result = await commitGame({ tournamentId, matchId, ...input });
  if (result.ok) {
    updateTag(matchTag("lol", matchId));
    await logActivity({
      game: "lol",
      subject: "match",
      subjectId: matchId,
      event: "updated",
      description: `Stored game ${input.order} of match #${matchId} from ${input.game.source === "riot" ? "Riot" : "Leaguepedia"} (${input.mode})`,
      actorUserId,
      properties: { mode: input.mode, source: input.game.source, gameId: result.gameId, linkedAccounts: input.mappings.length },
    });
  }
  return result;
}

/** The Riot accounts a person already has, for the note in the import preview when a new one is added to them. */
export async function getLolPersonAccounts(personId: number): Promise<PersonAccountSummary[]> {
  await requireLolActor();
  if (!Number.isInteger(personId)) return [];
  return (await listPersonAccounts(personId)).map(({ platform, realm }) => ({ platform, realm }));
}

/** The region, schedule, default window and per-team account counts "Find games" starts from. */
export async function getFindGamesBasisForMatch(tournamentId: number, matchId: number, cluster: string | null): Promise<FindGamesBasis | null> {
  await requireLolActor();
  if (!(await matchOfTournament(tournamentId, matchId))) return null;
  return getFindGamesBasis(tournamentId, matchId, isRiotCluster(cluster) ? cluster : null);
}

/** Searches the tournament-code games of the series. Returns the games it found; nothing is stored. */
export async function findGamesForMatch(tournamentId: number, matchId: number, request: FindGamesRequest): Promise<FindGamesResult> {
  await requireLolActor();
  if (!(await matchOfTournament(tournamentId, matchId))) return { ok: false, error: { kind: "noData" } };
  const riotIds = Array.isArray(request.riotIds) ? request.riotIds.filter((id): id is string => typeof id === "string").slice(0, 10) : [];
  return findGames({ tournamentId, matchId, cluster: String(request.cluster), start: String(request.start), end: String(request.end), riotIds });
}

function fetchError(error: GameListError): LeaguepediaLinkError {
  if (error.kind === "missingConfig") return "missingConfig";
  return error.kind === "gameClaimed" ? "gameClaimed" : "fetch";
}
