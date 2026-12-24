/**
 * GC-Stats - opendata pressure test
 *
 * A load must last to count, and it slows the low priority queries down without
 * ever closing the gate.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pool = vi.hoisted(() => ({ total: 10, idle: 0, waiting: 0, max: 10 }));
vi.mock("@gc-stats/db/client", () => ({ getDbPoolStats: () => pool }));

import { acquireSlot, currentPressure, takePressureWindow } from "./pressure";

beforeEach(() => {
  vi.useFakeTimers();
  globalThis.__gcsOpenDataPressure = undefined;
  pool.waiting = 0;
  currentPressure();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("pressure", () => {
  it("ignores a short burst of waiting queries", () => {
    pool.waiting = 20;
    vi.advanceTimersByTime(2_000);
    expect(currentPressure()).toBe("normal");
    pool.waiting = 0;
    vi.advanceTimersByTime(2_000);
    expect(takePressureWindow().raisedShare).toBe(0);
  });

  it("delays queries under a lasting load instead of refusing them", async () => {
    pool.waiting = 20;
    vi.advanceTimersByTime(3_000);
    expect(currentPressure()).toBe("critical");

    const pending = acquireSlot();
    await vi.advanceTimersByTimeAsync(2_000);
    const slot = await pending;
    expect(slot).toMatchObject({ level: "critical", queueMs: 2_000 });
    slot!.release();
  });

  it("only counts the time under load as ours when our queries ran", async () => {
    pool.waiting = 4;
    vi.advanceTimersByTime(4_000);
    expect(takePressureWindow()).toMatchObject({ worstLevel: "elevated", activeShare: 0 });
  });
});
