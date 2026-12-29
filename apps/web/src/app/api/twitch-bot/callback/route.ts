/**
 * GC-Stats - route
 *
 * Return of the Twitch authorization: registers the channel of the user and
 * subscribes the bot to its chat.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { twitchBotChannels } from "@gc-stats/db";
import { getCurrentUserId } from "@/lib/session";
import { publicGames } from "@/lib/public-games";
import { CHANNEL_SCOPE, getBotUserId, identifyAuthorization, subscribeToChat, getDisplayName } from "@/lib/twitch-bot/api";
import { getLinkedTwitchId } from "@/lib/twitch-bot/channels";
import { TWITCH_STATE_COOKIE } from "@/lib/twitch-bot/oauth-state";
import { routing } from "@/i18n/routing";
import { logError } from "@/lib/monitoring/log-error";

type Outcome = "added" | "botAuthorized" | "denied" | "failed" | "wrongAccount" | "subscribeFailed";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const [state, mode, cookieLocale] = ((await cookies()).get(TWITCH_STATE_COOKIE)?.value ?? "").split(".");
  const locale = cookieLocale || routing.defaultLocale;
  const done = (outcome: Outcome) => {
    const response = NextResponse.redirect(new URL(`/${locale}/dashboard/twitch?connect=${outcome}`, process.env.SITE_URL ?? request.url));
    response.cookies.delete({ name: TWITCH_STATE_COOKIE, path: "/api/twitch-bot" });
    return response;
  };

  const userId = await getCurrentUserId();
  if (!userId || !state || params.get("state") !== state) return done("failed");
  const code = params.get("code");
  if (!code) return done("denied");

  try {
    const identity = await identifyAuthorization(code);
    if (!identity) return done("failed");
    // Authorizing with the bot account proves control of it, the grant is remembered by Twitch.
    if (mode === "bot") return done(identity.userId === (await getBotUserId()) ? "botAuthorized" : "wrongAccount");

    // A user only adds the bot to the channel of the Twitch account linked to them.
    if (identity.userId !== (await getLinkedTwitchId(userId))) return done("wrongAccount");
    if (!identity.scopes.includes(CHANNEL_SCOPE)) return done("denied");

    const broadcasterName = await getDisplayName(identity.userId);
    await db
      .insert(twitchBotChannels)
      .values({ broadcasterId: identity.userId, broadcasterName, broadcasterLogin: identity.login, userId, locale, game: publicGames()[0] ?? null })
      .onConflictDoUpdate({
        target: twitchBotChannels.broadcasterId,
        set: { broadcasterLogin: identity.login, ...(broadcasterName ? { broadcasterName } : {}), userId, disabledReason: null, updatedAt: new Date() },
      });

    const subscriptionId = await subscribeToChat(identity.userId);
    await db.update(twitchBotChannels).set({ subscriptionId }).where(eq(twitchBotChannels.broadcasterId, identity.userId));
    return done(subscriptionId ? "added" : "subscribeFailed");
  } catch (error) {
    logError("[twitch-bot] authorization failed", error);
    return done("failed");
  }
}
