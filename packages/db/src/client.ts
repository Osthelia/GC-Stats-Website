/**
 * GC-Stats — client module
 *
 * Provides the drizzle `db` client used across the app: one pg.Pool per Node
 * process (size from DATABASE_POOL_SIZE), pointed at PgBouncer in the cluster,
 * plus a separate small pool for the OpenData portal (OPENDATA_DATABASE_POOL_SIZE).
 * With DATABASE_REPLICA_HOST set, `readDb` and `readWithFallback` use the read
 * replica and fall back to the primary (see replica.ts).
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { Pool } from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema";
import { retryDnsFailures } from "./dns-retry";
import { createFallbackPool, createReplicaPool, isReplicaFailure, replicaUrl, type ReplicaState } from "./replica";

type Db = NodePgDatabase<typeof schema>;

// One process, one pool, reused across Next.js dev hot-reloads via `globalThis`
// — without this, every module reload would open a fresh pg.Pool and
// eventually exhaust Postgres' connection limit.
declare global {
  var __gcStatsDbPool: Pool | undefined;

  var __gcStatsOpenDataDbPool: Pool | undefined;

  var __gcsReplica: { pool: Pool; state: ReplicaState } | undefined;
}

// An `error` event nobody listens to (connection dropped by Postgres/PgBouncer)
// is thrown as an uncaught exception and kills the process. The pool listens to
// idle clients only and removes that listener on checkout, so every client also
// gets its own: during a transaction the pending query rejects anyway.
function attachPoolErrorHandler(pool: Pool): Pool {
  pool.on("error", (err) => console.warn("[db] idle client error:", err.message));
  pool.on("connect", (client) => {
    client.on("error", (err) => console.warn("[db] client connection error:", err.message));
  });
  return pool;
}

function poolSize(sizeEnv: string | undefined, fallbackMax?: number): { max?: number } {
  const parsed = Number.parseInt(sizeEnv ?? "", 10);
  const max = parsed > 0 ? parsed : fallbackMax;
  return max ? { max } : {};
}

function createPool(sizeEnv: string | undefined, fallbackMax?: number): Pool {
  // Not for the replica: a query it cannot serve goes to the primary at once.
  return retryDnsFailures(attachPoolErrorHandler(new Pool({ connectionString: process.env.DATABASE_URL, ...poolSize(sizeEnv, fallbackMax) })));
}

// null when DATABASE_REPLICA_HOST is empty: every read then goes to the primary.
let replica: { pool: Pool; state: ReplicaState } | null | undefined;
function getReplica() {
  if (replica === undefined) {
    const url = replicaUrl(process.env.DATABASE_URL, process.env.DATABASE_REPLICA_HOST);
    replica = url
      ? (globalThis.__gcsReplica ??
        createReplicaPool({ connectionString: url, ...poolSize(process.env.DATABASE_REPLICA_POOL_SIZE, 5) }, attachPoolErrorHandler))
      : null;
    if (replica && process.env.NODE_ENV !== "production") globalThis.__gcsReplica = replica;
  }
  return replica;
}

let mainPool: Pool | undefined;
function getMainPool(): Pool {
  if (!mainPool) {
    mainPool = globalThis.__gcStatsDbPool ?? createPool(process.env.DATABASE_POOL_SIZE);
    if (process.env.NODE_ENV !== "production") {
      globalThis.__gcStatsDbPool = mainPool;
    }
  }
  return mainPool;
}

let instance: Db | undefined;
function getDb(): Db {
  if (!instance) {
    instance = drizzle(getMainPool(), { schema });
  }
  return instance;
}

// OpenData gets its own small pool: a burst of exports can only wait on these
// few connections, never take one the site needs.
let openDataInstance: Db | undefined;
function getOpenDataDb(): Db {
  if (!openDataInstance) {
    const pool = globalThis.__gcStatsOpenDataDbPool ?? createPool(process.env.OPENDATA_DATABASE_POOL_SIZE, 2);
    if (process.env.NODE_ENV !== "production") {
      globalThis.__gcStatsOpenDataDbPool = pool;
    }
    openDataInstance = drizzle(pool, { schema });
  }
  return openDataInstance;
}

let readInstance: Db | undefined;
function getReadDb(): Db {
  if (!readInstance) {
    const target = getReplica();
    readInstance = target ? drizzle(createFallbackPool(target, getMainPool), { schema }) : getDb();
  }
  return readInstance;
}

let replicaInstance: Db | undefined;
/**
 * Runs a read only callback (a transaction for instance) on the replica when it is up, and on `primary` otherwise
 * or when the replica fails. The callback can run twice: it must not write.
 */
export async function readWithFallback<T>(read: (client: Db) => Promise<T>, primary: Db): Promise<T> {
  const target = getReplica();
  if (!target?.state.isUp()) return read(primary);
  replicaInstance ??= drizzle(target.pool, { schema });
  try {
    return await read(replicaInstance);
  } catch (error) {
    if (!isReplicaFailure(error)) throw error;
    target.state.markDown(error);
    return read(primary);
  }
}

export type DbPoolStats = { total: number; idle: number; waiting: number; max: number };

/** Main pool usage of this process. `waiting` above 0 means site queries are queuing for a connection. */
export function getDbPoolStats(): DbPoolStats {
  const pool = getMainPool();
  return { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount, max: pool.options.max ?? 10 };
}

// Proxy so the pool is only created on first use (not while `next build`
// collects page data) and every call site keeps a single static
// `import { db }`. Forwards every trap, not just `get` — libraries like
// @auth/drizzle-adapter identify the dialect via `Object.getPrototypeOf(db)`
// (drizzle-orm's `is()` helper), which bypasses a `get`-only proxy and would
// resolve against the empty `{}` target instead.
function makeDbProxy(resolve: () => Db): Db {
  return new Proxy({} as Db, {
    get(_target, prop) {
      const real = resolve();
      const value = Reflect.get(real, prop, real);
      return typeof value === "function" ? value.bind(real) : value;
    },
    has(_target, prop) {
      return Reflect.has(resolve(), prop);
    },
    ownKeys() {
      return Reflect.ownKeys(resolve());
    },
    getOwnPropertyDescriptor(_target, prop) {
      return Reflect.getOwnPropertyDescriptor(resolve(), prop);
    },
    getPrototypeOf() {
      return Reflect.getPrototypeOf(resolve());
    },
    set(_target, prop, value) {
      return Reflect.set(resolve(), prop, value);
    },
  }) as Db;
}

export const db: Db = makeDbProxy(getDb);

/**
 * Public read only queries which tolerate replication lag: replica when it is up, primary otherwise. Never for a write,
 * a transaction, a read which follows a write, or a result cached until an invalidation.
 */
export const readDb: Db = makeDbProxy(getReadDb);

/** Client of the OpenData portal (it also writes its logs and rate limits), see getOpenDataDb. */
export const openDataDb: Db = makeDbProxy(getOpenDataDb);

// Historical name: a second client used to bypass a query cache in front of the
// database (Hyperdrive). There is none anymore, so it is the same client; the
// alias stays so call sites that need read-your-writes keep saying so.
export const adminDb: Db = db;
