/**
 * GC-Stats - route
 *
 * Live data of a match, polled by the match page (components/match/match-live-panel.tsx).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { NextResponse } from "next/server";
import { viewableGameGate } from "@/lib/api/game-gate";
import { parseEntityId } from "@/lib/entity-id";
import { gameFromParams } from "@/lib/game";
import { getMatchLiveData } from "@/lib/grid/live-data";
import { orderLikeMatch } from "@/lib/grid/series-state";
import { getMatchHeader } from "@/lib/match-page-data";

const HEADERS = { "Cache-Control": "no-store" };

export async function GET(_request: Request, { params }: { params: Promise<{ game: string; matchId: string }> }) {
  const game = await gameFromParams(params);
  const hidden = await viewableGameGate(game);
  if (hidden) return hidden;
  const matchId = parseEntityId((await params).matchId);
  const match = matchId == null ? null : await getMatchHeader(game, matchId);
  if (!match) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (match.status !== "live") return NextResponse.json({ live: false }, { headers: HEADERS });

  const data = await getMatchLiveData(game, match.id);
  if (!data) return NextResponse.json({ live: false }, { headers: HEADERS });
  const series = data.series && orderLikeMatch(data.series, [match.a.displayName, match.a.shortName], [match.b.displayName, match.b.shortName]);
  return NextResponse.json({ live: true, series, ageMs: data.ageMs }, { headers: HEADERS });
}
