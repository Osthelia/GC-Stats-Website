import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorCode, OstheliaError } from "@osthelia/auth/server";

const api = vi.hoisted(() => ({
  get: vi.fn(),
  getByLegacyId: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  createRole: vi.fn(),
  setMemberRoles: vi.fn(),
  addMember: vi.fn(),
}));
const logActivity = vi.hoisted(() => vi.fn());
const logos = vi.hoisted(() => ({ sendOrganizationLogo: vi.fn(), receiveOrganizationLogos: vi.fn() }));
vi.mock("@gc-stats/db/client", async () => ({ db: (await import("./fake-db.test-helper")).fake.db }));
vi.mock("@/lib/osthelia", () => ({ ostheliaServer: { organizations: api } }));
vi.mock("@/lib/activity-log", () => ({ logActivity }));
vi.mock("@/lib/osthelia-organization-logos", () => logos);

import { organizationAccess, organizationAccessRoles, organizationRoles, organizations } from "@gc-stats/db";
import type { Organization } from "@osthelia/auth/server";
import { fake } from "./fake-db.test-helper";
import {
  clearDeletedOrganization,
  createSharedOrganization,
  linkOrganization,
  linkedOrganizationId,
  mergeSocials,
  ostheliaSocials,
  removeSharedOrganization,
  sharedFieldsUpdate,
  socialsCopy,
  syncOrganizationCopy,
} from "./osthelia-organizations";

const before = { name: "Acme", socials: { twitch: "https://twitch.tv/acme" } };

beforeEach(() => {
  vi.clearAllMocks();
  fake.reset();
});

const snapshot: Organization = {
  id: "uuid",
  legacy_id: "42",
  slug: "acme-there",
  name: "Acme",
  logo: null,
  logo_light: null,
  socials: [{ platform: "twitch", handle: "https://twitch.tv/acme" }],
  roles: [{ id: "role-editor", name: "Editor" }],
  members: [
    { user_id: "owner", role: "owner", role_ids: [] },
    { user_id: "member", role: "member", role_ids: ["role-editor"] },
    { user_id: "no-gc-stats-account", role: "member", role_ids: [] },
  ],
};

const accounts = [{ id: "owner" }, { id: "member" }];
const inserted = () => fake.calls.filter((c) => c.method === "values").map((c) => c.args[0]);

describe("socials", () => {
  it("keeps Osthelia ID's list as { platform: value }", () => {
    expect(socialsCopy([{ platform: "twitch", handle: "https://twitch.tv/acme" }])).toEqual({ twitch: "https://twitch.tv/acme" });
  });

  it("sends the profile form's platforms first, then the others, without empty or overlong ones", () => {
    expect(ostheliaSocials({ bluesky: "acme", website: "https://acme.gg", twitter: "https://x.com/acme", twitch: "", youtube: "a".repeat(257) })).toEqual([
      { platform: "twitter", handle: "https://x.com/acme" },
      { platform: "website", handle: "https://acme.gg" },
      { platform: "bluesky", handle: "acme" },
    ]);
  });

  it("keeps the platforms the form doesn't edit when saving", () => {
    expect(mergeSocials({ bluesky: "acme", twitch: "old" }, { twitter: "new" })).toEqual({ bluesky: "acme", twitter: "new" });
  });

  it("holds only the shared fields that changed", () => {
    expect(sharedFieldsUpdate(before, { ...before, name: "Acme Esports" })).toEqual({ name: "Acme Esports" });
    expect(sharedFieldsUpdate(before, { ...before, socials: {} })).toEqual({ socials: [] });
    expect(sharedFieldsUpdate(before, { ...before })).toEqual({});
  });
});

