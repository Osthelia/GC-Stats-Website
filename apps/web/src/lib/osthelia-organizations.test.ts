import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorCode, OstheliaError } from "@osthelia/auth/server";

const update = vi.hoisted(() => vi.fn());
const logActivity = vi.hoisted(() => vi.fn());
const getEntityLogos = vi.hoisted(() => vi.fn());
vi.mock("@gc-stats/db/client", async () => ({ db: (await import("./fake-db.test-helper")).fake.db }));
vi.mock("@/lib/osthelia", () => ({ ostheliaServer: { organizations: { update } } }));
vi.mock("@/lib/activity-log", () => ({ logActivity }));
vi.mock("@/lib/admin-logos", async (original) => ({ ...(await original<typeof import("@/lib/admin-logos")>()), getEntityLogos }));

import { organizationAccess, organizationAccessRoles, organizations } from "@gc-stats/db";
import type { Organization } from "@osthelia/auth/server";
import { fake } from "./fake-db.test-helper";
import {
  clearDeletedOrganization,
  ostheliaSocials,
  sendOrganizationLogo,
  sendSharedFields,
  sharedFieldsUpdate,
  socialsCopy,
  syncOrganizationCopy,
} from "./osthelia-organizations";

const before = { name: "Acme", slug: "acme", bio: null, socials: { twitch: "https://twitch.tv/acme" } };

beforeEach(() => {
  vi.clearAllMocks();
  fake.reset();
});

const snapshot: Organization = {
  id: "42",
  slug: "acme",
  name: "Acme",
  logo: null,
  bio: null,
  socials: [{ platform: "twitch", handle: "https://twitch.tv/acme" }],
  country_code: null,
  secondary_country_code: null,
  members: [
    { user_id: "owner", role: "owner" },
    { user_id: "member", role: "member" },
    { user_id: "no-gc-stats-account", role: "member" },
  ],
};

describe("socials", () => {
  it("keeps Osthelia ID's list as { platform: value }", () => {
    expect(socialsCopy([{ platform: "twitch", handle: "https://twitch.tv/acme" }])).toEqual({ twitch: "https://twitch.tv/acme" });
  });

  it("sends GC-Stats' socials in the profile form's order, without empty ones", () => {
    expect(ostheliaSocials({ website: "https://acme.gg", twitter: "https://x.com/acme", twitch: "" })).toEqual([
      { platform: "twitter", handle: "https://x.com/acme" },
      { platform: "website", handle: "https://acme.gg" },
    ]);
  });
});

describe("sharedFieldsUpdate", () => {
  it("holds only the shared fields that changed", () => {
    expect(sharedFieldsUpdate(before, { ...before, slug: "acme-gg", bio: "Hi" })).toEqual({ slug: "acme-gg", bio: "Hi" });
    expect(sharedFieldsUpdate(before, { ...before, socials: {} })).toEqual({ socials: [] });
    expect(sharedFieldsUpdate(before, { ...before })).toEqual({});
  });
});

describe("sendSharedFields", () => {
  it("sends a change to Osthelia ID by the organization's ID", async () => {
    await expect(sendSharedFields(42, before, { ...before, name: "Acme Esports" })).resolves.toBeNull();
    expect(update).toHaveBeenCalledWith("42", { name: "Acme Esports" });
  });

  it("sends nothing when no shared field changed", async () => {
    await expect(sendSharedFields(42, before, { ...before })).resolves.toBeNull();
    expect(update).not.toHaveBeenCalled();
  });

  it("answers slugTaken when Osthelia ID has the slug on another organization", async () => {
    update.mockRejectedValueOnce(new OstheliaError(409, ErrorCode.ORGANIZATION_SLUG_ALREADY_TAKEN));
    await expect(sendSharedFields(42, before, { ...before, slug: "taken" })).resolves.toBe("slugTaken");
  });

  it("throws other errors, so the edit isn't saved here alone", async () => {
    update.mockRejectedValueOnce(new OstheliaError(503, ErrorCode.UNKNOWN_ERROR));
    await expect(sendSharedFields(42, before, { ...before, slug: "other" })).rejects.toThrow(OstheliaError);
  });
});

