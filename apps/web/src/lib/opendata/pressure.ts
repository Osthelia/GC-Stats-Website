/**
 * GC-Stats - opendata pressure
 *
 * Keeps the site first: watches this process' load (event loop lag, site
 * queries waiting for a database connection) and admits the low priority
 * queries (OpenData and Data Explorer) through a small gate. As load rises it
 * lets fewer through, delays them and asks them to be lighter. It never closes:
 * only a full queue turns a request away. A load only counts once it lasts.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { monitorEventLoopDelay, type ELDHistogram } from "node:perf_hooks";
import { getDbPoolStats } from "@gc-stats/db/client";

export type PressureLevel = "normal" | "elevated" | "critical";

export const PRESSURE_LEVELS: PressureLevel[] = ["normal", "elevated", "critical"];

export const PRESSURE_THRESHOLDS = {
  elevatedLagMs: 80,
  criticalLagMs: 250,
  elevatedPoolWaiting: 3,
  criticalPoolWaiting: 10,
} as const;

/** Low priority queries allowed at once in this process, per level. */
export const MAX_CONCURRENT: Record<PressureLevel, number> = { normal: 2, elevated: 1, critical: 1 };
/** Wait added before a query runs, while its slot is held, so that they also come further apart. */
export const SLOW_DOWN_MS: Record<PressureLevel, number> = { normal: 0, elevated: 500, critical: 2_000 };
const MAX_QUEUE = 50;
const QUEUE_TIMEOUT_MS = 30_000;
const TICK_MS = 1_000;
// Ticks in a row above a threshold before the level rises: a page running its queries at once is not a load.
const SUSTAINED_TICKS = 3;
// A level stays raised this long after its last trigger, so the gate does not flap.
const HOLD_MS = 10_000;

type Waiter = { enqueuedAt: number; slowDown: boolean; resolve: (slot: OpenDataSlot | null) => void; timer: NodeJS.Timeout };

/** `level` is the load at admission: the query should be lighter when it is not "normal". */
export type OpenDataSlot = { queueMs: number; level: PressureLevel; release: () => void };

type PressureState = {
  histogram: ELDHistogram;
  lagMs: number;
  elevatedTicks: number;
  criticalTicks: number;
  elevatedUntil: number;
  criticalUntil: number;
  inFlight: number;
  queue: Waiter[];
  /** A low priority query ran since the last tick. */
  ran: boolean;
  /** Since the last sample, read and reset by metrics.ts. */
  window: { maxLagMs: number; worstLevel: PressureLevel; ticks: number; raisedTicks: number; activeTicks: number };
};

const emptyWindow = (): PressureState["window"] => ({ maxLagMs: 0, worstLevel: "normal", ticks: 0, raisedTicks: 0, activeTicks: 0 });

declare global {
  var __gcsOpenDataPressure: PressureState | undefined;
}

function rank(level: PressureLevel): number {
  return PRESSURE_LEVELS.indexOf(level);
}

export function worstLevel(a: PressureLevel, b: PressureLevel): PressureLevel {
  return rank(a) >= rank(b) ? a : b;
}

function state(): PressureState {
  if (globalThis.__gcsOpenDataPressure) return globalThis.__gcsOpenDataPressure;

  const histogram = monitorEventLoopDelay({ resolution: 20 });
  histogram.enable();
  const created: PressureState = {
    histogram,
    lagMs: 0,
    elevatedTicks: 0,
    criticalTicks: 0,
    elevatedUntil: 0,
    criticalUntil: 0,
    inFlight: 0,
    queue: [],
    ran: false,
    window: emptyWindow(),
  };
  globalThis.__gcsOpenDataPressure = created;

  setInterval(tick, TICK_MS).unref();

  return created;
}