describe("syncOrganizationCopy", () => {
  it("refreshes the shared fields, members and roles, but not the slug", async () => {
    // The local organization, its update, the accounts, then the local roles.
    fake.answer([{ id: 42 }], [{ id: 42 }], accounts, [], [], [], [{ id: 5, name: "Editor", ostheliaId: "role-editor" }]);
    await syncOrganizationCopy(snapshot);

    const set = fake.calls.find((c) => c.method === "set")!.args[0];
    expect(set).toEqual({ ostheliaId: "uuid", name: "Acme", socials: { twitch: "https://twitch.tv/acme" }, ostheliaSyncedAt: expect.any(String) });
    expect(fake.tables("insert")).toEqual([organizationAccess, organizationAccessRoles]);
    expect(inserted()).toEqual([
      [
        { organizationId: 42, userId: "owner", isOwner: true },
        { organizationId: 42, userId: "member", isOwner: false },
      ],
      [{ organizationId: 42, userId: "member", roleId: 5 }],
    ]);
    expect(logos.receiveOrganizationLogos).toHaveBeenCalledWith(42, snapshot);
  });

  it("adds the roles made on other apps", async () => {
    fake.answer([{ id: 42 }], [{ id: 42 }], accounts, [], [], [], [], [{ id: 9, ostheliaId: "role-editor" }]);
    await syncOrganizationCopy(snapshot);
    expect(fake.tables("insert")).toEqual([organizationAccess, organizationRoles, organizationAccessRoles]);
    expect(inserted()[1]).toEqual([{ organizationId: 42, name: "Editor", ostheliaId: "role-editor" }]);
  });

  it("leaves who holds a role alone while roles are still to be sent", async () => {
    fake.answer([{ id: 42 }], [{ id: 42 }], accounts, [], [], [], [{ id: 5, name: "Editor", ostheliaId: null }]);
    await syncOrganizationCopy(snapshot);
    expect(fake.tables("insert")).toEqual([organizationAccess]);
  });

  it("removes nobody while the members are still being sent", async () => {
    fake.answer([{ id: 42, socials: {}, pending: true }], [{ id: 42 }], accounts, [], [], [{ id: 5, name: "Editor", ostheliaId: "role-editor" }]);
    await syncOrganizationCopy(snapshot);
    expect(fake.tables("delete")).not.toContain(organizationRoles);
    expect(fake.calls.filter((c) => c.method === "delete").map((c) => c.args[0])).toEqual([organizationAccessRoles]);
    expect(fake.tables("insert")).toEqual([organizationAccess]);
  });

  it("still mirrors the roles while the members wait for an owner, without touching who holds them", async () => {
    fake.answer([{ id: 42, socials: {}, pending: true }], [{ id: 42 }], [], [], [{ id: 9, ostheliaId: "role-editor" }]);
    await syncOrganizationCopy({ ...snapshot, members: [] });
    expect(fake.tables("insert")).toEqual([organizationRoles]);
    expect(fake.tables("delete")).toEqual([]);
  });

  it("keeps the links too long for Osthelia ID", async () => {
    const long = "https://acme.gg/" + "a".repeat(260);
    fake.answer([{ id: 42, socials: { website: long, discord: "gone" } }], [{ id: 42 }], accounts, [], [], [], [], []);
    await syncOrganizationCopy(snapshot);
    expect(fake.calls.find((c) => c.method === "set")!.args[0]).toEqual(
      expect.objectContaining({ socials: { website: long, twitch: "https://twitch.tv/acme" } }),
    );
  });

  it("ignores an organization GC-Stats doesn't have", async () => {
    fake.answer([]);
    await syncOrganizationCopy(snapshot);
    expect(fake.tables("update")).toEqual([]);
    expect(fake.tables("insert")).toEqual([]);
    expect(logos.receiveOrganizationLogos).not.toHaveBeenCalled();
  });

  it("skips a snapshot older than the one already applied", async () => {
    // The guarded update changes nothing, so it returns no row.
    fake.answer([{ id: 42 }], []);
    await syncOrganizationCopy(snapshot, "2026-12-22T09:00:00.000Z");
    expect(fake.tables("update")).toEqual([organizations]);
    expect(fake.tables("delete")).toEqual([]);
    expect(logos.receiveOrganizationLogos).not.toHaveBeenCalled();
  });
});

describe("createSharedOrganization", () => {
  it("adds a suffix to a slug another app already uses", async () => {
    api.create.mockRejectedValueOnce(new OstheliaError(409, ErrorCode.ORGANIZATION_SLUG_ALREADY_TAKEN)).mockResolvedValueOnce(snapshot);
    await createSharedOrganization({ name: "Acme", slug: "acme" }, null);
    expect(api.create.mock.calls.map(([input]) => input)).toEqual([
      { name: "Acme", slug: "acme" },
      { name: "Acme", slug: "acme-2" },
    ]);
  });
});

