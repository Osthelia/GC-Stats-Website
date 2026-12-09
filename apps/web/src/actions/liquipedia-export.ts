/**
 * GC-Stats - liquipedia-export
 *
 * Loads one Liquipedia wikicode on demand for the tournament export page
 * modals. The data is already public on the site, so no permission is needed.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { getLiquipediaMatchWikicode } from "@/lib/liquipedia-match-data";
import { getLiquipediaLolMatchWikicode } from "@/lib/liquipedia-lol-match-data";
import { getTournamentParticipantsWikicode } from "@/lib/liquipedia-participants-data";
import { getTournamentTalentWikicode } from "@/lib/liquipedia-talent-data";
import { getTournamentInfoboxWikicode } from "@/lib/liquipedia-infobox-data";
import { getPublicTournamentHeader } from "@/lib/tournament-bracket-data";
import { gameHasLiquipediaMatches, gameHasSeriesGames, type GameSlug } from "@gc-stats/db/game";

export type LiquipediaExportResult =
  { ok: true; wikicode: string; unlinkedTeams: string[]; unlinkedPeopleCount: number } | { ok: false; error: "invalid" | "notFound" };

async function visibleTournament(game: GameSlug, tournamentId: number): Promise<boolean> {
  return Number.isInteger(tournamentId) && (await getPublicTournamentHeader(game, tournamentId)) !== null;
}

export async function loadMatchWikicode(game: GameSlug, tournamentId: number, matchId: number): Promise<LiquipediaExportResult> {
  if (!gameHasLiquipediaMatches(game) || !Number.isInteger(tournamentId) || !Number.isInteger(matchId)) return { ok: false, error: "invalid" };
  if (!(await visibleTournament(game, tournamentId))) return { ok: false, error: "notFound" };
  const match = await (gameHasSeriesGames(game) ? getLiquipediaLolMatchWikicode : getLiquipediaMatchWikicode)(game, matchId);
  // The match must belong to the tournament whose page asked for it.
  if (!match || match.tournamentId !== tournamentId || match.tournamentIsGhost) return { ok: false, error: "notFound" };
  return { ok: true, wikicode: match.wikicode, unlinkedTeams: match.unlinkedTeams, unlinkedPeopleCount: 0 };
}

export async function loadParticipantsWikicode(game: GameSlug, tournamentId: number): Promise<LiquipediaExportResult> {
  if (!(await visibleTournament(game, tournamentId))) return { ok: false, error: "notFound" };
  const data = await getTournamentParticipantsWikicode(game, tournamentId);
  return { ok: true, wikicode: data.wikicode, unlinkedTeams: data.unlinkedTeams, unlinkedPeopleCount: data.unlinkedPeopleCount };
}

export async function loadInfoboxWikicode(game: GameSlug, tournamentId: number): Promise<LiquipediaExportResult> {
  if (!(await visibleTournament(game, tournamentId))) return { ok: false, error: "notFound" };
  const wikicode = await getTournamentInfoboxWikicode(game, tournamentId);
  return wikicode ? { ok: true, wikicode, unlinkedTeams: [], unlinkedPeopleCount: 0 } : { ok: false, error: "notFound" };
}

export async function loadTalentWikicode(game: GameSlug, tournamentId: number): Promise<LiquipediaExportResult> {
  if (!(await visibleTournament(game, tournamentId))) return { ok: false, error: "notFound" };
  const data = await getTournamentTalentWikicode(game, tournamentId);
  return data.creditCount > 0
    ? { ok: true, wikicode: data.wikicode, unlinkedTeams: [], unlinkedPeopleCount: data.unlinkedPeopleCount }
    : { ok: false, error: "notFound" };
}
