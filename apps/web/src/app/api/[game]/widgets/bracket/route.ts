/**
 * GC-Stats - route
 *
 * Public data endpoint for the Bracket widget (served by the separate Widgets
 * front): one public stage of a tournament, with its brackets, groups, matches
 * and standings. The front picks which containers to draw.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { NextResponse } from "next/server";
import { checkRateLimitDb } from "@/lib/rate-limit-db";
import { getClientIp } from "@/lib/client-ip";
import { getCurrentLogoUrlsThemed } from "@/lib/admin-logos";
import { getPublicTournamentHeader, getPublicTournamentStages, type PublicBracketMatch, type PublicStageContainer } from "@/lib/tournament-bracket-data";
import { SITE_URL, intParamError, widgetPreflight } from "@/lib/widget-api";
import { gameFromParams } from "@/lib/game";
import { publicGameGate } from "@/lib/api/game-gate";

const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  // Results come in match by match, a short shared cache keeps a stream's refresh off the database
  "Cache-Control": "public, s-maxage=15, stale-while-revalidate=15",
};

function error(status: number, message: string) {
  return NextResponse.json({ error: message }, { status, headers: { ...HEADERS, "Cache-Control": "no-store" } });
}

function absoluteUrl(url: string | null): string | null {
  if (!url) return null;
  return url.startsWith("/") ? `${SITE_URL}${url}` : url;
}

type Entrant = { id: string; name: string; short_name: string | null; logo_url: string | null };

function entrant(id: number | null, name: string | null, logoUrl: string | null): Entrant | null {
  return id === null ? null : { id: String(id), name: name ?? `#${id}`, short_name: null, logo_url: absoluteUrl(logoUrl) };
}

function matchJson(m: PublicBracketMatch) {
  return {
    id: String(m.id),
    container_id: String(m.containerId),
    round: m.round,
    order: m.displayOrder,
    label: m.label,
    status: m.status,
    team_a: entrant(m.entrantAId, m.entrantAName, m.entrantALogoUrl),
    team_b: entrant(m.entrantBId, m.entrantBName, m.entrantBLogoUrl),
    score_a: m.scoreA,
    score_b: m.scoreB,
    winner_id: m.winnerId === null ? null : String(m.winnerId),
  };
}

function containerJson(c: PublicStageContainer) {
  const isGroup = c.containerType === "group";
  const config = c.config as { type?: unknown } | null;
  return {
    id: String(c.id),
    name: c.name,
    kind: isGroup ? "group" : "bracket",
    format: isGroup && typeof config?.type === "string" ? config.type : null,
    matches: (isGroup ? (c.matches ?? []) : (c.graph?.matches ?? [])).map(matchJson),
    edges: (c.graph?.edges ?? []).map((e) => ({ from: String(e.fromMatchId), to: String(e.toMatchId), result: e.fromResult })),
    standings: (c.standings ?? []).map((row) => ({
      team: entrant(Number(row.id), row.displayName, row.logoUrl),
      rank: row.rank,
      wins: row.wins,
      losses: row.losses,
      map_wins: row.mapWins,
      map_losses: row.mapLosses,
      round_diff: row.roundWins - row.roundLosses,
      points: c.showPoints ? (row.points ?? 0) : null,
    })),
  };
}

export function OPTIONS() {
  return widgetPreflight();
}

export async function GET(request: Request, { params }: { params: Promise<{ game: string }> }) {
  const game = await gameFromParams(params);
  const hidden = publicGameGate(game);
  if (hidden) return hidden;
  if (!(await checkRateLimitDb(`bracket-widget:${getClientIp(request.headers)}`, 10_000, 60))) return error(429, "Too many requests");
  const { searchParams } = new URL(request.url);
  const invalid = intParamError(searchParams, "tournament_id") ?? intParamError(searchParams, "stage");
  if (invalid) return error(400, invalid);
  const tournamentId = Number(searchParams.get("tournament_id"));
  if (!tournamentId) return error(400, 'Missing "tournament_id"');
  const stageId = Number(searchParams.get("stage")) || null;

  const [header, logos, { stages, activeStage }] = await Promise.all([
    getPublicTournamentHeader(game, tournamentId),
    getCurrentLogoUrlsThemed("tournament", [tournamentId], game),
    getPublicTournamentStages(game, tournamentId, stageId),
  ]);
  if (!header) return error(404, "Tournament not found");
  // An unknown stage would silently show another one, so it is refused
  if (stageId && activeStage?.id !== stageId) return error(404, "Stage not found");

  return NextResponse.json(
    {
      game,
      tournament: { name: header.name, logo_url: absoluteUrl(logos.get(tournamentId)?.dark ?? null) },
      stages: stages.map((s) => ({ id: String(s.id), name: s.name })),
      stage: activeStage ? { id: String(activeStage.id), name: activeStage.name } : null,
      containers: (activeStage?.containers ?? []).map(containerJson),
    },
    { headers: HEADERS },
  );
}
