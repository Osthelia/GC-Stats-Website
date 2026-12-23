/**
 * GC-Stats - admin-data-explorer
 *
 * Usage of the Data Explorer this month and its latest errors, for /admin.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, count, desc, eq, gte, ilike, or, sql } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { dataExplorerErrorLogs, dataExplorerOrgUsages, dataExplorerUsages, users } from "@gc-stats/db";
import { periodStart } from "@/lib/data-explorer/org-rules";
import { getPlatformSpend, platformBudget } from "@/lib/data-explorer/platform-spend";
import { platformCredentials, platformMonthlyTotal } from "@/lib/data-explorer/quota";

export const DATA_EXPLORER_PAGE_SIZE = 30;

const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");

/** Same calendar month (UTC) as the quota. */
function thisMonth(now = new Date()) {
  return and(eq(dataExplorerUsages.year, now.getUTCFullYear()), eq(dataExplorerUsages.month, now.getUTCMonth() + 1));
}

export async function getDataExplorerOverview() {
  const weekAgo = new Date(Date.now() - 7 * 86_400_000);
  const monthStart = periodStart("month");
  const [[enabled], [usage], [errors], [byOrgs]] = await Promise.all([
    db.select({ value: count() }).from(users).where(eq(users.dataExplorerEnabled, true)),
    db
      .select({
        platform: sql<number>`coalesce(sum(${dataExplorerUsages.platformRequestsCount}), 0)::int`,
        personal: sql<number>`coalesce(sum(${dataExplorerUsages.personalRequestsCount}), 0)::int`,
      })
      .from(dataExplorerUsages)
      .where(thisMonth()),
    db.select({ value: count() }).from(dataExplorerErrorLogs).where(gte(dataExplorerErrorLogs.createdAt, weekAgo)),
    db
      .select({
        platform: sql<number>`coalesce(sum(${dataExplorerOrgUsages.platformRequestsCount}), 0)::int`,
        orgKey: sql<number>`coalesce(sum(${dataExplorerOrgUsages.orgKeyRequestsCount}), 0)::int`,
      })
      .from(dataExplorerOrgUsages)
      .where(gte(dataExplorerOrgUsages.day, monthStart)),
  ]);
  const platform = platformCredentials();
  return {
    spend: platform ? await getPlatformSpend(platform) : null,
    spendBudget: platformBudget(),
    enabledUsers: enabled?.value ?? 0,
    platformRequests: (usage?.platform ?? 0) + (byOrgs?.platform ?? 0),
    personalRequests: (usage?.personal ?? 0) + (byOrgs?.orgKey ?? 0),
    budget: platform ? platformMonthlyTotal() : 0,
    errorsLastWeek: errors?.value ?? 0,
  };
}

/** Everyone with access, and anyone who asked something this month and lost it since. */
export async function listDataExplorerUsers({ q, page }: { q: string; page: number }) {
  const usage = db
    .select({
      userId: dataExplorerUsages.userId,
      platform: sql<number>`sum(${dataExplorerUsages.platformRequestsCount})::int`.as("platform"),
      personal: sql<number>`sum(${dataExplorerUsages.personalRequestsCount})::int`.as("personal"),
    })
    .from(dataExplorerUsages)
    .where(thisMonth())
    .groupBy(dataExplorerUsages.userId)
    .as("usage");

  const listed = or(eq(users.dataExplorerEnabled, true), sql`${usage.userId} is not null`);
  const where = q ? and(listed, ilike(users.username, `%${escapeLike(q)}%`)) : listed;

  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: users.id,
        username: users.username,
        enabled: users.dataExplorerEnabled,
        platform: sql<number>`coalesce(${usage.platform}, 0)`,
        personal: sql<number>`coalesce(${usage.personal}, 0)`,
      })
      .from(users)
      .leftJoin(usage, eq(usage.userId, users.id))
      .where(where)
      .orderBy(desc(sql`coalesce(${usage.platform}, 0) + coalesce(${usage.personal}, 0)`), users.username)
      .limit(DATA_EXPLORER_PAGE_SIZE)
      .offset((page - 1) * DATA_EXPLORER_PAGE_SIZE),
    db.select({ value: count() }).from(users).leftJoin(usage, eq(usage.userId, users.id)).where(where),
  ]);
  return { rows, total: total?.value ?? 0 };
}

/** `q` matches the reference a user was shown, or their username. */
export async function listDataExplorerErrors({ q, page }: { q: string; page: number }) {
  const pattern = `%${escapeLike(q)}%`;
  const where = q ? or(sql`${dataExplorerErrorLogs.requestId}::text ilike ${pattern}`, ilike(users.username, pattern)) : undefined;
  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: dataExplorerErrorLogs.id,
        requestId: dataExplorerErrorLogs.requestId,
        source: dataExplorerErrorLogs.source,
        message: dataExplorerErrorLogs.errorMessage,
        payload: dataExplorerErrorLogs.requestPayload,
        httpStatus: dataExplorerErrorLogs.httpStatus,
        createdAt: dataExplorerErrorLogs.createdAt,
        userId: dataExplorerErrorLogs.userId,
        username: users.username,
      })
      .from(dataExplorerErrorLogs)
      .leftJoin(users, eq(users.id, dataExplorerErrorLogs.userId))
      .where(where)
      .orderBy(desc(dataExplorerErrorLogs.createdAt))
      .limit(DATA_EXPLORER_PAGE_SIZE)
      .offset((page - 1) * DATA_EXPLORER_PAGE_SIZE),
    db.select({ value: count() }).from(dataExplorerErrorLogs).leftJoin(users, eq(users.id, dataExplorerErrorLogs.userId)).where(where),
  ]);
  return { rows, total: total?.value ?? 0 };
}
