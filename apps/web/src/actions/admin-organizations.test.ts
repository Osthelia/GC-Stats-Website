import { beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.hoisted(() => vi.fn());
vi.mock("@gc-stats/db/client", async () => {
  const { fake } = await import("@/lib/fake-db.test-helper");
  return { db: fake.db, adminDb: fake.db };
});
vi.mock("@/lib/rbac", () => ({
  requireActorAccess: vi.fn(async () => ({ userId: "admin" })),
  requireActorPermission: vi.fn(async () => ({ userId: "admin" })),
}));
vi.mock("@/lib/organization-admin-access", () => ({ canOnOrganization: vi.fn(async () => true), requireOrganizationActor: vi.fn() }));
vi.mock("@/lib/osthelia", () => ({ ostheliaServer: { organizations: { create } } }));
vi.mock("@/lib/activity-log", () => ({ logActivity: vi.fn(), diffChanges: vi.fn(() => ({})) }));

import { ErrorCode, OstheliaError } from "@osthelia/auth/server";
import { organizationAccess, organizations } from "@gc-stats/db";
import { fake } from "@/lib/fake-db.test-helper";
import { createOrganization } from "./admin-organizations";

const created = { id: "73", slug: "acme", name: "Acme", logo: null, bio: null, socials: [], country_code: null, secondary_country_code: null, members: [] };

beforeEach(() => {
  vi.clearAllMocks();
  fake.reset();
});

describe("createOrganization", () => {
  it("creates the organization in Osthelia ID with the creator as owner by default, and keeps its ID", async () => {
    create.mockResolvedValueOnce(created);
    // Owner lookup, slug check, then the local insert.
    fake.answer([{ id: "admin" }], [], [{ id: 73 }]);
    await expect(createOrganization({ name: "Acme", games: ["valorant"], ownerUserId: null })).resolves.toEqual({ ok: true, id: 73 });
    expect(create).toHaveBeenCalledWith({ name: "Acme", slug: "acme", owner_user_id: "admin" });
    expect(fake.tables("insert")).toEqual([organizations, organizationAccess]);
    const values = fake.calls.filter((c) => c.method === "values").map((c) => c.args[0]);
    expect(values[0]).toMatchObject({ id: 73, name: "Acme", slug: "acme", games: ["valorant"], maxPermissions: [] });
    expect(values[1]).toEqual({ organizationId: 73, userId: "admin", isOwner: true });
  });

  it("makes the chosen user the owner", async () => {
    create.mockResolvedValueOnce(created);
    fake.answer([{ id: "someone" }], [], [{ id: 73 }]);
    await createOrganization({ name: "Acme", games: ["valorant"], ownerUserId: "someone" });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ owner_user_id: "someone" }));
    expect(fake.calls.filter((c) => c.method === "values")[1]!.args[0]).toEqual({ organizationId: 73, userId: "someone", isOwner: true });
  });

  it("refuses an owner without a GC-Stats account, before calling Osthelia ID", async () => {
    fake.answer([]);
    await expect(createOrganization({ name: "Acme", games: ["valorant"], ownerUserId: "nobody" })).resolves.toEqual({
      ok: false,
      fieldErrors: { owner: "userNotFound" },
    });
    expect(create).not.toHaveBeenCalled();
  });

  it("refuses an owner Osthelia ID doesn't know", async () => {
    create.mockRejectedValueOnce(new OstheliaError(404, ErrorCode.USER_NOT_FOUND));
    fake.answer([{ id: "admin" }], []);
    await expect(createOrganization({ name: "Acme", games: ["valorant"], ownerUserId: null })).resolves.toEqual({
      ok: false,
      fieldErrors: { owner: "userNotFound" },
    });
    expect(fake.tables("insert")).toEqual([]);
  });
});
