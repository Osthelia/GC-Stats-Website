import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile } from "@osthelia/auth/server";

const calls = vi.hoisted(() => ({ set: vi.fn(), where: vi.fn(), values: vi.fn(), conflict: vi.fn(), existing: vi.fn() }));
vi.mock("@gc-stats/db/client", () => ({
  db: {
    update: () => ({ set: (values: unknown) => (calls.set(values), { where: (condition: unknown) => calls.where(condition) }) }),
    insert: () => ({
      values: (values: unknown) => (calls.values(values), { onConflictDoUpdate: (config: unknown) => calls.conflict(config) }),
    }),
    select: () => ({ from: () => ({ where: () => ({ limit: () => calls.existing() }) }) }),
  },
}));

import { profileCopy, updateProfileCopy, upsertGcStatsUser } from "./osthelia-profile";

const profile: Profile = {
  id: "7d2b3f0e-0000-4000-8000-000000000001",
  email: "alice@example.com",
  email_verified: true,
  name: "Alice",
  username: "alice",
  picture: "https://cdn.example.com/alice.png",
  pronouns: "she/her",
  bio: "Hello",
  socials: [
    { platform: "twitch", handle: "https://twitch.tv/alice" },
    { platform: "twitter", handle: "https://x.com/alice" },
  ],
  linked_accounts: [],
  organizations: [],
};

beforeEach(() => vi.clearAllMocks());

describe("profileCopy", () => {
  it("maps the shared profile onto the users columns", () => {
    expect(profileCopy(profile)).toEqual({
      name: "Alice",
      username: "alice",
      email: "alice@example.com",
      image: "https://cdn.example.com/alice.png",
      pronouns: "she/her",
      bio: "Hello",
      socials: { twitch: "https://twitch.tv/alice", twitter: "https://x.com/alice" },
    });
  });

  it("keeps empty fields empty", () => {
    expect(profileCopy({ ...profile, username: null, picture: null, pronouns: null, bio: null, socials: [] })).toEqual({
      name: "Alice",
      username: null,
      email: "alice@example.com",
      image: null,
      pronouns: null,
      bio: null,
      socials: {},
    });
  });

  it("never touches the columns that belong to the site", () => {
    expect(Object.keys(profileCopy(profile)).sort()).toEqual(["bio", "email", "image", "name", "pronouns", "socials", "username"]);
  });
});

describe("updateProfileCopy", () => {
  it("updates only the copy columns of that user", async () => {
    await updateProfileCopy(profile);
    expect(calls.set).toHaveBeenCalledWith(profileCopy(profile));
    expect(calls.where).toHaveBeenCalledOnce();
  });
});

describe("upsertGcStatsUser", () => {
  it("creates the row with the ID and the copy, and refreshes the copy on conflict", async () => {
    await upsertGcStatsUser(profile);
    expect(calls.values).toHaveBeenCalledWith({ id: profile.id, ...profileCopy(profile) });
    expect(calls.conflict).toHaveBeenCalledWith(expect.objectContaining({ set: profileCopy(profile) }));
  });

  it("only rewrites the row when the copy changed", async () => {
    await upsertGcStatsUser(profile);
    const [config] = calls.conflict.mock.lastCall as [{ setWhere?: unknown }];
    const { setWhere } = config;
    expect(setWhere).toBeDefined();
  });

  const usernameTaken = Object.assign(new Error("insert failed"), {
    cause: Object.assign(new Error("duplicate key"), { code: "23505", constraint: "users_username_unique" }),
  });

  it("logs and goes on when a refresh clashes with a username still held by another row", async () => {
    calls.conflict.mockRejectedValueOnce(usernameTaken);
    calls.existing.mockResolvedValueOnce([{ id: profile.id }]);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(upsertGcStatsUser(profile)).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledOnce();
  });

  it("still fails when the clash happens while creating the row", async () => {
    calls.conflict.mockRejectedValueOnce(usernameTaken);
    calls.existing.mockResolvedValueOnce([]);

    await expect(upsertGcStatsUser(profile)).rejects.toBe(usernameTaken);
  });

  const emailTaken = Object.assign(new Error("insert failed"), {
    cause: Object.assign(new Error("duplicate key"), { code: "23505", constraint: "users_email_unique" }),
  });

  it("logs and goes on when a refresh clashes with an email still held by another row", async () => {
    calls.conflict.mockRejectedValueOnce(emailTaken);
    calls.existing.mockResolvedValueOnce([{ id: profile.id }]);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(upsertGcStatsUser(profile)).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledOnce();
  });

  it("still fails when an email clash happens while creating the row", async () => {
    calls.conflict.mockRejectedValueOnce(emailTaken);
    calls.existing.mockResolvedValueOnce([]);

    await expect(upsertGcStatsUser(profile)).rejects.toBe(emailTaken);
  });

  it("still fails on any other error", async () => {
    const down = new Error("db down");
    calls.conflict.mockRejectedValueOnce(down);

    await expect(upsertGcStatsUser(profile)).rejects.toBe(down);
    expect(calls.existing).not.toHaveBeenCalled();
  });
});