describe("linkOrganization", () => {
  const ownerless = { ...snapshot, roles: [], members: [] };

  it("keeps the members here while there is no owner to send them after", async () => {
    // State, roles to send, state, local members.
    fake.answer([{ ostheliaId: "uuid", pending: true }], [], [{ ostheliaId: "uuid", pending: true }], [{ userId: "member", isOwner: false }], [], []);
    api.get.mockResolvedValue(ownerless);
    await linkOrganization(42);
    expect(api.addMember).not.toHaveBeenCalled();
    expect(fake.calls.filter((c) => c.method === "set").map((c) => c.args[0])).not.toContainEqual({ ostheliaLinkPending: false });
  });

  it("saves the new ID before sending the members, so a failure creates no second organization", async () => {
    // State, the locked row, its owner, the update, roles to send, state, members, held roles.
    fake.answer(
      [{ ostheliaId: null }],
      [{ name: "Acme", slug: "acme", socials: {}, ostheliaId: null }],
      [{ userId: "owner" }],
      [],
      [],
      [{ ostheliaId: "uuid", pending: true }],
      [
        { userId: "owner", isOwner: true },
        { userId: "member", isOwner: false },
      ],
      [],
    );
    api.getByLegacyId.mockRejectedValueOnce(new OstheliaError(404, ErrorCode.ORGANIZATION_NOT_FOUND));
    const created = { ...ownerless, members: [{ user_id: "owner", role: "owner", role_ids: [] }] };
    api.create.mockResolvedValueOnce(created);
    api.get.mockResolvedValue(created);
    api.addMember.mockRejectedValueOnce(new OstheliaError(503, ErrorCode.UNKNOWN_ERROR));
    await expect(linkOrganization(42)).rejects.toThrow(OstheliaError);
    expect(fake.calls.filter((c) => c.method === "set").map((c) => c.args[0])).toEqual([{ ostheliaId: "uuid", ostheliaLinkPending: true }]);
  });

  it("creates it without an owner when the owner's account is gone", async () => {
    // State, the locked row, its owners, the update, roles to send, state.
    fake.answer(
      [{ ostheliaId: null }],
      [{ name: "Acme", slug: "acme", socials: {}, ostheliaId: null }],
      [{ userId: "gone" }],
      [],
      [],
      [{ pending: false }],
      [],
    );
    api.getByLegacyId.mockRejectedValueOnce(new OstheliaError(404, ErrorCode.ORGANIZATION_NOT_FOUND));
    api.create.mockRejectedValueOnce(new OstheliaError(404, ErrorCode.USER_NOT_FOUND)).mockResolvedValueOnce(ownerless);
    api.get.mockResolvedValue(ownerless);
    await linkOrganization(42);
    expect(api.create.mock.calls.map(([input]) => input.owner_user_id)).toEqual(["gone", undefined]);
  });

  it("never links again one deleted in Osthelia ID", async () => {
    fake.answer([{ ostheliaId: "uuid", deletedAt: "2026-12-24" }]);
    await expect(linkedOrganizationId(42)).rejects.toThrow(OstheliaError);
    expect(api.create).not.toHaveBeenCalled();
    expect(api.get).not.toHaveBeenCalled();
  });
});

describe("removeSharedOrganization", () => {
  it("removes it by its Osthelia ID", async () => {
    fake.answer([{ ostheliaId: "uuid" }]);
    await removeSharedOrganization(42);
    expect(api.remove).toHaveBeenCalledWith("uuid");
  });

  it("has nothing to do for one Osthelia ID doesn't know", async () => {
    fake.answer([{ ostheliaId: null }]);
    api.getByLegacyId.mockRejectedValueOnce(new OstheliaError(404, ErrorCode.ORGANIZATION_NOT_FOUND));
    await expect(removeSharedOrganization(42)).resolves.toBeUndefined();
    expect(api.remove).not.toHaveBeenCalled();
  });

  it("throws when Osthelia ID can't be reached", async () => {
    fake.answer([{ ostheliaId: "uuid" }]);
    api.remove.mockRejectedValueOnce(new OstheliaError(503, ErrorCode.UNKNOWN_ERROR));
    await expect(removeSharedOrganization(42)).rejects.toThrow(OstheliaError);
  });
});

describe("clearDeletedOrganization", () => {
  it("closes member management and logs it for an admin", async () => {
    fake.answer([{ id: 42, name: "Acme" }]);
    await clearDeletedOrganization("uuid");
    expect(fake.tables("delete")).toEqual([organizationAccessRoles, organizationAccess]);
    expect(fake.calls.find((c) => c.method === "set")!.args[0]).toEqual(expect.objectContaining({ ostheliaDeletedAt: expect.any(String) }));
    expect(logActivity).toHaveBeenCalledWith(
      expect.objectContaining({ subjectId: 42, actorUserId: null, properties: { section: "access", deletedInOsthelia: true } }),
      fake.db,
    );
  });

  it("does nothing for an organization GC-Stats doesn't have", async () => {
    fake.answer([]);
    await clearDeletedOrganization("uuid");
    expect(fake.tables("delete")).toEqual([]);
    expect(logActivity).not.toHaveBeenCalled();
  });
});
