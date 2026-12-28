/**
 * GC-Stats - data-explorer monitoring
 *
 * Read side of the monitoring tab of /admin/data-explorer: what the queries
 * cost the database, who runs them and how the site was doing meanwhile.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { sql } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { getPressureTimeline, monitoringWindow, type MonitoringRange, type RequestBucket } from "@/lib/opendata/monitoring";
import { PRESSURE_THRESHOLDS } from "@/lib/opendata/pressure";
import type { ExplorerTier } from "./config-shared";

const num = (value: unknown) => Number(value ?? 0);

export async function getExplorerMonitoring(range: MonitoringRange) {
  const { since, starts, bucket } = monitoringWindow(range);
  const [summaryRes, timelineRes, consumersRes, pressureTimeline] = await Promise.all([
    db.execute(sql`
      select count(*)::int as requests,
        count(distinct coalesce(user_id, client_hash))::int as clients,
        coalesce(sum(query_ms), 0)::bigint as query_ms,
        coalesce(percentile_cont(0.95) within group (order by query_ms) filter (where outcome = 'ok'), 0)::float as p95_ms,
        coalesce(avg(queue_ms) filter (where outcome = 'ok'), 0)::float as avg_queue_ms,
        count(*) filter (where outcome in ('rate_limited', 'duration_limited', 'concurrent'))::int as limited,
        count(*) filter (where outcome = 'shed')::int as shed,
        count(*) filter (where outcome = 'error')::int as errors
      from data_explorer_request_log
      where created_at >= ${since}`),
    db.execute(sql`
      select ${bucket("created_at")} as at,
        count(*) filter (where outcome in ('ok', 'rejected'))::int as served,
        count(*) filter (where outcome in ('rate_limited', 'duration_limited', 'concurrent'))::int as limited,
        count(*) filter (where outcome = 'shed')::int as shed,
        count(*) filter (where outcome = 'error')::int as errors
      from data_explorer_request_log
      where created_at >= ${since}
      group by 1`),
    db.execute(sql`
      select coalesce(l.user_id, l.client_hash) as key,
        max(l.user_id) as user_id,
        max(u.username) as username,
        max(o.name) as organization_name,
        (array_agg(l.tier order by l.created_at desc))[1] as tier,
        count(*)::int as requests,
        coalesce(sum(l.query_ms), 0)::bigint as query_ms,
        count(*) filter (where l.outcome in ('rate_limited', 'duration_limited', 'concurrent'))::int as limited
      from data_explorer_request_log l
      left join users u on u.id = l.user_id
      left join partner_api_accounts a on l.user_id is null and l.client_hash::text = 'partner:' || a.id
      left join organizations o on o.id = a.organization_id
      where l.created_at >= ${since}
      group by 1
      order by query_ms desc, requests desc
      limit 20`),
    getPressureTimeline(range),
  ]);

  const s = summaryRes.rows[0] ?? {};
  const byBucket = new Map(timelineRes.rows.map((r) => [num(r.at), r]));
  return {
    summary: {
      requests: num(s.requests),
      clients: num(s.clients),
      queryMs: num(s.query_ms),
      p95Ms: Math.round(num(s.p95_ms)),
      avgQueueMs: Math.round(num(s.avg_queue_ms)),
      limited: num(s.limited),
      shed: num(s.shed),
      errors: num(s.errors),
    },
    requestTimeline: starts.map((at): RequestBucket => {
      const r = byBucket.get(at);
      return { at: new Date(at).toISOString(), served: num(r?.served), rateLimited: num(r?.limited), shed: num(r?.shed), errors: num(r?.errors) };
    }),
    consumers: consumersRes.rows.map((r) => ({
      key: String(r.key),
      userId: (r.user_id as string | null) ?? null,
      username: (r.username as string | null) ?? null,
      organizationName: (r.organization_name as string | null) ?? null,
      tier: r.tier as ExplorerTier,
      requests: num(r.requests),
      queryMs: num(r.query_ms),
      limited: num(r.limited),
    })),
    pressureTimeline,
    thresholds: PRESSURE_THRESHOLDS,
  };
}
