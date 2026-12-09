/**
 * GC-Stats - route
 *
 * Public data endpoint for the end of map Scoreboard widget (served by the
 * separate Widgets front): one completed map of a match, the latest by default.
 * Never cached, a new map shows up as soon as it is imported.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { NextResponse } from "next/server";
import { checkRateLimitDb } from "@/lib/rate-limit-db";
import { getClientIp } from "@/lib/client-ip";
import { getMatchHeader, getMatchMaps, type MatchMapPlayerRow, type MatchSide } from "@/lib/match-page-data";
import { getCurrentLogoUrlsThemed } from "@/lib/admin-logos";
import { SITE_URL, intParamError, widgetPreflight } from "@/lib/widget-api";
import { mapSplashHdUrl } from "@/lib/valorant-maps";
import { gameFromParams } from "@/lib/game";
import { publicGameGate } from "@/lib/api/game-gate";
import { gameHasMaps } from "@gc-stats/db/game";

const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
};

function error(status: number, message: string) {
  return NextResponse.json({ error: message }, { status, headers: HEADERS });
}

function absoluteUrl(url: string | null): string | null {
  if (!url) return null;
  return url.startsWith("/") ? `${SITE_URL}${url}` : url;
}

export function OPTIONS() {
  return widgetPreflight();
}

export async function GET(request: Request, { params }: { params: Promise<{ game: string }> }) {
  const game = await gameFromParams(params);
  const hidden = publicGameGate(game);
  if (hidden) return hidden;
  if (!gameHasMaps(game)) return error(404, "Widget not available for this game");
  if (!(await checkRateLimitDb(`scoreboard-widget:${getClientIp(request.headers)}`, 10_000, 150))) return error(429, "Too many requests");
  const { searchParams } = new URL(request.url);
  const invalid = intParamError(searchParams, "match_id") ?? intParamError(searchParams, "map");
  if (invalid) return error(400, invalid);
  const matchId = Number(searchParams.get("match_id"));
  if (!matchId) return error(400, 'Missing "match_id"');
  const order = Number(searchParams.get("map")) || null;

  const header = await getMatchHeader(game, matchId);
  if (!header || header.a.entrantId == null || header.b.entrantId == null) return error(404, "Scoreboard not available for this match");

  const [maps, logos] = await Promise.all([
    getMatchMaps(game, matchId, header.a.entrantId, header.b.entrantId),
    getCurrentLogoUrlsThemed("tournament", [header.tournamentId], game),
  ]);
  const completed = maps.filter((m) => m.isCompleted);
  const map = order ? completed.find((m) => m.order === order) : completed.at(-1);

  const team = (side: MatchSide, own: number | null, against: number | null) => ({
    id: side.entrantId,
    name: side.displayName,
    short_name: side.shortName,
    logo_url: absoluteUrl(side.logoUrl),
    score: own,
    won: own != null && against != null && own > against,
  });
  const player = (p: MatchMapPlayerRow) => ({
    team_id: p.entrantId,
    name: p.handle,
    agent: p.agentName,
    kills: p.kills,
    deaths: p.deaths,
    acs: Math.round(Number(p.acs)),
    first_kills: p.firstKills,
  });

  return NextResponse.json(
    {
      match_id: matchId,
      tournament: { name: header.tournamentName, logo_url: absoluteUrl(logos.get(header.tournamentId)?.dark ?? null) },
      map: map ? { number: map.order, name: map.mapName, image_url: absoluteUrl(mapSplashHdUrl(map.mapName)) } : null,
      team_a: team(header.a, map?.teamAScore ?? null, map?.teamBScore ?? null),
      team_b: team(header.b, map?.teamBScore ?? null, map?.teamAScore ?? null),
      players: map ? [...map.playersA, ...map.playersB].map(player) : [],
    },
    { headers: HEADERS },
  );
}
