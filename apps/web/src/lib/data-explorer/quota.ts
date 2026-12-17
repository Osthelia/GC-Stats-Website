/**
 * GC-Stats - data-explorer quota
 *
 * The platform budget, counted in questions per calendar month (UTC):
 * organizations get a fixed part of it, and each user a number of questions set
 * per tier in /admin, within what is left. The user picks who a question is charged to (one of
 * their organizations or themselves) and what answers it (the included questions
 * or one of that payer's keys). Nothing ever falls back on something else.
 * Server only.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, gte, sql, sum } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { dataExplorerOrgUsages, dataExplorerUsages, organizations } from "@gc-stats/db";
import { getKey, listUsableOrgKeys, type OwnKey } from "./keys";
import type { ModelCredentials } from "./nl-providers";
import { isPlatformBudgetSpent } from "./platform-spend";
import { getExplorerOrgs, type ExplorerOrg } from "./org-access";
import { periodStart, remainingFor, usageSince, type UsageDay } from "./org-rules";
import type { ExplorerKeyChoice, ExplorerPayer } from "./types";

export type QuotaSource = "platform" | "organization" | "personal";
type OrgCounter = "platform" | "orgKey";
export type Claim = {
  source: QuotaSource;
  credentials: ModelCredentials;
  /** Set when an organization pays. */
  organization?: { id: number; counter: OrgCounter; day: string };
  /** The month charged when no organization pays, kept so that a refund hits the same row. */
  period?: { year: number; month: number };
};

export function platformCredentials(): ModelCredentials | null {
  const apiKey = process.env.GCS_INFOMANIAK_API_KEY;
  const productId = process.env.GCS_INFOMANIAK_PRODUCT_ID;
  return apiKey && productId ? { provider: "infomaniak", apiKey, productId } : null;
}

async function isBudgetSpent(): Promise<boolean> {
  const platform = platformCredentials();
  return platform !== null && isPlatformBudgetSpent(platform);
}

/** Questions the platform pays for each month, users and organizations together. */
export function platformMonthlyTotal(): number {
  const total = Number(process.env.GCS_DATA_EXPLORER_QUOTA);
  return Number.isInteger(total) && total > 0 ? total : 0;
}

const currentMonth = (now = new Date()) => ({ year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 });

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const column = { platform: "platformRequestsCount", personal: "personalRequestsCount" } as const;
const orgColumn = { platform: "platformRequestsCount", orgKey: "orgKeyRequestsCount" } as const;

const monthRows = (userId: string, { year, month }: ReturnType<typeof currentMonth>) =>
  and(eq(dataExplorerUsages.userId, userId), eq(dataExplorerUsages.year, year), eq(dataExplorerUsages.month, month));

async function add(tx: Tx, userId: string, source: keyof typeof column, period: ReturnType<typeof currentMonth>): Promise<void> {
  const key = column[source];
  const [row] = await tx.select({ id: dataExplorerUsages.id }).from(dataExplorerUsages).where(monthRows(userId, period)).limit(1);
  if (row)
    await tx
      .update(dataExplorerUsages)
      .set({ [key]: sql`${dataExplorerUsages[key]} + 1` })
      .where(eq(dataExplorerUsages.id, row.id));
  else await tx.insert(dataExplorerUsages).values({ userId, ...period, [key]: 1 });
}

async function addToOrg(tx: Tx, userId: string, { id, counter, day }: NonNullable<Claim["organization"]>): Promise<void> {
  const key = orgColumn[counter];
  await tx
    .insert(dataExplorerOrgUsages)
    .values({ organizationId: id, userId, day, [key]: 1 })
    .onConflictDoUpdate({
      target: [dataExplorerOrgUsages.organizationId, dataExplorerOrgUsages.userId, dataExplorerOrgUsages.day],
      set: { [key]: sql`${dataExplorerOrgUsages[key]} + 1` },
    });
}

