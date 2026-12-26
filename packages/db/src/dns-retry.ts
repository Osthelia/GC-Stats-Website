/**
 * GC-Stats - dns-retry
 *
 * A connection whose host name did not resolve never reached Postgres: trying again cannot run a statement twice,
 * writes included. Covers the short DNS failures of the cluster, not an outage.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Pool, PoolClient } from "pg";

const DNS_CODES = new Set(["EAI_AGAIN", "ENOTFOUND"]);
export const DNS_RETRY_DELAYS_MS = [100, 400, 1_000];

export function isDnsFailure(error: unknown): boolean {
  const { code, syscall } = (error ?? {}) as { code?: unknown; syscall?: unknown };
  return syscall === "getaddrinfo" && typeof code === "string" && DNS_CODES.has(code);
}

type Callback = (error: unknown, client: PoolClient | undefined, release: (error?: Error | boolean) => void) => void;

/** Retries `pool.connect` on a DNS failure. `pool.query` goes through it too. */
export function retryDnsFailures(pool: Pool, delays: number[] = DNS_RETRY_DELAYS_MS): Pool {
  const connect = pool.connect.bind(pool) as () => Promise<PoolClient>;
  const attempt = async (tries: number): Promise<PoolClient> => {
    try {
      return await connect();
    } catch (error) {
      if (!isDnsFailure(error) || tries >= delays.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, delays[tries]));
      return attempt(tries + 1);
    }
  };
  pool.connect = ((callback?: Callback) => {
    const client = attempt(0);
    if (!callback) return client;
    void client.then(
      (connected) => callback(undefined, connected, connected.release),
      (error) => callback(error, undefined, () => {}),
    );
  }) as Pool["connect"];
  return pool;
}
