import { describe, expect, it } from "vitest";
import { matchingRules, parseLimits, periodStart, remainingFor, usageSince, type OrgGrant } from "./org-rules";

const now = new Date("2026-12-16T12:00:00Z"); // a Wednesday
const usage = [
  { day: "2026-12-16", platform: 2, orgKey: 1 },
  { day: "2026-12-14", platform: 3, orgKey: 0 },
  { day: "2026-12-01", platform: 5, orgKey: 0 },
];

describe("periodStart", () => {
  it("starts weeks on Monday", () => {
    expect(periodStart("week", now)).toBe("2026-12-14");
    expect(periodStart("month", now)).toBe("2026-12-01");
    expect(periodStart("year", now)).toBe("2026-01-01");
  });
  it("reaches into the year before for the first week", () => {
    expect(usageSince(new Date("2027-01-01T00:00:00Z"))).toBe("2026-12-28");
  });
});

describe("remainingFor", () => {
  it("applies every limit of a rule", () => {
    expect(
      remainingFor(
        [
          [
            { unit: "requests", period: "day", value: 10 },
            { unit: "requests", period: "week", value: 8 },
          ],
        ],
        "platform",
        usage,
        100,
        now,
      ),
    ).toBe(2);
  });
  it("keeps the most generous rule", () => {
    const rules = [[{ unit: "requests" as const, period: "day" as const, value: 3 }], [{ unit: "requests" as const, period: "day" as const, value: 7 }]];
    expect(remainingFor(rules, "platform", usage, 100, now)).toBe(4);
  });
  it("counts a percentage against the platform only", () => {
    const rules = [[{ unit: "percent" as const, period: "month" as const, value: 10 }]];
    expect(remainingFor(rules, "platform", usage, 100, now)).toBe(0);
    expect(remainingFor(rules, "orgKey", usage, 100, now)).toBeNull();
  });
  it("gives nothing without a rule", () => {
    expect(remainingFor([], "platform", [], 100, now)).toBe(0);
  });
});

describe("matchingRules", () => {
  const grants: OrgGrant[] = [
    { userId: null, roleId: 1, limits: [{ unit: "requests", period: "day", value: 5 }] },
    { userId: "a", roleId: null, limits: [{ unit: "requests", period: "day", value: 1 }] },
  ];
  it("prefers the rule of the account, even for an owner", () => {
    expect(matchingRules(grants, { userId: "a", isOwner: true, roleIds: [1] })).toEqual([grants[1]!.limits]);
  });
  it("lets owners in without a rule", () => {
    expect(matchingRules(grants, { userId: "b", isOwner: true, roleIds: [] })).toEqual([[]]);
  });
  it("applies the default to whoever has no rule, and lets a role replace it", () => {
    const fallback: OrgGrant = { userId: null, roleId: null, limits: [{ unit: "requests", period: "day", value: 50 }] };
    const all = [...grants, fallback];
    expect(matchingRules(all, { userId: "b", isOwner: false, roleIds: [2] })).toEqual([fallback.limits]);
    expect(matchingRules(all, { userId: "b", isOwner: false, roleIds: [1] })).toEqual([grants[0]!.limits]);
    expect(matchingRules(all, { userId: "b", isOwner: true, roleIds: [] })).toEqual([[]]);
  });
  it("requires a granted role otherwise", () => {
    expect(matchingRules(grants, { userId: "b", isOwner: false, roleIds: [2] })).toEqual([]);
  });
});

describe("parseLimits", () => {
  it("accepts limits of different periods", () => {
    expect(
      parseLimits([
        { unit: "requests", period: "day", value: 5 },
        { unit: "percent", period: "month", value: 20 },
      ]).ok,
    ).toBe(true);
  });
  it("points at the faulty limit", () => {
    const result = parseLimits([
      { unit: "percent", period: "day", value: 5 },
      { unit: "percent", period: "month", value: 101 },
      { unit: "requests", period: "day", value: 0 },
    ]);
    expect(result).toEqual({ ok: false, errors: { 0: "percentPeriod", 1: "percent", 2: "value" } });
  });
});