describe("syncOrganizationCopy", () => {
  it("refreshes the copy and replaces the members that have a GC-Stats account", async () => {
    fake.answer([{ inserted: false }], [{ id: "owner" }, { id: "member" }]);
    await syncOrganizationCopy(snapshot);

    const upsert = fake.calls.find((c) => c.method === "values" && (c.args[0] as { id?: number }).id === 42)!.args[0];
    expect(upsert).toEqual({
      id: 42,
      name: "Acme",
      slug: "acme",
      bio: null,
      socials: { twitch: "https://twitch.tv/acme" },
      games: [],
      tags: [],
      maxPermissions: [],
    });
    const conflict = fake.calls.find((c) => c.method === "onConflictDoUpdate")!.args[0] as { set: unknown };
    // An organization GC-Stats has keeps its games, tags and ceiling.
    expect(conflict.set).toEqual({ name: "Acme", slug: "acme", bio: null, socials: { twitch: "https://twitch.tv/acme" } });
    expect(fake.tables("insert")).toEqual([organizations, organizationAccess]);
    expect(fake.calls.filter((c) => c.method === "values")[1]!.args[0]).toEqual([
      { organizationId: 42, userId: "owner", isOwner: true },
      { organizationId: 42, userId: "member", isOwner: false },
    ]);
    // Members that left go, and owners hold no roles.
    expect(fake.tables("delete")).toEqual([organizationAccess, organizationAccessRoles]);
    expect(logActivity).not.toHaveBeenCalled();
  });

  it("adds an organization GC-Stats doesn't have yet as dormant, and logs it", async () => {
    fake.answer([{ inserted: true }], [], []);
    await syncOrganizationCopy({ ...snapshot, members: [{ user_id: "no-gc-stats-account", role: "owner" }] });
    expect(logActivity).toHaveBeenCalledWith(expect.objectContaining({ subject: "organization", subjectId: 42, event: "created", actorUserId: null }), fake.db);
    // Nobody with a GC-Stats account: every access row of the organization goes.
    expect(fake.tables("insert")).toEqual([organizations]);
    expect(fake.tables("delete")).toEqual([organizationAccess]);
  });

  it("only overwrites a copy last synced no later than the event, and remembers the event's time", async () => {
    fake.answer([{ inserted: false }], [{ id: "owner" }, { id: "member" }]);
    await syncOrganizationCopy(snapshot, "2026-12-22T10:00:00.123Z");
    const conflict = fake.calls.find((c) => c.method === "onConflictDoUpdate")!.args[0] as { set: Record<string, unknown>; setWhere?: unknown };
    expect(conflict.set.ostheliaSyncedAt).toBe("2026-12-22T10:00:00.123Z");
    expect(conflict.setWhere).toBeDefined();
  });

  it("skips a snapshot older than the one already applied", async () => {
    // The guarded upsert updates nothing, so it returns no row.
    fake.answer([]);
    await syncOrganizationCopy(snapshot, "2026-12-22T09:00:00.000Z");
    expect(fake.tables("delete")).toEqual([]);
    expect(fake.tables("insert")).toEqual([organizations]);
    expect(logActivity).not.toHaveBeenCalled();
  });

  it("applies a snapshot without a usable event time, without a guard", async () => {
    fake.answer([{ inserted: false }], [{ id: "owner" }, { id: "member" }]);
    await syncOrganizationCopy(snapshot, "not a date");
    const conflict = fake.calls.find((c) => c.method === "onConflictDoUpdate")!.args[0] as { set: Record<string, unknown>; setWhere?: unknown };
    expect(conflict.set).not.toHaveProperty("ostheliaSyncedAt");
    expect(conflict.setWhere).toBeUndefined();
    expect(fake.tables("delete")).toEqual([organizationAccess, organizationAccessRoles]);
  });

  it("refuses an ID that isn't a number", async () => {
    await expect(syncOrganizationCopy({ ...snapshot, id: "abc" })).rejects.toThrow();
  });
});

describe("clearDeletedOrganization", () => {
  it("removes the dashboard access and logs it for an admin", async () => {
    fake.answer([{ name: "Acme" }]);
    await clearDeletedOrganization("42");
    expect(fake.tables("delete")).toEqual([organizationAccess]);
    expect(fake.tables("update")).toEqual([]);
    expect(logActivity).toHaveBeenCalledWith(
      expect.objectContaining({ subjectId: 42, actorUserId: null, properties: { section: "access", deletedInOsthelia: true } }),
      fake.db,
    );
  });

  it("does nothing for an organization GC-Stats doesn't have", async () => {
    fake.answer([]);
    await clearDeletedOrganization("42");
    expect(fake.tables("delete")).toEqual([]);
    expect(logActivity).not.toHaveBeenCalled();
  });
});

describe("sendOrganizationLogo", () => {
  const entry = { id: "a", since: null, until: null, isOngoing: true, isVisible: true, thumbnailUrl: null };

  it("sends the logo shown on the dark theme", async () => {
    getEntityLogos.mockResolvedValueOnce([
      { ...entry, id: "light", theme: "light", url: "https://cdn.example.com/light.webp" },
      { ...entry, id: "dark", theme: "dark", url: "https://cdn.example.com/dark.webp" },
    ]);
    await sendOrganizationLogo(42);
    expect(update).toHaveBeenCalledWith("42", { logo: "https://cdn.example.com/dark.webp" });
  });

  it("clears the logo when none is left", async () => {
    getEntityLogos.mockResolvedValueOnce([]);
    await sendOrganizationLogo(42);
    expect(update).toHaveBeenCalledWith("42", { logo: null });
  });

  it("logs a failure instead of failing the logo change", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    getEntityLogos.mockResolvedValueOnce([]);
    update.mockRejectedValueOnce(new OstheliaError(400, ErrorCode.VALIDATION_ERROR));
    await expect(sendOrganizationLogo(42)).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
