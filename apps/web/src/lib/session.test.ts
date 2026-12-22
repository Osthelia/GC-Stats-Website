import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile, SessionResponse } from "@osthelia/auth/server";

const mocks = vi.hoisted(() => ({
  headers: vi.fn(),
  getSession: vi.fn(),
  ensureSiteUser: vi.fn(),
  upsertGcStatsUser: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("@/lib/osthelia", () => ({ ostheliaServer: { getSession: mocks.getSession, ensureSiteUser: mocks.ensureSiteUser } }));
vi.mock("@/lib/osthelia-profile", () => ({ upsertGcStatsUser: mocks.upsertGcStatsUser }));

import { getCurrentUserId, getSession, hasSessionCookie } from "./session";

const user: Profile = {
  id: "7d2b3f0e-0000-4000-8000-000000000001",
  email: "alice@example.com",
  email_verified: true,
  name: "Alice",
  username: "alice",
  picture: "https://cdn.example.com/alice.png",
  pronouns: null,
  bio: null,
  socials: [],
  linked_accounts: [],
  organizations: [],
};
const ostheliaSession: SessionResponse = { user, session: { id: "session-1", expires_at: "2027-01-01T00:00:00.000Z" } };
const requestHeaders = new Headers({ cookie: "__Host-osthelia.session_token=abc" });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.headers.mockResolvedValue(requestHeaders);
});

describe("getSession", () => {
  it("maps the Osthelia ID session to the same shape, keyed by the same user ID", async () => {
    mocks.getSession.mockResolvedValue(ostheliaSession);

    expect(await getSession()).toEqual({
      user: { id: user.id, name: "Alice", email: "alice@example.com", image: "https://cdn.example.com/alice.png", username: "alice" },
      expires: "2027-01-01T00:00:00.000Z",
    });
    expect(await getCurrentUserId()).toBe(user.id);
    expect(mocks.getSession).toHaveBeenCalledWith(requestHeaders);
  });

  it("makes sure the site's users row exists before returning the session", async () => {
    mocks.getSession.mockResolvedValue(ostheliaSession);

    await getSession();

    expect(mocks.ensureSiteUser).toHaveBeenCalledWith(ostheliaSession, mocks.upsertGcStatsUser);
  });

  it("is signed out when Osthelia ID has no session", async () => {
    mocks.getSession.mockResolvedValue(null);

    expect(await getSession()).toBeNull();
    expect(await getCurrentUserId()).toBeNull();
    expect(mocks.ensureSiteUser).not.toHaveBeenCalled();
  });
});

describe("hasSessionCookie", () => {
  it("only counts the Osthelia ID cookie as a session cookie", () => {
    expect(hasSessionCookie("__Host-osthelia.session_token=abc")).toBe(true);
    expect(hasSessionCookie("__Secure-authjs.session-token=abc")).toBe(false);
    expect(hasSessionCookie(null)).toBe(false);
  });
});