function tick(): void {
  const s = state();
  const now = Date.now();
  // Histogram values are in nanoseconds. The 90th percentile ignores a single long pause.
  s.lagMs = Math.round(s.histogram.percentile(90) / 1e6);
  s.histogram.reset();
  const { waiting } = getDbPoolStats();

  const critical = s.lagMs >= PRESSURE_THRESHOLDS.criticalLagMs || waiting >= PRESSURE_THRESHOLDS.criticalPoolWaiting;
  const elevated = critical || s.lagMs >= PRESSURE_THRESHOLDS.elevatedLagMs || waiting >= PRESSURE_THRESHOLDS.elevatedPoolWaiting;
  s.criticalTicks = critical ? s.criticalTicks + 1 : 0;
  s.elevatedTicks = elevated ? s.elevatedTicks + 1 : 0;
  if (s.criticalTicks >= SUSTAINED_TICKS) s.criticalUntil = now + HOLD_MS;
  if (s.elevatedTicks >= SUSTAINED_TICKS) s.elevatedUntil = now + HOLD_MS;

  const level = currentPressure();
  const w = s.window;
  w.ticks += 1;
  w.maxLagMs = Math.max(w.maxLagMs, s.lagMs);
  w.worstLevel = worstLevel(w.worstLevel, level);
  if (level !== "normal") {
    w.raisedTicks += 1;
    if (s.ran || s.inFlight > 0) w.activeTicks += 1;
  }
  s.ran = false;
}

export function currentPressure(): PressureLevel {
  const s = state();
  const now = Date.now();
  return s.criticalUntil > now ? "critical" : s.elevatedUntil > now ? "elevated" : "normal";
}

function pump(): void {
  const s = state();
  while (s.queue.length > 0 && s.inFlight < MAX_CONCURRENT[currentPressure()]) {
    const waiter = s.queue.shift()!;
    clearTimeout(waiter.timer);
    void grant(waiter.enqueuedAt, waiter.slowDown).then(waiter.resolve);
  }
}

/** Takes the slot at once, hands it over after the slow down of the current level. */
async function grant(enqueuedAt: number, slowDown: boolean): Promise<OpenDataSlot> {
  const s = state();
  s.inFlight += 1;
  const level = currentPressure();
  if (slowDown && SLOW_DOWN_MS[level] > 0) await new Promise((resolve) => setTimeout(resolve, SLOW_DOWN_MS[level]));
  s.ran = true;
  let released = false;
  return {
    queueMs: Date.now() - enqueuedAt,
    level,
    release: () => {
      if (released) return;
      released = true;
      s.inFlight -= 1;
      pump();
    },
  };
}

/** Whether a query asking for a slot now would be let in or queued. */
export function hasQueueRoom(): boolean {
  const s = state();
  return s.queue.length < MAX_QUEUE;
}

/**
 * Waits for a query slot. `null` means the queue is full or did not move in time. `slowDown` is false for the
 * following parts of a query that already paces itself.
 */
export function acquireSlot(slowDown = true): Promise<OpenDataSlot | null> {
  const s = state();
  if (s.inFlight < MAX_CONCURRENT[currentPressure()] && s.queue.length === 0) return grant(Date.now(), slowDown);
  if (s.queue.length >= MAX_QUEUE) return Promise.resolve(null);

  return new Promise((resolve) => {
    const waiter: Waiter = {
      enqueuedAt: Date.now(),
      slowDown,
      resolve,
      timer: setTimeout(() => {
        s.queue = s.queue.filter((w) => w !== waiter);
        resolve(null);
      }, QUEUE_TIMEOUT_MS),
    };
    s.queue.push(waiter);
  });
}

export type PressureSnapshot = {
  level: PressureLevel;
  lagMs: number;
  inFlight: number;
  queued: number;
  dbPool: ReturnType<typeof getDbPoolStats>;
};

export function pressureSnapshot(): PressureSnapshot {
  const s = state();
  return { level: currentPressure(), lagMs: s.lagMs, inFlight: s.inFlight, queued: s.queue.length, dbPool: getDbPoolStats() };
}

/**
 * Since the previous call: worst lag and level, share of the time under load, and share of the time under load while
 * low priority queries were running. Then starts a new window.
 */
export function takePressureWindow(): { maxLagMs: number; worstLevel: PressureLevel; raisedShare: number; activeShare: number } {
  const s = state();
  const { maxLagMs, worstLevel: worst, ticks, raisedTicks, activeTicks } = s.window;
  s.window = emptyWindow();
  const share = (n: number) => (ticks > 0 ? n / ticks : 0);
  return { maxLagMs, worstLevel: worst, raisedShare: share(raisedTicks), activeShare: share(activeTicks) };
}
