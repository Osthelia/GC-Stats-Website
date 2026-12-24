/**
 * GC-Stats - route
 *
 * Sends the user to Twitch to let the bot in their channel, or with
 * ?mode=bot to grant the chat scopes of the bot account (done once).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/session";
import { authorizeUrl, BOT_ACCOUNT_SCOPES, CHANNEL_SCOPE, isTwitchBotConfigured } from "@/lib/twitch-bot/api";
import { TWITCH_STATE_COOKIE } from "@/lib/twitch-bot/oauth-state";
import { routing } from "@/i18n/routing";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const requested = params.get("locale") ?? "";
  const locale = (routing.locales as readonly string[]).includes(requested) ? requested : routing.defaultLocale;
  const site = process.env.SITE_URL ?? request.url;
  if (!(await getCurrentUserId())) return NextResponse.redirect(new URL(`/${locale}/login`, site));
  if (!isTwitchBotConfigured()) return NextResponse.redirect(new URL(`/${locale}/dashboard/twitch?connect=unavailable`, site));

  const mode = params.get("mode") === "bot" ? "bot" : "channel";
  const state = crypto.randomBytes(16).toString("hex");
  const response = NextResponse.redirect(authorizeUrl(mode === "bot" ? BOT_ACCOUNT_SCOPES : CHANNEL_SCOPE, state));
  response.cookies.set(TWITCH_STATE_COOKIE, `${state}.${mode}.${locale}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/twitch-bot",
    maxAge: 600,
  });
  return response;
}
