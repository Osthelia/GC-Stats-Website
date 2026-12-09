/**
 * GC-Stats - set-riot-client
 *
 * The Riot client a set remembers for its games: the closest set above a container holds it.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, isNull } from "drizzle-orm";
// adminDb: these reads must see writes made moments earlier.
import { adminDb as db } from "@gc-stats/db/client";
import { gameTables } from "@gc-stats/db";
import type { GameSlug } from "@gc-stats/db/game";

export type SetRiotClient = "esports" | "region";

export async function findSetOfContainer(game: GameSlug, containerId: number): Promise<{ id: number; riotClient: SetRiotClient | null } | null> {
  const { stageContainers } = gameTables(game);
  const seen = new Set<number>();
  let id: number | null = containerId;
  while (id !== null && !seen.has(id)) {
    seen.add(id);
    const [row]: { id: number; parentId: number | null; containerType: string; riotClient: SetRiotClient | null }[] = await db
      .select({
        id: stageContainers.id,
        parentId: stageContainers.parentId,
        containerType: stageContainers.containerType,
        riotClient: stageContainers.riotClient,
      })
      .from(stageContainers)
      .where(eq(stageContainers.id, id));
    if (!row) return null;
    if (row.containerType === "set") return { id: row.id, riotClient: row.riotClient };
    id = row.parentId;
  }
  return null;
}

/** Fills the client of a set that has none, a chosen one is never replaced. */
export async function rememberSetRiotClient(game: GameSlug, setId: number, riotClient: SetRiotClient): Promise<void> {
  const { stageContainers } = gameTables(game);
  await db
    .update(stageContainers)
    .set({ riotClient })
    .where(and(eq(stageContainers.id, setId), isNull(stageContainers.riotClient)));
}
