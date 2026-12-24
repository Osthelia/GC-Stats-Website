import { beforeEach, describe, expect, it, vi } from "vitest";

const userId = "7d2b3f0e-0000-4000-8000-000000000001";
const mocks = vi.hoisted(() => ({
  verifyAccessToken: vi.fn(),
  byIds: vi.fn(),
  mirrorOstheliaUser: vi.fn(),
  // Results of the queries in order: the users lookup, or the old token lookup.
  rows: [] as unknown[][],
}));
vi.mock("@/lib/osthelia", () => ({ ostheliaServer: { verifyAccessToken: mocks.verifyAccessToken, profiles: { byIds: mocks.byIds } } }));
vi.mock("@/lib/osthelia-user-mirror", () => ({ mirrorOstheliaUser: mocks.mirrorOstheliaUser }));
vi.mock("@gc-stats/db/client", () => {
  const query = { from: () => query, innerJoin: () => query, where: () => query, limit: async () => mocks.rows.shift() ?? [] };
  return { adminDb: { select: () => query } };
});

import { resolveAccessToken } from "./token-resolve";

const jwt = "header.payload.signature";
const bearer = (token: string) => new Request("https://gc-stats.test/api/oauth/userinfo", { headers: { authorization: `Bearer ${token}` } });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("OSTHELIA_ID_API_AUDIENCE", "https://gc-stats.test/api");
  mocks.rows = [];
});

describe("resolveAccessToken with Osthelia ID tokens", () => {
  it("accepts a token for GC-Stats' API with the scopes it was granted", async () => {
    mocks.verifyAccessToken.mockResolvedValue({ sub: userId, scope: "openid profile player unknown_scope" });
    mocks.rows = [[{ id: userId }]];

    expect(await resolveAccessToken(bearer(jwt))).toEqual({ userId, scopes: ["profile", "player"] });
    expect(mocks.verifyAccessToken).toHaveBeenCalledWith(jwt, { audience: "https://gc-stats.test/api" });
    expect(mocks.mirrorOstheliaUser).not.toHaveBeenCalled();
  });

  it("copies a user GC-Stats hasn't seen yet before accepting the token", async () => {
    const profile = { id: userId, organizations: [] };
    mocks.verifyAccessToken.mockResolvedValue({ sub: userId, scope: "profile" });
    mocks.byIds.mockResolvedValue([profile]);

    expect(await resolveAccessToken(bearer(jwt))).toEqual({ userId, scopes: ["profile"] });
    expect(mocks.byIds).toHaveBeenCalledWith([userId]);
    expect(mocks.mirrorOstheliaUser).toHaveBeenCalledWith(profile);
  });

  it("refuses a token for a user Osthelia ID no longer has", async () => {
    mocks.verifyAccessToken.mockResolvedValue({ sub: userId, scope: "profile" });
    mocks.byIds.mockResolvedValue([]);

    expect(await resolveAccessToken(bearer(jwt))).toBeNull();
    expect(mocks.mirrorOstheliaUser).not.toHaveBeenCalled();
  });

  it("refuses a token Osthelia ID didn't sign for GC-Stats", async () => {
    mocks.verifyAccessToken.mockResolvedValue(null);

    expect(await resolveAccessToken(bearer(jwt))).toBeNull();
  });

  it("refuses every Osthelia ID token without a configured audience", async () => {
    vi.stubEnv("OSTHELIA_ID_API_AUDIENCE", "");

    expect(await resolveAccessToken(bearer(jwt))).toBeNull();
    expect(mocks.verifyAccessToken).not.toHaveBeenCalled();
  });
});

describe("resolveAccessToken with GC-Stats' own tokens", () => {
  it("still accepts a valid one, without asking Osthelia ID", async () => {
    mocks.rows = [[{ userId, clientId: 1, scopes: ["player"], expiresAt: new Date(Date.now() + 60_000), revokedAt: null }]];

    expect(await resolveAccessToken(bearer("gcs_at_opaque-token"))).toEqual({ userId, scopes: ["player"] });
    expect(mocks.verifyAccessToken).not.toHaveBeenCalled();
  });

  it("refuses an expired or revoked one, and a request without a bearer token", async () => {
    mocks.rows = [
      [{ userId, clientId: 1, scopes: ["player"], expiresAt: new Date(Date.now() - 1000), revokedAt: null }],
      [{ userId, clientId: 1, scopes: ["player"], expiresAt: new Date(Date.now() + 60_000), revokedAt: new Date() }],
    ];

    expect(await resolveAccessToken(bearer("gcs_at_expired"))).toBeNull();
    expect(await resolveAccessToken(bearer("gcs_at_revoked"))).toBeNull();
    expect(await resolveAccessToken(new Request("https://gc-stats.test/api/oauth/userinfo"))).toBeNull();
  });
});
