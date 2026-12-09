/**
 * GC-Stats - val-esports-accounts
 *
 * Reads and writes of the esports Riot accounts of Valorant people (`val_person_esports_accounts`).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, asc, eq, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { sharedPeople, valPersonEsportsAccounts as accounts } from "@gc-stats/db";
import type { PersonWriteClient } from "@/lib/person-service";

export async function listEsportsPuuids(personId: number, client: Pick<typeof db, "select"> = db): Promise<string[]> {
  const rows = await client
    .select({ puuid: accounts.puuid })
    .from(accounts)
    .where(eq(accounts.personId, personId))
    .orderBy(asc(accounts.createdAt), asc(accounts.puuid));
  return rows.map((row) => row.puuid);
}

export async function countEsportsAccounts(personId: number): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(accounts)
    .where(eq(accounts.personId, personId));
  return row?.count ?? 0;
}

/** The first of these accounts held by someone other than `personId`. */
export async function findEsportsAccountHeldByOther(
  puuids: string[],
  personId: number,
  client: Pick<typeof db, "select"> = db,
): Promise<{ puuid: string; handle: string } | null> {
  if (puuids.length === 0) return null;
  const [held] = await client
    .select({ puuid: accounts.puuid, handle: sharedPeople.handle })
    .from(accounts)
    .innerJoin(sharedPeople, eq(sharedPeople.id, accounts.personId))
    .where(and(inArray(accounts.puuid, puuids), ne(accounts.personId, personId)))
    .limit(1);
  return held ?? null;
}

/** Adds and removes accounts of a person. An account someone else holds is left to them. */
/** Returns the added PUUIDs that could not be stored because another person claimed them meanwhile. */
export async function changeEsportsAccounts(client: PersonWriteClient, personId: number, added: string[], removed: string[]): Promise<string[]> {
  if (removed.length) await client.delete(accounts).where(and(eq(accounts.personId, personId), inArray(accounts.puuid, removed)));
  if (added.length === 0) return [];
  const stored = await client
    .insert(accounts)
    .values(added.map((puuid) => ({ puuid, personId })))
    .onConflictDoNothing()
    .returning({ puuid: accounts.puuid });
  return added.filter((puuid) => !stored.some((row) => row.puuid === puuid));
}

/** Stores the name and date each account was last seen with, a game older than the stored one changes nothing. */
export async function recordSeenEsportsAccounts(players: { puuid: string; gameName: string }[], seenAt: Date): Promise<void> {
  for (const player of players) {
    await db
      .update(accounts)
      .set({ gameName: player.gameName, lastSeenAt: seenAt })
      .where(and(eq(accounts.puuid, player.puuid), or(isNull(accounts.lastSeenAt), lte(accounts.lastSeenAt, seenAt))));
  }
}
