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
import { xMonitoredAccounts, xPlayerSignals, xRosterSignals, valorantTables } from "@gc-stats/db";
import { playerSignalColumns, signalColumns, type AccountStatusPayload, type PlayerSignalPayload, type SignalPayload } from "./payloads";
import { PLAYER_HANDLE_PATTERN, RESERVED_X_ROUTES } from "@/lib/roster-watch/review";

const { teams } = valorantTables;

/** Days without a match after which an active player is no longer followed. */
export const PLAYER_ACTIVITY_DAYS = 90;

/** The X handle of the profile link of a person, lower case, `null` when there is none (see {@link extractProfileHandle}). */
const PLAYER_HANDLE_RAW = sql`substring(lower(btrim(p.socials->>'twitter')) from ${PLAYER_HANDLE_PATTERN})`;
const PLAYER_HANDLE = sql`case when ${PLAYER_HANDLE_RAW} in (${sql.join(
  [...RESERVED_X_ROUTES].map((route) => sql`${route}`),
  sql`, `,
)}) then null else ${PLAYER_HANDLE_RAW} end`;

/**
 * Players the Hub has to watch: active in the game, with an X link on their profile, and a match played
 * (as a player or a stand in) in the last {@link PLAYER_ACTIVITY_DAYS} days. Forfeits and matches not
 * played to the end do not count. One row per handle.
 */
export async function listFollowedPlayers(): Promise<{ handle: string; name: string }[]> {
  const result = await db.execute<{ handle: string; name: string }>(sql`
    select distinct on (${PLAYER_HANDLE}) ${PLAYER_HANDLE} as handle, p.handle as name
    from people p
    join val_person_profiles vp on vp.person_id = p.id
    where vp.is_active and not vp.is_ghost
      and ${PLAYER_HANDLE} is not null
      and exists (
        select 1
        from val_entrant_members em
        join val_matches m on em.entrant_id in (m.entrant_a_id, m.entrant_b_id)
        where em.person_id = p.id
          and em.role in ('player', 'stand_in')
          and m.status = 'completed' and not m.is_forfeit
          and m.scheduled_at >= now() - make_interval(days => ${PLAYER_ACTIVITY_DAYS}::int)
      )
    order by ${PLAYER_HANDLE}, p.id`);
  return result.rows;
}

/** Accounts the Hub has to watch: the followed teams, then the players. */
export async function listFollowedAccounts(): Promise<{ handle: string; name: string; kind: "team" | "player" }[]> {
  const [followedTeams, followedPlayers] = await Promise.all([
    db
      .select({ handle: xMonitoredAccounts.xHandle, name: teams.name })
      .from(xMonitoredAccounts)
      .innerJoin(teams, eq(teams.id, xMonitoredAccounts.teamId))
      .where(eq(xMonitoredAccounts.enabled, true)),
    listFollowedPlayers(),
  ]);
  return [...followedTeams.map((team) => ({ ...team, kind: "team" as const })), ...followedPlayers.map((player) => ({ ...player, kind: "player" as const }))];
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

/**
 * Upsert by tweet id, same rule as the signals of the teams. False when no player has this handle any
 * more (their link changed since the Hub read the list): nothing to retry.
 */
export async function savePlayerSignal(payload: PlayerSignalPayload): Promise<boolean> {
  const result = await db.execute<{ id: number }>(sql`
    select p.id from people p join val_person_profiles vp on vp.person_id = p.id
    where ${PLAYER_HANDLE} = ${payload.tweet.handle.toLowerCase()}
    order by vp.is_active desc, p.id limit 1`);
  const person = result.rows[0];
  if (!person) return false;

  const columns = playerSignalColumns(payload);
  const insert = db.insert(xPlayerSignals).values({ ...columns, personId: Number(person.id) });
  if (columns.stage === "error") {
    await insert.onConflictDoNothing({ target: xPlayerSignals.tweetId });
  } else {
    await insert.onConflictDoUpdate({
      target: xPlayerSignals.tweetId,
      set: { ...columns, updatedAt: new Date() },
      setWhere: and(eq(xPlayerSignals.stage, "error"), eq(xPlayerSignals.status, "pending")),
    });
  }
  return true;
}
