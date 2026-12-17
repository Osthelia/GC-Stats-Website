/**
 * GC-Stats - route
 *
 * Webhook Twitch EventSub calls with the chat messages of the channels the bot
 * joined. Every request is signed with GCS_TWITCH_EVENTSUB_SECRET.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { after, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { twitchBotChannels } from "@gc-stats/db";
import { handleChatMessage, type ChatMessageEvent } from "@/lib/twitch-bot/handler";
import { isValidEventSubRequest } from "@/lib/twitch-bot/signature";
import { checkRateLimit } from "@/lib/rate-limit";

const DEDUPE_WINDOW_MS = 10 * 60 * 1000;
const MAX_BODY_BYTES = 64 * 1024;

type EventSubBody = {
  challenge?: string;
  subscription: { id: string; type: string; status: string; condition: { broadcaster_user_id?: string } };
  event?: ChatMessageEvent;
};

/** Body of the request, null past the limit. A chunked request announces no length, so bytes are counted. */
async function readBody(request: Request): Promise<string | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export async function POST(request: Request) {
  const secret = process.env.GCS_TWITCH_EVENTSUB_SECRET;
  if (!secret) return new NextResponse(null, { status: 404 });
  const raw = await readBody(request);
  if (raw === null) return new NextResponse(null, { status: 413 });
  if (!isValidEventSubRequest(request.headers, raw, secret)) return new NextResponse(null, { status: 403 });

  const body = JSON.parse(raw) as EventSubBody;
  const type = request.headers.get("twitch-eventsub-message-type");
  if (type === "webhook_callback_verification") {
    return new NextResponse(body.challenge ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }

  if (type === "revocation") {
    const broadcasterId = body.subscription.condition.broadcaster_user_id;
    if (broadcasterId) {
      await db
        .update(twitchBotChannels)
        .set({ subscriptionId: null, disabledReason: body.subscription.status, updatedAt: new Date() })
        .where(and(eq(twitchBotChannels.broadcasterId, broadcasterId), eq(twitchBotChannels.subscriptionId, body.subscription.id)));
    }
  } else if (type === "notification" && body.subscription.type === "channel.chat.message" && body.event) {
    const event = body.event;
    // Twitch redelivers a message it thinks was lost.
    const messageId = request.headers.get("twitch-eventsub-message-id")!;
    after(async () => {
      try {
        if (await checkRateLimit(`twitch-bot:event:${messageId}`, DEDUPE_WINDOW_MS, 1)) await handleChatMessage(event);
      } catch (error) {
        console.error("[twitch-bot] chat message failed for channel %s", event.broadcaster_user_id, error);
      }
    });
  }
  return new NextResponse(null, { status: 204 });
}
