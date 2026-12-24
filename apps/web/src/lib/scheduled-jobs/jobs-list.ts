/**
 * GC-Stats - jobs-list
 *
 * Registry of all scheduled jobs (cron expression + run function) and the
 * dispatcher that runs the jobs due for a given cron tick, called by the
 * /api/internal/cron route (Kubernetes CronJobs) and by registry.ts. Each
 * dispatch reports to a Sentry cron monitor, see cron-monitor.ts.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */
import { pruneApiKeyReveals } from "./jobs/prune-api-key-reveals";
import { pruneRateLimitCounters } from "./jobs/prune-rate-limit-counters";
import { resetDataExplorerUsage } from "./jobs/reset-data-explorer-usage";
import { pruneDataExplorerErrorLogs } from "./jobs/prune-data-explorer-error-logs";
import { pruneActivityLogIps } from "./jobs/prune-activity-log-ips";
import { pruneApiRequestLog } from "./jobs/prune-api-request-log";
import { activateLiveMatches } from "./jobs/activate-live-matches";
import { activateLiveTournaments } from "./jobs/activate-live-tournaments";
import { detectPlayerPovStreams } from "./jobs/detect-player-pov-streams";
import { pruneExpiredOAuthTokens } from "./jobs/prune-expired-oauth-tokens";
import { flushChangeRequestDiscordNotices } from "./jobs/flush-change-request-discord-notices";
import { deactivateInactiveEntities } from "./jobs/deactivate-inactive-entities";
import { pruneOpenDataLogs } from "./jobs/prune-opendata-logs";
import { dispatchWebhooks } from "./jobs/dispatch-webhooks";
import { pruneWebhookLogs } from "./jobs/prune-webhook-logs";
import { dispatchDiscordBot } from "./jobs/dispatch-discord-bot";
import { refreshEsportsAccounts } from "./jobs/refresh-esports-accounts";
import { autoFetchMaps } from "./jobs/auto-fetch-maps";
import { syncOpenCoverage } from "./jobs/sync-open-coverage";
import { rebuildExplorerFacts, refreshExplorerFacts } from "./jobs/refresh-explorer-facts";
import { isNoopSummary } from "./for-each-game";
import { sendVisitCounts } from "./jobs/send-visit-counts";
import { linkOrganizations, resyncOrganizations } from "./jobs/sync-organizations";
import { startCronCheckIn } from "./cron-monitor";
import * as Sentry from "@sentry/nextjs";
export type ScheduledJob = { name: string; cron: string; run: () => Promise<string> };
// No node-cron import here on purpose: registry.ts (local dev only) is the only file allowed to import it.
export const jobs: ScheduledJob[] = [
  { name: "prune-api-key-reveals", cron: "*/15 * * * *", run: pruneApiKeyReveals },
  { name: "prune-rate-limit-counters", cron: "*/15 * * * *", run: pruneRateLimitCounters },
  { name: "reset-data-explorer-usage", cron: "5 0 1 * *", run: resetDataExplorerUsage },
  { name: "prune-data-explorer-error-logs", cron: "0 0 * * *", run: pruneDataExplorerErrorLogs },
  { name: "prune-activity-log-ips", cron: "0 0 * * *", run: pruneActivityLogIps },
  { name: "prune-api-request-log", cron: "0 0 * * *", run: pruneApiRequestLog },
  { name: "activate-live-matches", cron: "* * * * *", run: activateLiveMatches },
  { name: "activate-live-tournaments", cron: "0 0 * * *", run: activateLiveTournaments },
  { name: "detect-player-pov-streams", cron: "* * * * *", run: detectPlayerPovStreams },
  { name: "prune-expired-oauth-tokens", cron: "*/15 * * * *", run: pruneExpiredOAuthTokens },
  { name: "flush-change-request-discord-notices", cron: "* * * * *", run: flushChangeRequestDiscordNotices },
  { name: "deactivate-inactive-entities", cron: "10 0 1 * *", run: deactivateInactiveEntities },
  { name: "prune-opendata-logs", cron: "0 0 * * *", run: pruneOpenDataLogs },
  { name: "send-visit-counts", cron: "0 0 * * *", run: () => sendVisitCounts() },
  { name: "dispatch-webhooks", cron: "* * * * *", run: dispatchWebhooks },
  { name: "prune-webhook-logs", cron: "0 0 * * *", run: pruneWebhookLogs },
  { name: "dispatch-discord-bot", cron: "* * * * *", run: dispatchDiscordBot },
  { name: "refresh-esports-accounts", cron: "0 0 * * *", run: refreshEsportsAccounts },
  { name: "auto-fetch-maps", cron: "* * * * *", run: autoFetchMaps },
  { name: "sync-open-coverage", cron: "* * * * *", run: syncOpenCoverage },
  { name: "refresh-explorer-facts", cron: "*/15 * * * *", run: refreshExplorerFacts },
  { name: "rebuild-explorer-facts", cron: "0 0 * * *", run: rebuildExplorerFacts },
  { name: "link-organizations", cron: "*/15 * * * *", run: linkOrganizations },
  { name: "resync-organizations", cron: "0 0 * * *", run: resyncOrganizations },
];
/** Runs every job matching this cron expression, sequentially, swallowing individual failures. Used by the /api/internal/cron route. */
export async function runJobsForCron(cronExpr: string): Promise<void> {
  const finishCheckIn = startCronCheckIn(cronExpr);
  let failed = false;
  for (const job of jobs.filter((j) => j.cron === cronExpr)) {
    try {
      const summary = await job.run();
      if (!isNoopSummary(summary)) console.log("[scheduled:%s] %s", job.name, summary);
    } catch (error) {
      console.error("[scheduled:%s] failed", job.name, error);
      Sentry.captureException(error, { tags: { cron_job: job.name } });
      failed = true;
    }
  }
  finishCheckIn(failed ? "error" : "ok");
}
