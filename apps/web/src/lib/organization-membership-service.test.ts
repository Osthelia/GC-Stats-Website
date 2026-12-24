import { beforeEach, describe, expect, it, vi } from "vitest";

const addMember = vi.hoisted(() => vi.fn());
const syncOrganizationCopy = vi.hoisted(() => vi.fn());
const setMemberRoles = vi.hoisted(() => vi.fn());
vi.mock("@gc-stats/db/client", async () => {
  const { fake } = await import("./fake-db.test-helper");
  return { db: fake.db, adminDb: fake.db };
});
vi.mock("@/lib/osthelia", () => ({ ostheliaServer: { organizations: { addMember, setMemberRoles } } }));
vi.mock("@/lib/organization-access-data", () => ({ isDeletedInOsthelia: async () => false }));
vi.mock("@/lib/osthelia-organizations", () => ({ syncOrganizationCopy, linkedOrganizationId: async () => "uuid-42" }));

import { fake } from "./fake-db.test-helper";
import { autoGrantAccessForMemberRole } from "./organization-membership-service";

const organization = { id: "42", members: [] };

beforeEach(() => {
  vi.clearAllMocks();
  fake.reset();
  addMember.mockResolvedValue(organization);
  setMemberRoles.mockResolvedValue(organization);
});

describe("autoGrantAccessForMemberRole", () => {
  it("adds the linked account as a member in Osthelia ID, then gives the linked role", async () => {
    // Link, person, no local member, member after the refresh, no role held yet, the role's Osthelia ID.
    fake.answer([{ permissionRoleId: 5 }], [{ userId: "user" }], [], [{ isOwner: false }], [], [{ ostheliaId: "role-5" }]);
    await autoGrantAccessForMemberRole("valorant", 42, 9, "editor");
    expect(addMember).toHaveBeenCalledWith("uuid-42", "user", "member");
    expect(syncOrganizationCopy).toHaveBeenCalledWith(organization);
    expect(setMemberRoles).toHaveBeenCalledWith("uuid-42", "user", ["role-5"]);
  });

  it("gives the role to an existing member without calling Osthelia ID", async () => {
    fake.answer([{ permissionRoleId: 5 }], [{ userId: "user" }], [{ isOwner: false }], [], [{ ostheliaId: "role-5" }]);
    await autoGrantAccessForMemberRole("valorant", 42, 9, "editor");
    expect(addMember).not.toHaveBeenCalled();
    expect(setMemberRoles).toHaveBeenCalledWith("uuid-42", "user", ["role-5"]);
  });

  it("never grants anything for a link to the owner sentinel", async () => {
    fake.answer([{ permissionRoleId: null }]);
    await autoGrantAccessForMemberRole("valorant", 42, 9, "president");
    expect(addMember).not.toHaveBeenCalled();
    expect(setMemberRoles).not.toHaveBeenCalled();
  });

  it("leaves owners and members who already hold a role alone", async () => {
    fake.answer([{ permissionRoleId: 5 }], [{ userId: "user" }], [{ isOwner: false }], [{ id: 1 }]);
    await autoGrantAccessForMemberRole("valorant", 42, 9, "editor");
    fake.answer([{ permissionRoleId: 5 }], [{ userId: "owner" }], [{ isOwner: true }]);
    await autoGrantAccessForMemberRole("valorant", 42, 9, "editor");
    expect(setMemberRoles).not.toHaveBeenCalled();
  });

  it("does nothing for a person without an account", async () => {
    fake.answer([{ permissionRoleId: 5 }], [{ userId: null }]);
    await autoGrantAccessForMemberRole("valorant", 42, 9, "editor");
    expect(addMember).not.toHaveBeenCalled();
  });

  it("logs a failure without throwing, so the roster change stays saved", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    fake.answer([{ permissionRoleId: 5 }], [{ userId: "user" }], []);
    addMember.mockRejectedValueOnce(new Error("Osthelia ID is down"));
    await expect(autoGrantAccessForMemberRole("valorant", 42, 9, "editor")).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
    expect(setMemberRoles).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