/** Platform questions spent this month by users and organizations. */
async function platformSpent(tx: Tx | typeof db): Promise<number> {
  const { year, month } = currentMonth();
  const [byUsers] = await tx
    .select({ used: sum(dataExplorerUsages.platformRequestsCount) })
    .from(dataExplorerUsages)
    .where(and(eq(dataExplorerUsages.year, year), eq(dataExplorerUsages.month, month)));
  const [byOrgs] = await tx
    .select({ used: sum(dataExplorerOrgUsages.platformRequestsCount) })
    .from(dataExplorerOrgUsages)
    .where(gte(dataExplorerOrgUsages.day, periodStart("month")));
  return Number(byUsers?.used ?? 0) + Number(byOrgs?.used ?? 0);
}

/** The user's own questions of the month. Users together never take what is reserved for organizations. */
async function personalUsage(tx: Tx | typeof db, userId: string, share: number) {
  const { year, month } = currentMonth();
  const [mine] = await tx
    .select({ used: sum(dataExplorerUsages.platformRequestsCount), own: sum(dataExplorerUsages.personalRequestsCount) })
    .from(dataExplorerUsages)
    .where(monthRows(userId, { year, month }));
  const [everyone] = await tx
    .select({ used: sum(dataExplorerUsages.platformRequestsCount) })
    .from(dataExplorerUsages)
    .where(and(eq(dataExplorerUsages.year, year), eq(dataExplorerUsages.month, month)));
  const [reserved] = await tx
    .select({ value: sum(organizations.dataExplorerMonthlyQuota) })
    .from(organizations)
    .where(eq(organizations.dataExplorerEnabled, true));
  const total = platformCredentials() ? platformMonthlyTotal() : 0;
  return {
    total,
    used: Number(mine?.used ?? 0),
    personalUsed: Number(mine?.own ?? 0),
    share: total > 0 ? share : 0,
    usersLeft: Math.max(total - Number(reserved?.value ?? 0) - Number(everyone?.used ?? 0), 0),
  };
}

/** A member's days, and what the whole organization spent of its quota this month. */
async function orgUsage(tx: Tx | typeof db, userId: string, organizationId: number): Promise<{ days: UsageDay[]; spent: number }> {
  const ofOrg = eq(dataExplorerOrgUsages.organizationId, organizationId);
  const days = await tx
    .select({ day: dataExplorerOrgUsages.day, platform: dataExplorerOrgUsages.platformRequestsCount, orgKey: dataExplorerOrgUsages.orgKeyRequestsCount })
    .from(dataExplorerOrgUsages)
    .where(and(ofOrg, eq(dataExplorerOrgUsages.userId, userId), gte(dataExplorerOrgUsages.day, usageSince())));
  const [all] = await tx
    .select({ used: sum(dataExplorerOrgUsages.platformRequestsCount) })
    .from(dataExplorerOrgUsages)
    .where(and(ofOrg, gte(dataExplorerOrgUsages.day, periodStart("month"))));
  return { days, spent: Number(all?.used ?? 0) };
}

/** What a member may still take from the organization's platform quota. */
function orgPlatformLeft(org: ExplorerOrg, usage: { days: UsageDay[]; spent: number }): number {
  const pool = Math.max(org.quota - usage.spent, 0);
  return Math.min(remainingFor(org.rules, "platform", usage.days, org.quota) ?? pool, pool);
}

/** The included questions of an organization, or one of its keys. */
async function orgClaim(tx: Tx, userId: string, org: ExplorerOrg, key: ModelCredentials | null): Promise<Claim | null> {
  const day = periodStart("day");
  const usage = await orgUsage(tx, userId, org.organizationId);
  if (key) {
    if (remainingFor(org.rules, "orgKey", usage.days, org.quota) === 0) return null;
    return { source: "organization", credentials: key, organization: { id: org.organizationId, counter: "orgKey", day } };
  }
  const platform = platformCredentials();
  // Shares are computed live: a user added during the month must not push the total over the budget.
  if (!platform || (await platformSpent(tx)) >= platformMonthlyTotal() || orgPlatformLeft(org, usage) <= 0) return null;
  return { source: "platform", credentials: platform, organization: { id: org.organizationId, counter: "platform", day } };
}

/** The user's included questions, or one of their keys. */
async function personalClaim(tx: Tx, userId: string, key: ModelCredentials | null, share: number): Promise<Claim | null> {
  if (key) return { source: "personal", credentials: key };
  const platform = platformCredentials();
  const personal = await personalUsage(tx, userId, share);
  if (!platform || personal.used >= personal.share || personal.usersLeft <= 0 || (await platformSpent(tx)) >= personal.total) return null;
  return { source: "platform", credentials: platform };
}

