/**
 * GC-Stats - route
 *
 * OpenData API of one game.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { handleOpenDataBrowse } from "@/lib/opendata/handler";
import { gameFromParams } from "@/lib/game";
import { publicGameGate } from "@/lib/api/game-gate";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ game: string; dataset: string }> }) {
  const game = await gameFromParams(params);
  const hidden = publicGameGate(game);
  if (hidden) return hidden;
  return handleOpenDataBrowse(request, game, (await params).dataset);
}
