/**
 * GC-Stats - hub store
 *
 * Database side of the roster watch endpoints called by Osthelia Hub.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, sql } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { xMonitoredAccounts, xRosterSignals, valorantTables } from "@gc-stats/db";
import { signalColumns, type AccountStatusPayload, type SignalPayload } from "./payloads";

const { teams } = valorantTables;

/** Accounts the Hub has to watch. */
export async function listFollowedAccounts(): Promise<{ handle: string; name: string }[]> {
  return db
    .select({ handle: xMonitoredAccounts.xHandle, name: teams.name })
    .from(xMonitoredAccounts)
    .innerJoin(teams, eq(teams.id, xMonitoredAccounts.teamId))
    .where(eq(xMonitoredAccounts.enabled, true));
}

export async function saveAccountStatuses({ accounts }: AccountStatusPayload): Promise<void> {
  const lastPolledAt = new Date();
  for (const account of accounts) {
    await db
      .update(xMonitoredAccounts)
      .set({
        lastPolledAt,
        lastError: account.fault ? `${account.fault.origin}: ${account.fault.code}` : null,
        ...(account.user_id ? { xUserId: account.user_id } : {}),
      })
      .where(sql`lower(${xMonitoredAccounts.xHandle}) = ${account.handle.toLowerCase()}`);
  }
}

/**
 * Upsert by tweet id. A stored tweet only changes when a failed classification succeeds later, and never
 * once reviewed. False when no account has this handle.
 */
export async function saveSignal(payload: SignalPayload): Promise<boolean> {
  const [account] = await db
    .select({ id: xMonitoredAccounts.id, teamId: xMonitoredAccounts.teamId })
    .from(xMonitoredAccounts)
    .where(sql`lower(${xMonitoredAccounts.xHandle}) = ${payload.tweet.handle.toLowerCase()}`)
    .limit(1);
  if (!account) return false;

  const columns = signalColumns(payload);
  const insert = db.insert(xRosterSignals).values({ ...columns, accountId: account.id, teamId: account.teamId });
  if (columns.stage === "error") {
    await insert.onConflictDoNothing({ target: xRosterSignals.tweetId });
  } else {
    await insert.onConflictDoUpdate({
      target: xRosterSignals.tweetId,
      set: { ...columns, updatedAt: new Date() },
      setWhere: and(eq(xRosterSignals.stage, "error"), eq(xRosterSignals.status, "pending")),
    });
  }
  return true;
}
