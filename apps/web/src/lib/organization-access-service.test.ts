import { beforeEach, describe, expect, it, vi } from "vitest";

const logActivity = vi.hoisted(() => vi.fn());
const syncOrganizationCopy = vi.hoisted(() => vi.fn());
const members = vi.hoisted(() => ({ addMember: vi.fn(), updateMemberRole: vi.fn(), removeMember: vi.fn(), setMemberRoles: vi.fn() }));
vi.mock("@gc-stats/db/client", async () => ({ db: (await import("./fake-db.test-helper")).fake.db }));
vi.mock("@/lib/activity-log", () => ({ logActivity }));
vi.mock("@/lib/osthelia", () => ({ ostheliaServer: { organizations: members } }));
vi.mock("@/lib/organization-access-data", () => ({ isDeletedInOsthelia: async () => false }));
vi.mock("@/lib/osthelia-organizations", () => ({ syncOrganizationCopy, linkedOrganizationId: async () => "uuid-42" }));

import { ErrorCode, OstheliaError } from "@osthelia/auth/server";
import { fake } from "./fake-db.test-helper";
import { addOrganizationAccessEntry, removeOrganizationAccessEntry, updateOrganizationAccessRolesEntry } from "./organization-access-service";

const organization = {
  id: "42",
  legacy_id: null,
  slug: "acme",
  name: "Acme",
  logo: null,
  logo_light: null,
  roles: [],
  socials: [],
  members: [],
};
const refused = (code: ErrorCode) => new OstheliaError(409, code);

beforeEach(() => {
  vi.clearAllMocks();
  fake.reset();
  for (const call of Object.values(members)) call.mockResolvedValue(organization);
});

describe("addOrganizationAccessEntry", () => {
  it("adds the member and their roles in Osthelia ID, refreshing the copy from each answer", async () => {
    // Roles check, user lookup, existing access lookup, the roles' Osthelia IDs.
    fake.answer([{ id: 1 }], [{ id: "user" }], [], [{ ostheliaId: "role-1" }]);
    await expect(addOrganizationAccessEntry(42, "user", { isOwner: false, roleIds: [1] }, false, "actor")).resolves.toEqual({ ok: true });
    expect(members.addMember).toHaveBeenCalledWith("uuid-42", "user", "member");
    expect(syncOrganizationCopy).toHaveBeenCalledWith(organization);
    expect(members.setMemberRoles).toHaveBeenCalledWith("uuid-42", "user", ["role-1"]);
  });

  it("adds an owner as owner, with no roles", async () => {
    fake.answer([{ id: "user" }], []);
    await addOrganizationAccessEntry(42, "user", { isOwner: true, roleIds: [] }, true, "actor");
    expect(members.addMember).toHaveBeenCalledWith("uuid-42", "user", "owner");
    expect(fake.tables("insert")).toEqual([]);
  });

  it("lets only an owner add an owner", async () => {
    await expect(addOrganizationAccessEntry(42, "user", { isOwner: true, roleIds: [] }, false, "actor")).resolves.toEqual({
      ok: false,
      fieldErrors: { role: "ownerOnly" },
    });
    expect(members.addMember).not.toHaveBeenCalled();
  });

  it("answers alreadyHasAccess when Osthelia ID has the member already", async () => {
    fake.answer([{ id: 1 }], [{ id: "user" }], []);
    members.addMember.mockRejectedValueOnce(refused(ErrorCode.USER_IS_ALREADY_A_MEMBER_OF_THIS_ORGANIZATION));
    await expect(addOrganizationAccessEntry(42, "user", { isOwner: false, roleIds: [1] }, false, "actor")).resolves.toEqual({
      ok: false,
      fieldErrors: { user: "alreadyHasAccess" },
    });
    expect(syncOrganizationCopy).not.toHaveBeenCalled();
    expect(fake.tables("insert")).toEqual([]);
  });

  it("throws errors it can't explain, so nothing is written here", async () => {
    fake.answer([{ id: 1 }], [{ id: "user" }], []);
    members.addMember.mockRejectedValueOnce(new OstheliaError(503, ErrorCode.UNKNOWN_ERROR));
    await expect(addOrganizationAccessEntry(42, "user", { isOwner: false, roleIds: [1] }, false, "actor")).rejects.toThrow(OstheliaError);
    expect(syncOrganizationCopy).not.toHaveBeenCalled();
  });
});

describe("addOrganizationAccessEntry, when it can't finish", () => {
  it("asks for an owner first on an organization without members", async () => {
    fake.answer([{ id: 1 }], [{ id: "user" }], []);
    members.addMember.mockRejectedValueOnce(refused(ErrorCode.ORGANIZATION_OWNERSHIP_REQUIRED));
    await expect(addOrganizationAccessEntry(42, "user", { isOwner: false, roleIds: [1] }, false, "actor")).resolves.toEqual({
      ok: false,
      fieldErrors: { user: "ownerRequired" },
    });
  });

  it("removes the member again when the roles are refused", async () => {
    fake.answer([{ id: 1 }], [{ id: "user" }], [], [{ ostheliaId: "role-1" }]);
    members.setMemberRoles.mockRejectedValueOnce(refused(ErrorCode.ROLE_NOT_FOUND));
    await expect(addOrganizationAccessEntry(42, "user", { isOwner: false, roleIds: [1] }, false, "actor")).resolves.toEqual({
      ok: false,
      fieldErrors: { role: "invalidRole" },
    });
    expect(members.removeMember).toHaveBeenCalledWith("uuid-42", "user");
    expect(logActivity).not.toHaveBeenCalled();
  });

  it("logs the member it couldn't remove again", async () => {
    fake.answer([{ id: 1 }], [{ id: "user" }], [], [{ ostheliaId: "role-1" }]);
    members.setMemberRoles.mockRejectedValueOnce(new OstheliaError(503, ErrorCode.UNKNOWN_ERROR));
    members.removeMember.mockRejectedValueOnce(new OstheliaError(503, ErrorCode.UNKNOWN_ERROR));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    await expect(addOrganizationAccessEntry(42, "user", { isOwner: false, roleIds: [1] }, false, "actor")).rejects.toThrow(OstheliaError);
    expect(logActivity).toHaveBeenCalledOnce();
  });
});

