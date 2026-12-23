/**
 * GC-Stats - open-coverage mappings
 *
 * Ids of a site matched to GC Stats rows. A mapping whose row was deleted
 * since is ignored.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { eq, inArray, sql } from "drizzle-orm";
// adminDb: these reads must see writes made moments earlier.
import { adminDb as db } from "@gc-stats/db/client";
import { openCoverageMappings as mappings, valorantTables } from "@gc-stats/db";
import type { Tx } from "@/lib/bracket/repository";

export type MappingKind = (typeof mappings.$inferSelect)["kind"];
export type Mappings = Record<MappingKind, Map<string, number>>;

export async function loadMappings(siteId: number, client: Tx | typeof db = db): Promise<Mappings> {
  const result: Mappings = { team: new Map(), player: new Map(), entrant: new Map(), stage: new Map(), group: new Map(), match: new Map() };
  for (const row of await client.select().from(mappings).where(eq(mappings.siteId, siteId))) result[row.kind].set(row.externalId, row.localId);

  const { teams, people } = valorantTables;
  for (const [kind, table] of [
    ["team", teams],
    ["player", people],
  ] as const) {
    const ids = [...new Set(result[kind].values())];
    if (ids.length === 0) continue;
    const found = new Set((await client.select({ id: table.id }).from(table).where(inArray(table.id, ids))).map((r) => r.id));
    for (const [externalId, localId] of result[kind]) if (!found.has(localId)) result[kind].delete(externalId);
  }
  return result;
}

export async function saveMapping(tx: Tx, siteId: number, kind: MappingKind, externalId: string, localId: number): Promise<void> {
  await tx
    .insert(mappings)
    .values({ siteId, kind, externalId, localId })
    .onConflictDoUpdate({ target: [mappings.siteId, mappings.kind, mappings.externalId], set: { localId: sql`excluded.local_id` } });
}
