/**
 * GC-Stats - db-replica.test
 *
 * Fallback of the read replica pool to the primary.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { REPLICA_PROBE_INTERVAL_MS, createFallbackPool, createReplicaState, isReplicaFailure, replicaUrl } from "../../../../packages/db/src/replica";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const pool = (query: () => Promise<unknown>) => ({ query: vi.fn(query), connect: vi.fn() }) as unknown as Pool;
const failure = (code: string) => Object.assign(new Error("failed"), { code });

describe("replicaUrl", () => {
  it("changes the host only", () => {
    expect(replicaUrl("postgres://u:p%40ss@pg-pooler-rw.data.svc:5432/gcs", "pg-pooler-ro.data.svc")).toBe(
      "postgres://u:p%40ss@pg-pooler-ro.data.svc:5432/gcs",
    );
  });
  it("is null without a replica", () => {
    expect(replicaUrl("postgres://u@host/gcs", undefined)).toBeNull();
    expect(replicaUrl(undefined, "ro")).toBeNull();
  });
});

describe("isReplicaFailure", () => {
  it("accepts connection and replication errors, wrapped or not", () => {
    expect(isReplicaFailure(failure("ECONNREFUSED"))).toBe(true);
    expect(isReplicaFailure(failure("08P01"))).toBe(true);
    expect(isReplicaFailure(new Error("query", { cause: failure("40001") }))).toBe(true);
    expect(isReplicaFailure(new Error("Connection terminated unexpectedly"))).toBe(true);
  });
  it("refuses statement timeouts and SQL errors", () => {
    expect(isReplicaFailure(failure("57014"))).toBe(false);
    expect(isReplicaFailure(failure("42P01"))).toBe(false);
  });
});

describe("createFallbackPool", () => {
  const setup = async (probe: () => Promise<unknown>, onReplica: () => Promise<unknown>) => {
    let time = 0;
    const state = createReplicaState(probe, () => time);
    const replica = pool(onReplica);
    const primary = pool(async () => "primary");
    const reads = createFallbackPool({ pool: replica, state }, () => primary);
    state.isUp();
    await settle();
    return { reads, replica, primary, state, later: () => (time += REPLICA_PROBE_INTERVAL_MS) };
  };

  it("reads the replica once it answered the probe", async () => {
    const { reads, primary } = await setup(
      async () => 1,
      async () => "replica",
    );
    await expect(reads.query("select 1")).resolves.toBe("replica");
    expect(primary.query).not.toHaveBeenCalled();
  });

  it("stays on the primary while the probe fails", async () => {
    const { reads, replica } = await setup(
      async () => Promise.reject(failure("ECONNREFUSED")),
      async () => "replica",
    );
    await expect(reads.query("select 1")).resolves.toBe("primary");
    expect(replica.query).not.toHaveBeenCalled();
  });

  it("runs a failed read on the primary, then leaves the replica until the next probe", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { reads, replica, later, state } = await setup(
      async () => 1,
      async () => Promise.reject(failure("08P01")),
    );
    await expect(reads.query("select 1")).resolves.toBe("primary");
    await expect(reads.query("select 1")).resolves.toBe("primary");
    expect(replica.query).toHaveBeenCalledTimes(1);
    later();
    state.isUp();
    await settle();
    expect(state.isUp()).toBe(true);
  });

  it("does not hide an SQL error", async () => {
    const { reads, primary } = await setup(
      async () => 1,
      async () => Promise.reject(failure("42P01")),
    );
    await expect(reads.query("select 1")).rejects.toMatchObject({ code: "42P01" });
    expect(primary.query).not.toHaveBeenCalled();
  });
});
