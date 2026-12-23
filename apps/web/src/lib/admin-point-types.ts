/**
 * GC-Stats - admin-point-types
 *
 * Admin query for /admin/point-types: every point type of a game (a short list).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { asc } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { gameTables } from "@gc-stats/db";
import type { GameSlug } from "@gc-stats/db/game";

export type AdminPointTypeRow = {
  id: number;
  name: string;
  startDate: string;
  endDate: string;
};

export async function listAdminPointTypes(game: GameSlug): Promise<AdminPointTypeRow[]> {
  const { pointTypes } = gameTables(game);
  return db.select().from(pointTypes).orderBy(asc(pointTypes.name), asc(pointTypes.id));
}
