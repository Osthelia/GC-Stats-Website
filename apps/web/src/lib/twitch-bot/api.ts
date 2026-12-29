/**
 * GC-Stats - api
 *
 * Twitch calls of the chat bot: its identity, chat messages, the EventSub
 * subscription of a channel and the authorization of a streamer. The bot has its
 * own Twitch application, separate from the one used to sign in to the site.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { getAppAccessToken } from "@/lib/twitch-client";

const HELIX = "https://api.twitch.tv/helix";
const OAUTH = "https://id.twitch.tv/oauth2";
const TIMEOUT_MS = 10_000;
const CHAT_EVENT = "channel.chat.message";

/** Scopes a streamer grants to let the bot in, and the ones the bot account grants once. */
export const CHANNEL_SCOPE = "channel:bot";
export const BOT_ACCOUNT_SCOPES = "user:bot user:read:chat user:write:chat";

const clientId = () => process.env.GCS_TWITCH_BOT_CLIENT_ID;
const clientSecret = () => process.env.GCS_TWITCH_BOT_CLIENT_SECRET;

const siteUrl = () => (process.env.SITE_URL ?? "http://localhost:3100").replace(/\/$/, "");
export const oauthRedirectUri = () => `${siteUrl()}/api/twitch-bot/callback`;
// Twitch only calls public HTTPS URLs, local dev points this at a tunnel.
const eventSubCallback = () => process.env.GCS_TWITCH_EVENTSUB_CALLBACK_URL || `${siteUrl()}/api/twitch-bot/eventsub`;

export function isTwitchBotConfigured(): boolean {
  return !!(clientId() && clientSecret() && process.env.GCS_TWITCH_BOT_LOGIN && process.env.GCS_TWITCH_EVENTSUB_SECRET);
}

