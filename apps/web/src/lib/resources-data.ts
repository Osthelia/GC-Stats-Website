/**
 * GC-Stats - resources-data
 *
 * A game's resource categories with their links, in display order (public page and admin).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { asc } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { gameTables } from "@gc-stats/db";
import type { GameSlug } from "@gc-stats/db/game";
import type { ResourceCategoryRow } from "@/lib/resources";

export async function listResourceCategories(game: GameSlug): Promise<ResourceCategoryRow[]> {
  const { resourceCategories, resourceLinks } = gameTables(game);
  const [categories, links] = await Promise.all([
    db.select().from(resourceCategories).orderBy(asc(resourceCategories.order), asc(resourceCategories.id)),
    db.select().from(resourceLinks).orderBy(asc(resourceLinks.order), asc(resourceLinks.id)),
  ]);
  return categories.map((category) => ({ ...category, links: links.filter((link) => link.categoryId === category.id) }));
}
