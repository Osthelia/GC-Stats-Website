/**
 * GC-Stats - discord-notifications-client
 *
 * Client of the notifications of Osthelia Hub (separate repo, shared across
 * services). Reached through OSTHELIA_HUB_URL, the in-cluster Service URL: the
 * service has no public ingress.
 * The `type`/`embed`/`container` shapes mirror the Hub's own types, kept in
 * sync by hand since there is no shared package between the two repos.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

const SERVICE_NAME = "gc-stats";

function baseUrl(): string | null {
  // The DISCORD_NOTIFICATIONS_WORKER_* names are still read until every deployment uses the new ones.
  const url = process.env.OSTHELIA_HUB_URL || process.env.DISCORD_NOTIFICATIONS_WORKER_URL;
  return url ? url.replace(/\/$/, "") : null;
}

export interface DiscordButton {
  label: string;
  url: string;
}

export interface DiscordEmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

export interface DiscordEmbed {
  title?: string;
  description?: string;
  url?: string;
  color?: number;
  timestamp?: string;
  authorName?: string;
  authorUrl?: string;
  authorIconUrl?: string;
  thumbnailUrl?: string;
  imageUrl?: string;
  footerText?: string;
  footerIconUrl?: string;
  fields?: DiscordEmbedField[];
}

export interface DiscordThumbnail {
  url: string;
  description?: string;
  spoiler?: boolean;
  size?: "large-responsive" | "large" | "medium-responsive" | "medium" | "small";
}

export interface DiscordCollapsibleItem {
  label: string;
  description?: string;
  expanded?: boolean;
  blocks: DiscordContainerBlock[];
}

export type DiscordContainerBlock =
  | { kind: "text"; content: string }
  | { kind: "section"; texts: string[]; accessory: { thumbnail: DiscordThumbnail } | DiscordButton }
  | { kind: "collapsible"; items: DiscordCollapsibleItem[] }
  | { kind: "images"; urls: string[] }
  | { kind: "separator"; large?: boolean; divider?: boolean }
  | { kind: "buttons"; buttons: DiscordButton[] };

export interface DiscordContainer {
  accentColor?: number;
  spoiler?: boolean;
  blocks: DiscordContainerBlock[];
}

export type DiscordNotificationInput =
  | { discordId: string; type?: "message"; message: string; images?: string[]; button?: DiscordButton }
  | { discordId: string; type: "embed"; embed: DiscordEmbed; button?: DiscordButton }
  | { discordId: string; type: "container"; container: DiscordContainer };

export type DiscordNotificationResult = { ok: true } | { ok: false; error: string };

/** Never throws — a network/API failure comes back as a result, not an exception. */
export async function sendDiscordNotification(input: DiscordNotificationInput): Promise<DiscordNotificationResult> {
  const url = baseUrl();
  const serviceKey = process.env.OSTHELIA_HUB_SERVICE_KEY || process.env.DISCORD_NOTIFICATIONS_WORKER_KEY;
  if (!url || !serviceKey) return { ok: false, error: "not_configured" };

  try {
    const response = await fetch(`${url}/notify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${serviceKey}` },
      body: JSON.stringify({ ...input, service: SERVICE_NAME }),
    });
    const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!response.ok || !body.ok) {
      console.warn("[discord-notifications-client] request failed with status %s", response.status, body.error);
      return { ok: false, error: body.error ?? "request_failed" };
    }
    return { ok: true };
  } catch (error) {
    console.warn("[discord-notifications-client] request threw", error);
    return { ok: false, error: "request_failed" };
  }
}
