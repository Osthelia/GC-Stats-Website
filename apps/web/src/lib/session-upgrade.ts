/**
 * GC-Stats - session-upgrade
 *
 * Keeps users signed in across the move to Osthelia ID: a page request that
 * still carries a valid Auth.js login cookie, and no Osthelia ID session,
 * gets an Osthelia ID session for the same user in its place. Only for as
 * long as Osthelia ID allows it.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { eq } from "drizzle-orm";
import { decode } from "next-auth/jwt";
import type { NextRequest, NextResponse } from "next/server";
import { OstheliaError, SESSION_COOKIE } from "@osthelia/auth/server";
import { adminDb as db } from "@gc-stats/db/client";
import { users } from "@gc-stats/db";
import { ostheliaServer } from "@/lib/osthelia";
import { logError } from "@/lib/monitoring/log-error";

// Auth.js names its cookie after whether it was set over https, and splits a large one into `<name>.0`, `<name>.1`...
const OLD_COOKIES = ["__Secure-authjs.session-token", "authjs.session-token"];

type OldCookie = { name: string; parts: string[]; value: string };

function oldCookie(request: NextRequest): OldCookie | null {
  for (const name of OLD_COOKIES) {
    const whole = request.cookies.get(name);
    if (whole) return { name, parts: [name], value: whole.value };
    const chunks = request.cookies
      .getAll()
      .filter((cookie) => cookie.name.startsWith(`${name}.`) && /^\d+$/.test(cookie.name.slice(name.length + 1)))
      .sort((a, b) => Number(a.name.slice(name.length + 1)) - Number(b.name.slice(name.length + 1)));
    if (chunks.length) return { name, parts: chunks.map((chunk) => chunk.name), value: chunks.map((chunk) => chunk.value).join("") };
  }
  return null;
}

/**
 * The user the old cookie signs in, the way Auth.js accepted it: encrypted with AUTH_SECRET, unexpired, for a user
 * GC-Stats still has, and authenticated after the user's sessions were last ended (password, 2FA or email changes,
 * an admin, or Osthelia ID through its webhook).
 */
async function oldCookieUser(cookie: OldCookie, secret: string): Promise<string | null> {
  const token = await decode({ token: cookie.value, secret, salt: cookie.name }).catch(() => null);
  if (!token || typeof token.sub !== "string") return null;
  if (typeof token.exp !== "number" || token.exp * 1000 <= Date.now()) return null;

  const [user] = await db.select({ sessionsInvalidatedAt: users.sessionsInvalidatedAt }).from(users).where(eq(users.id, token.sub)).limit(1);
  if (!user) return null;
  const authAt = typeof token.authAt === "number" ? token.authAt : typeof token.iat === "number" ? token.iat * 1000 : 0;
  const validSince = Math.max(authAt, typeof token.reissuedAt === "number" ? token.reissuedAt : 0);
  const invalidatedAt = user.sessionsInvalidatedAt?.getTime();
  if (invalidatedAt && invalidatedAt > validSince) return null;
  return token.sub;
}

/** What to do with the response of a request that carries an old login cookie. */
export type SessionUpgrade = { redirect: boolean; apply: (response: NextResponse) => NextResponse };

/**
 * For a page request with an old login cookie and no Osthelia ID session. A valid cookie is exchanged: the request is
 * sent again with the new session cookie set. Any other is cleared, and so is a valid one Osthelia ID refuses (outside
 * its window, or a user it doesn't have). When Osthelia ID can't be reached or refuses the key, the cookie stays.
 */
export async function upgradeOldSession(request: NextRequest): Promise<SessionUpgrade | null> {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  if (request.cookies.has(SESSION_COOKIE)) return null;
  const cookie = oldCookie(request);
  // Without the secret no cookie can be checked: a deployment error, so nobody's cookie is thrown away for it.
  const secret = process.env.AUTH_SECRET;
  if (!cookie || !secret) return null;

  const clear = (response: NextResponse) => {
    // Browsers ignore a `__Secure-` cookie set without `Secure`, its removal included.
    const secure = cookie.name.startsWith("__Secure-");
    for (const part of cookie.parts) response.cookies.set(part, "", { expires: new Date(0), path: "/", httpOnly: true, sameSite: "lax", secure });
    return response;
  };
  const userId = await oldCookieUser(cookie, secret);
  if (!userId) return { redirect: false, apply: clear };

  try {
    const { cookie: session } = await ostheliaServer.upgradeSession(userId);
    return {
      redirect: true,
      apply: (response) => {
        response.cookies.set(session.name, session.value, {
          httpOnly: true,
          secure: true,
          sameSite: "lax",
          path: "/",
          expires: new Date(session.expires_at),
        });
        return clear(response);
      },
    };
  } catch (error) {
    // Osthelia ID has no such user, or the window has ended: the cookie is of no further use.
    if (error instanceof OstheliaError && error.status === 404) return { redirect: false, apply: clear };
    // A wrong key or scope is a deployment error: nobody's cookie is thrown away for it.
    if (error instanceof OstheliaError && (error.status === 401 || error.status === 403)) {
      console.error(`Osthelia ID refused the session upgrade (${error.code}): check the service key and its scopes`);
    } else {
      logError("Session upgrade failed, the old login cookie is kept for the next request", error);
    }
    return null;
  }
}
