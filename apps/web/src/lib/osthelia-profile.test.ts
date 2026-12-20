import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile } from "@osthelia/auth/server";

const calls = vi.hoisted(() => ({ set: vi.fn(), where: vi.fn(), values: vi.fn(), conflict: vi.fn() }));
vi.mock("@gc-stats/db/client", () => ({
  db: {
    update: () => ({ set: (values: unknown) => (calls.set(values), { where: (condition: unknown) => calls.where(condition) }) }),
    insert: () => ({
      values: (values: unknown) => (calls.values(values), { onConflictDoUpdate: (config: unknown) => calls.conflict(config) }),
    }),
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
      image: null,
      pronouns: null,
      bio: null,
      socials: {},
    });
  });

  it("never touches the columns that belong to the site", () => {
    expect(Object.keys(profileCopy(profile)).sort()).toEqual(["bio", "image", "name", "pronouns", "socials", "username"]);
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
});
