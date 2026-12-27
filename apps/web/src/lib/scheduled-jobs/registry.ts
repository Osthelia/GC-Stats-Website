/**
 * GC-Stats - registry
 *
 * Starts the in-process node-cron scheduler, opt-in through
 * ENABLE_IN_PROCESS_SCHEDULER=true (see instrumentation.ts). In the cluster the
 * same jobs are dispatched by Kubernetes CronJobs (see jobs-list.ts).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import cron from "node-cron";
import { jobs } from "./jobs-list";
import { isNoopSummary } from "./for-each-game";
import { logError } from "@/lib/monitoring/log-error";

let started = false;

/** Starts the in-process scheduler once per server (single Node process, local dev — see instrumentation.ts). */
export function startScheduledJobs(): void {
  if (started) return;
  started = true;

  for (const job of jobs) {
    let isRunning = false;

    cron.schedule(job.cron, async () => {
      if (isRunning) {
        console.warn("[scheduled:%s] previous run still in progress, skipping tick", job.name);
        return;
      }

      isRunning = true;
      try {
        const summary = await job.run();
        if (!isNoopSummary(summary)) console.log("[scheduled:%s] %s", job.name, summary);
      } catch (error) {
        logError("[scheduled:%s] failed", job.name, error);
      } finally {
        isRunning = false;
      }
    });

    console.log("[scheduled:%s] registered (%s)", job.name, job.cron);
  }
}
