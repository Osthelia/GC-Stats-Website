/**
 * GC-Stats - replica
 *
 * pg.Pool for read only queries on a read replica, with a mandatory fallback to
 * the primary. The replica only exists while the database runs two instances:
 * it is used only after a probe answered, and a query it fails to serve is run
 * again on the primary.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { Pool, type PoolConfig } from "pg";

export const REPLICA_PROBE_INTERVAL_MS = 10_000;
const PROBE_TIMEOUT_MS = 1_000;
const CONNECT_TIMEOUT_MS = 1_000;

// Connection lost (08), server shutting down or starting (57P0x), and a query cancelled because it conflicted with
// replication (40001). A statement timeout or an SQL error is not here: it would fail on the primary too.
const SQLSTATE = /^(08...|57P0[123]|40001)$/;
const NETWORK_CODES = new Set(["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "EHOSTUNREACH", "EPIPE"]);
const NETWORK_MESSAGES = /connection terminated|timeout exceeded when trying to connect|connection timeout|query read timeout/i;

export function isReplicaFailure(error: unknown): boolean {
  // Drizzle wraps the driver error in `cause`
  for (let current = error, depth = 0; current && depth < 5; current = (current as { cause?: unknown }).cause, depth++) {
    const { code, message } = current as { code?: unknown; message?: unknown };
    if (typeof code === "string" && (SQLSTATE.test(code) || NETWORK_CODES.has(code))) return true;
    if (typeof message === "string" && NETWORK_MESSAGES.test(message)) return true;
  }
  return false;
}

/** DATABASE_URL pointed at another host, or null when no replica is configured. */
export function replicaUrl(primaryUrl: string | undefined, host: string | undefined): string | null {
  if (!primaryUrl || !host) return null;
  const url = new URL(primaryUrl);
  url.hostname = host;
  return url.toString();
}

export interface ReplicaState {
  /** True when the last probe answered. Starts a new probe when that answer is old. */
  isUp(): boolean;
  markDown(error: unknown): void;
}

export function createReplicaState(probe: () => Promise<unknown>, now: () => number = Date.now): ReplicaState {
  let up = false;
  let checkedAt = -Infinity;
  let probing = false;
  return {
    isUp() {
      if (!probing && now() - checkedAt >= REPLICA_PROBE_INTERVAL_MS) {
        probing = true;
        void probe()
          .then(
            () => (up = true),
            () => (up = false),
          )
          .finally(() => {
            checkedAt = now();
            probing = false;
          });
      }
      return up;
    },
    markDown(error) {
      if (up) console.warn("[db] replica unavailable, reading from the primary:", (error as Error).message);
      up = false;
      checkedAt = now();
    },
  };
}

export function createReplicaPool(config: PoolConfig, onError: (pool: Pool) => Pool): { pool: Pool; state: ReplicaState } {
  const pool = onError(new Pool({ connectionTimeoutMillis: CONNECT_TIMEOUT_MS, ...config }));
  const state = createReplicaState(() => pool.query({ text: "select 1", query_timeout: PROBE_TIMEOUT_MS } as never));
  return { pool, state };
}

/**
 * Pool whose `query` goes to the replica when it is up, to the primary otherwise or when the replica fails.
 * Read only statements ONLY: a statement can run twice. No transaction: `connect` is the primary's.
 */
export function createFallbackPool(replica: { pool: Pool; state: ReplicaState }, primary: () => Pool): Pool {
  const query = async (...args: unknown[]) => {
    const onPrimary = () => (primary().query as (...a: unknown[]) => Promise<unknown>).apply(primary(), args);
    if (!replica.state.isUp()) return onPrimary();
    try {
      return await (replica.pool.query as (...a: unknown[]) => Promise<unknown>).apply(replica.pool, args);
    } catch (error) {
      if (!isReplicaFailure(error)) throw error;
      replica.state.markDown(error);
      return onPrimary();
    }
  };
  // A Pool for `instanceof`: drizzle then takes a dedicated connection for a transaction instead of sending BEGIN here
  return Object.assign(Object.create(Pool.prototype) as object, { query, connect: () => primary().connect() }) as unknown as Pool;
}