/**
 * Counts the question before the model is called, so that parallel requests cannot overrun a budget.
 * Null when nothing is left, "forbidden" when the user may not spend that organization's questions,
 * "keyUnavailable" when the key is gone or the member was forbidden to use it, "budget" when the
 * included questions cost as much as the platform accepts this month.
 */
export async function claimQuestion(
  userId: string,
  payer: ExplorerPayer,
  choice: ExplorerKeyChoice,
  share: number,
): Promise<Claim | "forbidden" | "keyUnavailable" | "budget" | null> {
  let org: ExplorerOrg | null = null;
  if (payer !== "personal") {
    org = (await getExplorerOrgs(userId)).find((o) => o.organizationId === payer) ?? null;
    if (!org) return "forbidden";
  }
  let key: ModelCredentials | null = null;
  if (choice !== "included") {
    if (org && !(await listUsableOrgKeys(org.organizationId, userId)).some((k) => k.provider === choice)) return "keyUnavailable";
    key = await getKey(org ? { organizationId: org.organizationId } : { userId }, choice);
    if (!key) return "keyUnavailable";
  }
  if (!key && (await isBudgetSpent())) return "budget";
  return db.transaction(async (tx) => {
    // The platform budget is shared, so its claims go one at a time. A key only depends on its own payer's usage.
    const lock = key ? `data-explorer-quota:${payer}:${userId}` : "data-explorer-quota";
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${lock}))`);
    const claim = org ? await orgClaim(tx, userId, org, key) : await personalClaim(tx, userId, key, share);
    if (claim?.organization) await addToOrg(tx, userId, claim.organization);
    else if (claim) {
      claim.period = currentMonth();
      await add(tx, userId, claim.source === "personal" ? "personal" : "platform", claim.period);
    }
    return claim;
  });
}

/** Gives the question back when the model never ran. */
export async function refundQuestion(userId: string, claim: Claim): Promise<void> {
  if (claim.organization) {
    const { id, counter, day } = claim.organization;
    const key = orgColumn[counter];
    await db
      .update(dataExplorerOrgUsages)
      .set({ [key]: sql`greatest(${dataExplorerOrgUsages[key]} - 1, 0)` })
      .where(and(eq(dataExplorerOrgUsages.organizationId, id), eq(dataExplorerOrgUsages.userId, userId), eq(dataExplorerOrgUsages.day, day)));
    return;
  }
  const key = column[claim.source === "personal" ? "personal" : "platform"];
  await db
    .update(dataExplorerUsages)
    .set({ [key]: sql`greatest(${dataExplorerUsages[key]} - 1, 0)` })
    .where(monthRows(userId, claim.period ?? currentMonth()));
}

/** What one organization still offers to one member. `keyRemaining` is null when unlimited. */
export type OrgQuotaStatus = { organizationId: number; name: string; platformRemaining: number; keys: OwnKey[]; keyRemaining: number | null };
export type QuotaStatus = { used: number; share: number; personalUsed: number; budgetSpent: boolean; organizations: OrgQuotaStatus[] };

export async function getQuotaStatus(userId: string, monthlyQuota: number): Promise<QuotaStatus> {
  const [{ used, share, personalUsed }, memberships, budgetSpent] = await Promise.all([
    personalUsage(db, userId, monthlyQuota),
    getExplorerOrgs(userId),
    isBudgetSpent(),
  ]);
  const orgs = await Promise.all(
    memberships.map(async (org) => {
      const [usage, keys] = await Promise.all([orgUsage(db, userId, org.organizationId), listUsableOrgKeys(org.organizationId, userId)]);
      return {
        organizationId: org.organizationId,
        name: org.name,
        platformRemaining: platformCredentials() ? orgPlatformLeft(org, usage) : 0,
        keys,
        keyRemaining: remainingFor(org.rules, "orgKey", usage.days, org.quota),
      };
    }),
  );
  return { used, share, personalUsed, budgetSpent, organizations: orgs };
}
