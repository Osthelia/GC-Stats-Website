/**
 * GC-Stats - refresh-esports-accounts
 *
 * Scheduled job: the PUUID of an esports account can change, so a player unseen for a month is looked up again
 * by the last game name they played under, and a new PUUID is added to their accounts.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { eq, isNotNull, sql } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { valPersonEsportsAccounts as accounts } from "@gc-stats/db";
import { getAccountByRiotId } from "@/lib/riot-relay-client";

const ESPORTS_TAG_LINE = "EPVAL";
const STALE_DAYS = 30;
const BATCH_SIZE = 100;

export async function refreshEsportsAccounts(): Promise<string> {
  const cutoff = new Date(Date.now() - STALE_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const players = await db
    .select({ personId: accounts.personId, gameName: sql<string>`(array_agg(${accounts.gameName} ORDER BY ${accounts.lastSeenAt} DESC NULLS LAST))[1]` })
    .from(accounts)
    .where(isNotNull(accounts.gameName))
    .groupBy(accounts.personId)
    .having(
      sql`max(${accounts.lastSeenAt}) < ${cutoff}::timestamptz AND (max(${accounts.checkedAt}) IS NULL OR max(${accounts.checkedAt}) < ${cutoff}::timestamptz)`,
    )
    .orderBy(sql`max(${accounts.checkedAt}) ASC NULLS FIRST`)
    .limit(BATCH_SIZE);

  let checked = 0;
  let added = 0;
  for (const player of players) {
    const result = await getAccountByRiotId("esports", player.gameName, ESPORTS_TAG_LINE);
    // A name Riot no longer knows is settled too, any other failure stops the run until the next one.
    if (!result.ok && result.error.kind !== "notFound" && result.error.kind !== "invalidRequest") {
      return `checked ${checked}/${players.length} player(s), added ${added} account(s), stopped on ${result.error.kind}`;
    }

    const checkedAt = new Date();
    if (result.ok) {
      const inserted = await db
        .insert(accounts)
        .values({ puuid: result.data.puuid, personId: player.personId, gameName: result.data.gameName, checkedAt })
        .onConflictDoNothing()
        .returning({ puuid: accounts.puuid });
      added += inserted.length;
    }
    await db.update(accounts).set({ checkedAt }).where(eq(accounts.personId, player.personId));
    checked++;
  }

  return `checked ${checked}/${players.length} player(s), added ${added} account(s)`;
}
