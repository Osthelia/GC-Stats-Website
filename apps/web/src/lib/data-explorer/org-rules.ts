/**
 * GC-Stats - data-explorer org-rules
 *
 * The limits an organization puts on who spends its questions: their shape,
 * their validation and how they are applied to the usage. Pure module, safe to
 * import client side.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

export const LIMIT_PERIODS = ["day", "week", "month", "year"] as const;
export type LimitPeriod = (typeof LIMIT_PERIODS)[number];

/** `requests` counts every question the organization pays, `percent` is a part of its monthly quota on the platform key. */
export const LIMIT_UNITS = ["requests", "percent"] as const;
export type LimitUnit = (typeof LIMIT_UNITS)[number];

export type ExplorerLimit = { unit: LimitUnit; period: LimitPeriod; value: number };

export const MAX_LIMITS = 5;
export const MAX_REQUESTS = 1_000_000;

export type LimitError = "invalid" | "value" | "percent" | "percentPeriod" | "duplicate" | "tooMany";
export type LimitErrors = Partial<Record<number | "all", LimitError>>;

export function parseLimits(input: unknown): { ok: true; limits: ExplorerLimit[] } | { ok: false; errors: LimitErrors } {
  if (!Array.isArray(input)) return { ok: false, errors: { all: "invalid" } };
  if (input.length > MAX_LIMITS) return { ok: false, errors: { all: "tooMany" } };
  const errors: LimitErrors = {};
  const limits: ExplorerLimit[] = [];
  input.forEach((item: unknown, index) => {
    const { unit, period, value } = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    if (!(LIMIT_UNITS as readonly unknown[]).includes(unit) || !(LIMIT_PERIODS as readonly unknown[]).includes(period)) errors[index] = "invalid";
    // A share of a monthly quota only has a meaning over the month.
    else if (unit === "percent" && period !== "month") errors[index] = "percentPeriod";
    else if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > MAX_REQUESTS) errors[index] = "value";
    else if (unit === "percent" && value > 100) errors[index] = "percent";
    else if (limits.some((l) => l.unit === unit && l.period === period)) errors[index] = "duplicate";
    else limits.push({ unit: unit as LimitUnit, period: period as LimitPeriod, value });
  });
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, limits };
}

/** A member's questions paid by the organization on one UTC day. */
export type UsageDay = { day: string; platform: number; orgKey: number };

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

/** First UTC day of the running period, weeks start on Monday. */
export function periodStart(period: LimitPeriod, now = new Date()): string {
  const [year, month, date] = [now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()];
  if (period === "day") return isoDay(now);
  if (period === "week") return isoDay(new Date(Date.UTC(year, month, date - ((now.getUTCDay() + 6) % 7))));
  if (period === "month") return isoDay(new Date(Date.UTC(year, month, 1)));
  return isoDay(new Date(Date.UTC(year, 0, 1)));
}

/** The oldest day any limit can look at: the week running on January 1st starts the year before. */
export function usageSince(now = new Date()): string {
  const week = periodStart("week", now);
  const year = periodStart("year", now);
  return week < year ? week : year;
}

export function usedIn(usage: UsageDay[], period: LimitPeriod, now = new Date()): { platform: number; orgKey: number } {
  const since = periodStart(period, now);
  return usage.reduce(
    (total, row) => (row.day >= since ? { platform: total.platform + row.platform, orgKey: total.orgKey + row.orgKey } : total),
    { platform: 0, orgKey: 0 },
  );
}

/** Questions left under one set of limits, null when nothing bounds them. */
function left(limits: ExplorerLimit[], source: "platform" | "orgKey", usage: UsageDay[], orgQuota: number, now: Date): number | null {
  let remaining: number | null = null;
  for (const limit of limits) {
    // A percentage protects the platform quota, the organization's own keys are not concerned.
    if (limit.unit === "percent" && source === "orgKey") continue;
    const used = usedIn(usage, limit.period, now);
    const value =
      limit.unit === "percent" ? Math.floor((orgQuota * limit.value) / 100) - used.platform : limit.value - used.platform - used.orgKey;
    remaining = remaining === null ? Math.max(value, 0) : Math.min(remaining, Math.max(value, 0));
  }
  return remaining;
}

/**
 * Questions a member may still ask on this source. `rules` holds one set of
 * limits per rule matching them: the most generous applies. No rule, no access.
 * Null means unlimited.
 */
export function remainingFor(
  rules: ExplorerLimit[][],
  source: "platform" | "orgKey",
  usage: UsageDay[],
  orgQuota: number,
  now = new Date(),
): number | null {
  let best = 0;
  for (const limits of rules) {
    const remaining = left(limits, source, usage, orgQuota, now);
    if (remaining === null) return null;
    best = Math.max(best, remaining);
  }
  return best;
}

export type OrgGrant = { userId: string | null; roleId: number | null; limits: ExplorerLimit[] };

/** The rule of every member: it names neither an account nor a role. */
export const isDefaultGrant = (grant: { userId: string | null; roleId: number | null }) => grant.userId === null && grant.roleId === null;

/** A rule on the account replaces the role rules, which replace the default. Owners are always allowed. */
export function matchingRules(grants: OrgGrant[], member: { userId: string; isOwner: boolean; roleIds: number[] }): ExplorerLimit[][] {
  const own = grants.find((g) => g.userId === member.userId);
  if (own) return [own.limits];
  if (member.isOwner) return [[]];
  const byRole = grants.filter((g) => g.roleId !== null && member.roleIds.includes(g.roleId));
  const applied = byRole.length > 0 ? byRole : grants.filter(isDefaultGrant);
  return applied.map((g) => g.limits);
}