async function helix(path: string, init: RequestInit = {}): Promise<Response | null> {
  // Checked here: without them getAppAccessToken would fall back to the site application.
  if (!clientId() || !clientSecret()) return null;
  try {
    // Inside the try: the token request fails too when Twitch is unreachable.
    const token = await getAppAccessToken(clientId(), clientSecret());
    if (!token) return null;
    return await fetch(`${HELIX}${path}`, {
      ...init,
      headers: { "Client-Id": clientId()!, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    console.warn("[twitch-bot] Twitch call failed", error);
    return null;
  }
}

let botId: { login: string; id: string } | null = null;

export async function getBotUserId(): Promise<string | null> {
  const login = process.env.GCS_TWITCH_BOT_LOGIN?.toLowerCase();
  if (!login) return null;
  if (botId?.login === login) return botId.id;
  const response = await helix(`/users?login=${encodeURIComponent(login)}`);
  if (!response?.ok) return null;
  const id = ((await response.json()) as { data?: { id: string }[] }).data?.[0]?.id;
  if (!id) return null;
  botId = { login, id };
  return id;
}

/** Display name of a Twitch user, with its capitals, null when Twitch cannot be asked. */
export async function getDisplayName(userId: string): Promise<string | null> {
  const response = await helix(`/users?id=${encodeURIComponent(userId)}`);
  if (!response?.ok) return null;
  return ((await response.json()) as { data?: { display_name: string }[] }).data?.[0]?.display_name ?? null;
}

export async function sendChatMessage(broadcasterId: string, message: string, options: { replyTo?: string; sourceOnly: boolean }): Promise<boolean> {
  const senderId = await getBotUserId();
  if (!senderId) return false;
  const response = await helix("/chat/messages", {
    method: "POST",
    body: JSON.stringify({
      broadcaster_id: broadcasterId,
      sender_id: senderId,
      message,
      reply_parent_message_id: options.replyTo,
      // Only matters in a shared chat session, and only accepted with an app access token.
      for_source_only: options.sourceOnly,
    }),
  });
  if (!response?.ok) {
    console.warn("[twitch-bot] send message failed for channel %s with status %s", broadcasterId, response?.status ?? "none");
    return false;
  }
  return true;
}

type Subscription = { id: string; type: string; status: string; condition: Record<string, string>; transport: { callback?: string } };

/**
 * Status Twitch reports for the chat subscription of a channel ("enabled" once the webhook
 * is verified), "missing" when Twitch no longer has it, null when Twitch cannot be asked.
 */
export async function getSubscriptionStatus(broadcasterId: string, subscriptionId: string): Promise<string | null> {
  const response = await helix(`/eventsub/subscriptions?user_id=${encodeURIComponent(broadcasterId)}`);
  if (!response?.ok) return null;
  const { data } = (await response.json()) as { data: Subscription[] };
  return data.find((s) => s.id === subscriptionId)?.status ?? "missing";
}

/** Subscribes to the chat of a channel and returns the subscription id, null when Twitch refuses. */
export async function subscribeToChat(broadcasterId: string): Promise<string | null> {
  const userId = await getBotUserId();
  const secret = process.env.GCS_TWITCH_EVENTSUB_SECRET;
  if (!userId || !secret) return null;
  const body = JSON.stringify({
    type: CHAT_EVENT,
    version: "1",
    condition: { broadcaster_user_id: broadcasterId, user_id: userId },
    transport: { method: "webhook", callback: eventSubCallback(), secret },
  });
  const create = () => helix("/eventsub/subscriptions", { method: "POST", body });

  let response = await create();
  // Already subscribed: replace it, the old one may point elsewhere or have failed its verification.
  if (response?.status === 409) {
    const list = await helix(`/eventsub/subscriptions?user_id=${encodeURIComponent(broadcasterId)}`);
    if (!list?.ok) return null;
    const existing = ((await list.json()) as { data: Subscription[] }).data.find(
      (s) => s.type === CHAT_EVENT && s.condition.broadcaster_user_id === broadcasterId && s.condition.user_id === userId,
    );
    if (!existing) return null;
    if (existing.status === "enabled" && existing.transport.callback === eventSubCallback()) return existing.id;
    await unsubscribe(existing.id);
    response = await create();
  }
  if (!response?.ok) {
    // Twitch explains the refusal in the body (missing authorization of the bot or the channel, bad callback).
    const reason = await response?.text().catch(() => "");
    console.warn("[twitch-bot] subscribe failed for channel %s with status %s: %s", broadcasterId, response?.status ?? "none", reason);
    return null;
  }
  return ((await response.json()) as { data?: { id: string }[] }).data?.[0]?.id ?? null;
}

export async function unsubscribe(subscriptionId: string): Promise<boolean> {
  const response = await helix(`/eventsub/subscriptions?id=${encodeURIComponent(subscriptionId)}`, { method: "DELETE" });
  return !!response && (response.ok || response.status === 404);
}

export function authorizeUrl(scope: string, state: string): string {
  const params = new URLSearchParams({ client_id: clientId()!, redirect_uri: oauthRedirectUri(), response_type: "code", scope, state });
  return `${OAUTH}/authorize?${params}`;
}

/** Who authorized and what, from the code of the authorization redirect. The token itself is not kept. */
export async function identifyAuthorization(code: string): Promise<{ userId: string; login: string; scopes: string[] } | null> {
  const body = new URLSearchParams({
    client_id: clientId()!,
    client_secret: clientSecret()!,
    code,
    grant_type: "authorization_code",
    redirect_uri: oauthRedirectUri(),
  });
  const token = await fetch(`${OAUTH}/token`, { method: "POST", body, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!token.ok) return null;
  const { access_token } = (await token.json()) as { access_token?: string };
  if (!access_token) return null;
  const check = await fetch(`${OAUTH}/validate`, { headers: { Authorization: `OAuth ${access_token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!check.ok) return null;
  const data = (await check.json()) as { user_id: string; login: string; scopes: string[] | null };
  return { userId: data.user_id, login: data.login, scopes: data.scopes ?? [] };
}