describe("updateOrganizationAccessRolesEntry", () => {
  it("keeps the roles here while the member waits for an owner", async () => {
    fake.answer([{ id: 1 }], [{ id: 7, userId: "member", isOwner: false }], [{ ostheliaId: "role-1" }], [{ pending: true }]);
    members.setMemberRoles.mockRejectedValueOnce(refused(ErrorCode.MEMBER_NOT_FOUND));
    await expect(updateOrganizationAccessRolesEntry(42, 7, { isOwner: false, roleIds: [1] }, false, true, "actor")).resolves.toEqual({ ok: true });
    expect(fake.tables("insert")).toHaveLength(1);
  });

  it("adds a waiting member as the first owner", async () => {
    fake.answer([{ id: 7, userId: "member", isOwner: false }], [{ pending: true }]);
    members.updateMemberRole.mockRejectedValueOnce(refused(ErrorCode.MEMBER_NOT_FOUND));
    await expect(updateOrganizationAccessRolesEntry(42, 7, { isOwner: true, roleIds: [] }, true, true, "actor")).resolves.toEqual({ ok: true });
    expect(members.addMember).toHaveBeenCalledWith("uuid-42", "member", "owner");
  });

  it("only replaces the roles when ownership doesn't change", async () => {
    fake.answer([{ id: 1 }, { id: 2 }], [{ id: 7, userId: "member", isOwner: false }], [{ ostheliaId: "role-1" }, { ostheliaId: "role-2" }]);
    await expect(updateOrganizationAccessRolesEntry(42, 7, { isOwner: false, roleIds: [1, 2] }, false, true, "actor")).resolves.toEqual({ ok: true });
    expect(members.updateMemberRole).not.toHaveBeenCalled();
    expect(members.setMemberRoles).toHaveBeenCalledWith("uuid-42", "member", ["role-1", "role-2"]);
  });

  it("makes a member owner in Osthelia ID first", async () => {
    fake.answer([{ id: 7, userId: "member", isOwner: false }]);
    await updateOrganizationAccessRolesEntry(42, 7, { isOwner: true, roleIds: [] }, true, true, "actor");
    expect(members.updateMemberRole).toHaveBeenCalledWith("uuid-42", "member", "owner");
    expect(syncOrganizationCopy).toHaveBeenCalledWith(organization);
    expect(fake.tables("insert")).toEqual([]);
  });

  it("answers lastOwner when Osthelia ID keeps the last owner", async () => {
    fake.answer([{ id: 1 }], [{ id: 7, userId: "owner", isOwner: true }]);
    members.updateMemberRole.mockRejectedValueOnce(refused(ErrorCode.ORGANIZATION_OWNERSHIP_REQUIRED));
    await expect(updateOrganizationAccessRolesEntry(42, 7, { isOwner: false, roleIds: [1] }, true, true, "actor")).resolves.toEqual({
      ok: false,
      fieldErrors: { role: "lastOwner" },
    });
    expect(fake.tables("delete")).toEqual([]);
  });

  it("keeps a non-owner away from an owner's access", async () => {
    fake.answer([{ id: 1 }], [{ id: 7, userId: "owner", isOwner: true }]);
    await expect(updateOrganizationAccessRolesEntry(42, 7, { isOwner: false, roleIds: [1] }, false, true, "actor")).resolves.toEqual({
      ok: false,
      fieldErrors: { role: "ownerOnly" },
    });
    expect(members.updateMemberRole).not.toHaveBeenCalled();
  });
});

describe("removeOrganizationAccessEntry", () => {
  it("removes the member in Osthelia ID and refreshes the copy, which drops their roles", async () => {
    fake.answer([{ id: 7, userId: "member", isOwner: false }]);
    await expect(removeOrganizationAccessEntry(42, 7, false, true, "actor")).resolves.toEqual({ ok: true });
    expect(members.removeMember).toHaveBeenCalledWith("uuid-42", "member");
    expect(syncOrganizationCopy).toHaveBeenCalledWith(organization);
    expect(logActivity).toHaveBeenCalledOnce();
  });

  it("answers lastOwner for the last owner", async () => {
    fake.answer([{ id: 7, userId: "owner", isOwner: true }]);
    members.removeMember.mockRejectedValueOnce(refused(ErrorCode.ORGANIZATION_OWNERSHIP_REQUIRED));
    await expect(removeOrganizationAccessEntry(42, 7, true, false, "actor")).resolves.toEqual({ ok: false, error: "lastOwner" });
    expect(syncOrganizationCopy).not.toHaveBeenCalled();
  });

  it("keeps a non-owner from removing an owner", async () => {
    fake.answer([{ id: 7, userId: "owner", isOwner: true }]);
    await expect(removeOrganizationAccessEntry(42, 7, false, true, "actor")).resolves.toEqual({ ok: false, error: "ownerOnly" });
    expect(members.removeMember).not.toHaveBeenCalled();
  });
});
