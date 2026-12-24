import { beforeEach, describe, expect, it, vi } from "vitest";
import { encode } from "next-auth/jwt";
import { NextRequest, NextResponse } from "next/server";
import { ErrorCode, OstheliaError } from "@osthelia/auth/server";

const secret = "test-only-auth-secret-0123456789abcdef";
const userId = "7d2b3f0e-0000-4000-8000-000000000001";
const mocks = vi.hoisted(() => ({ upgradeSession: vi.fn(), rows: [] as { sessionsInvalidatedAt: Date | null }[] }));
vi.mock("@/lib/osthelia", () => ({ ostheliaServer: { upgradeSession: mocks.upgradeSession } }));
vi.mock("@gc-stats/db/client", () => {
  const query = { from: () => query, where: () => query, limit: async () => mocks.rows };
  return { adminDb: { select: () => query } };
});

import { upgradeOldSession } from "./session-upgrade";

const OLD = "__Secure-authjs.session-token";
const now = Date.now();
const newSession = { cookie: { name: "__Host-osthelia.session_token", value: "token.signature", expires_at: "2027-01-01T00:00:00.000Z" } };

async function oldCookie(claims: Record<string, unknown> = {}, options: { secret?: string; maxAge?: number; salt?: string } = {}) {
  return encode({
    token: { sub: userId, authAt: now - 60_000, ...claims },
    secret: options.secret ?? secret,
    salt: options.salt ?? OLD,
    maxAge: options.maxAge ?? 30 * 24 * 60 * 60,
  });
}

function request(cookies: Record<string, string>, method = "GET") {
  const cookie = Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
  return new NextRequest("https://gc-stats.test/en/valorant", { method, headers: { cookie } });
}

async function outcome(req: NextRequest) {
  const upgrade = await upgradeOldSession(req);
  if (!upgrade) return null;
  const response = upgrade.apply(upgrade.redirect ? NextResponse.redirect(req.nextUrl, 307) : NextResponse.next());
  return { redirect: upgrade.redirect, setCookie: response.headers.getSetCookie() };
}

const cleared = (setCookie: string[], name: string) =>
  setCookie.some((line) => line.startsWith(`${name}=;`) && /Expires=Thu, 01 Jan 1970/i.test(line) && /; Secure/i.test(line) === name.startsWith("__Secure-"));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("AUTH_SECRET", secret);
  mocks.rows = [{ sessionsInvalidatedAt: null }];
  mocks.upgradeSession.mockResolvedValue(newSession);
});

describe("upgradeOldSession", () => {
  it("exchanges a valid old cookie for an Osthelia ID session and clears the old one", async () => {
    const result = await outcome(request({ [OLD]: await oldCookie() }));

    expect(mocks.upgradeSession).toHaveBeenCalledWith(userId);
    expect(result?.redirect).toBe(true);
    const set = result!.setCookie.find((line) => line.startsWith("__Host-osthelia.session_token="));
    expect(set).toContain("token.signature");
    expect(set).toMatch(/HttpOnly/i);
    expect(set).toMatch(/Secure/i);
    expect(set).toMatch(/SameSite=lax/i);
    expect(set).toMatch(/Path=\//);
    expect(cleared(result!.setCookie, OLD)).toBe(true);
  });

  it("clears a cookie set over http without Secure, which http would refuse", async () => {
    const name = "authjs.session-token";
    const result = await outcome(request({ [name]: await oldCookie({}, { salt: name }) }));

    expect(cleared(result!.setCookie, name)).toBe(true);
  });

  it("reads a cookie Auth.js split into chunks", async () => {
    const value = await oldCookie();
    const half = Math.ceil(value.length / 2);
    const result = await outcome(request({ [`${OLD}.1`]: value.slice(half), [`${OLD}.0`]: value.slice(0, half) }));

    expect(result?.redirect).toBe(true);
    expect(cleared(result!.setCookie, `${OLD}.0`) && cleared(result!.setCookie, `${OLD}.1`)).toBe(true);
  });

  it.each([
    ["expired", () => oldCookie({}, { maxAge: -60 })],
    ["forged with another secret", () => oldCookie({}, { secret: "someone-elses-secret-0123456789abcdef" })],
    ["made for another cookie name", () => oldCookie({}, { salt: "authjs.session-token" })],
    ["not a token at all", async () => "garbage"],
    ["without a user", () => oldCookie({ sub: undefined })],
  ])("clears an old cookie that is %s, without asking Osthelia ID", async (_, make) => {
    const result = await outcome(request({ [OLD]: await make() }));

    expect(result?.redirect).toBe(false);
    expect(cleared(result!.setCookie, OLD)).toBe(true);
    expect(mocks.upgradeSession).not.toHaveBeenCalled();
  });

  it("clears an old cookie from before the user's sessions were ended", async () => {
    mocks.rows = [{ sessionsInvalidatedAt: new Date(now - 1000) }];
    const result = await outcome(request({ [OLD]: await oldCookie({ authAt: now - 60_000 }) }));

    expect(result?.redirect).toBe(false);
    expect(mocks.upgradeSession).not.toHaveBeenCalled();
  });

  it("accepts a cookie reissued after the sessions were ended, and falls back to iat without authAt", async () => {
    mocks.rows = [{ sessionsInvalidatedAt: new Date(now - 30_000) }];
    expect((await outcome(request({ [OLD]: await oldCookie({ reissuedAt: now - 1000 }) })))?.redirect).toBe(true);
    // encode() sets iat to now, after the invalidation.
    expect((await outcome(request({ [OLD]: await oldCookie({ authAt: undefined }) })))?.redirect).toBe(true);
  });

  it("clears the cookie of a user GC-Stats no longer has", async () => {
    mocks.rows = [];
    const result = await outcome(request({ [OLD]: await oldCookie() }));

    expect(result?.redirect).toBe(false);
    expect(mocks.upgradeSession).not.toHaveBeenCalled();
  });

  it("clears the cookie when Osthelia ID has no such user or the window has ended", async () => {
    mocks.upgradeSession.mockRejectedValue(new OstheliaError(404, ErrorCode.NOT_FOUND));
    const result = await outcome(request({ [OLD]: await oldCookie() }));

    expect(result?.redirect).toBe(false);
    expect(cleared(result!.setCookie, OLD)).toBe(true);
  });

  it.each([
    ["unreachable", new TypeError("fetch failed")],
    ["refusing the key", new OstheliaError(401, ErrorCode.INVALID_SERVICE_KEY)],
    ["failing", new OstheliaError(500, ErrorCode.UNKNOWN_ERROR)],
  ])("keeps the cookie for the next request while Osthelia ID is %s", async (_, error) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.upgradeSession.mockRejectedValue(error);

    expect(await outcome(request({ [OLD]: await oldCookie() }))).toBeNull();
  });

  it("does nothing with an Osthelia ID session, without an old cookie, or for anything but page loads", async () => {
    const cookie = await oldCookie();
    expect(await outcome(request({ [OLD]: cookie, "__Host-osthelia.session_token": "abc" }))).toBeNull();
    expect(await outcome(request({ theme: "dark" }))).toBeNull();
    expect(await outcome(request({ [OLD]: cookie }, "POST"))).toBeNull();
    expect(mocks.upgradeSession).not.toHaveBeenCalled();
  });

  it("keeps the cookie without AUTH_SECRET", async () => {
    const cookie = await oldCookie();
    vi.stubEnv("AUTH_SECRET", "");

    expect(await outcome(request({ [OLD]: cookie }))).toBeNull();
    expect(mocks.upgradeSession).not.toHaveBeenCalled();
  });
});
