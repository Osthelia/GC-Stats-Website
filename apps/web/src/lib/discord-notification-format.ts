/**
 * GC-Stats - discord-notification-format
 *
 * Builds the Discord message containers/embeds for moderation and change
 * request notifications (sanctions, reports, approvals), always attributed
 * to GC Stats.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { eq } from "drizzle-orm";
import type { getTranslations } from "next-intl/server";
import { db } from "@gc-stats/db/client";
import { sanctions, userReports, users, forumMessages, gameTables } from "@gc-stats/db";
import { getCurrentLogoUrls } from "@/lib/admin-logos";
import { resolveForumThreadLink } from "@/lib/forum-thread-link";
import { SANCTION_COLORS, type SanctionType } from "@/lib/sanction-constants";
import type { DiscordCollapsibleItem, DiscordContainer, DiscordContainerBlock, DiscordEmbed, DiscordEmbedField } from "@/lib/discord-notifications-client";
import type { GameSlug } from "@gc-stats/db/game";

type Translator = Awaited<ReturnType<typeof getTranslations>>;

const REPORT_STATUS_COLORS: Record<"resolved" | "dismissed", number> = {
  resolved: 0x57f287,
  dismissed: 0x99aab5,
};

const CHANGE_REQUEST_STATUS_COLORS: Record<"approved" | "rejected" | "partial", number> = {
  approved: 0x57f287,
  rejected: 0xed4245,
  partial: 0xe67e22,
};

/** The notifications service refuses a container holding more than 4000 characters of text. */
const CONTAINER_TEXT_BUDGET = 3400;
/** Items of one collapsible block (the service takes 10), and items shown in all (it takes 40 components in a container). */
const COLLAPSIBLE_MAX_ITEMS = 10;
const CHANGE_REQUEST_MAX_ITEMS = 25;
const EXCERPT_LENGTH = 400;

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** A Discord timestamp: shown in the reader's own timezone and language. */
function discordTime(date: Date, style: "F" | "R"): string {
  return `<t:${Math.floor(date.getTime() / 1000)}:${style}>`;
}

/** Full date and time, then how long ago or from now: "Monday 21 December 2026 12:00 (in 2 days)". */
function discordMoment(date: Date): string {
  return `${discordTime(date, "F")} (${discordTime(date, "R")})`;
}

/** Every field/object shown in a Discord notification is attributed to GC Stats — never a bare, unbranded message. */
const ATTRIBUTION = "GC Stats";

function tHas(t: Translator, key: string): boolean {
  return t.has(key as never);
}

function translate(t: Translator, key: string, values?: Record<string, unknown>): string {
  return t(key as never, values as never);
}

/** Builds the sanction.issued embed, reading the sanction's reason/dates fresh (notify() only stores the type in its own data payload). */
export async function buildSanctionEmbed(t: Translator, sanctionId: number): Promise<{ embed: DiscordEmbed } | null> {
  const [row] = await db
    .select({ type: sanctions.type, reason: sanctions.reason, startsAt: sanctions.startsAt, endsAt: sanctions.endsAt })
    .from(sanctions)
    .where(eq(sanctions.id, sanctionId))
    .limit(1);
  if (!row) return null;

  const type = row.type as SanctionType;
  const fields: DiscordEmbedField[] = [
    { name: translate(t, "admin.sanctions.fieldReason"), value: row.reason.slice(0, 1024) },
    { name: translate(t, "notifications.discordIssuedLabel"), value: discordMoment(row.startsAt) },
  ];
  if (row.endsAt) {
    fields.push({ name: translate(t, "admin.sanctions.columnEndsAt"), value: discordMoment(row.endsAt) });
  }

  return {
    embed: {
      title: translate(t, "notifications.type.sanction.issued.title"),
      description: translate(t, "notifications.type.sanction.issued.body", { sanctionType: translate(t, `admin.sanctions.type.${type}`) }),
      color: SANCTION_COLORS[type],
      authorName: ATTRIBUTION,
      timestamp: row.startsAt.toISOString(),
      fields,
    },
  };
}

/** Builds the report.resolved container, reading the report and what was reported fresh. The reported content sits in a collapsible, closed by default. */
export async function buildReportContainer(
  t: Translator,
  reportId: number,
  status: "resolved" | "dismissed",
  link: string,
  buttonLabel: string,
  baseUrl: string,
): Promise<{ container: DiscordContainer } | null> {
  const [row] = await db
    .select({
      category: userReports.category,
      reason: userReports.reason,
      resolutionNote: userReports.resolutionNote,
      reportedMessageId: userReports.reportedMessageId,
      reportedUserId: userReports.reportedUserId,
    })
    .from(userReports)
    .where(eq(userReports.id, reportId))
    .limit(1);
  if (!row) return null;

  const category = tHas(t, `forum.report.category.${row.category}`) ? translate(t, `forum.report.category.${row.category}`) : row.category;
  const lines = [
    `**${translate(t, "forum.report.categoryLabel")}**\n${category}`,
    `**${translate(t, "forum.report.reasonLabel")}**\n${truncate(row.reason, 500)}`,
  ];
  if (row.resolutionNote) lines.push(`**${translate(t, "admin.reports.noteLabel")}**\n${truncate(row.resolutionNote, 500)}`);

  const blocks: DiscordContainerBlock[] = [
    { kind: "text", content: `**${ATTRIBUTION}**\n${translate(t, "notifications.type.report.resolved.title")}` },
    { kind: "text", content: translate(t, "notifications.type.report.resolved.body", { status: translate(t, `admin.reports.status.${status}`) }) },
    { kind: "separator", divider: true },
    { kind: "text", content: lines.join("\n\n") },
  ];

  const reported = await reportedItem(t, row.reportedMessageId, row.reportedUserId, baseUrl);
  if (reported) {
    blocks.push({ kind: "separator", divider: true }, { kind: "collapsible", items: [reported] });
  }
  blocks.push({ kind: "separator", divider: true }, { kind: "buttons", buttons: [{ label: buttonLabel, url: link }] });

  return { container: { accentColor: REPORT_STATUS_COLORS[status], blocks } };
}

/** What the report was about, as a closed collapsible item. A removed or moderated message is not shown again. */
async function reportedItem(t: Translator, messageId: number | null, userId: string | null, baseUrl: string): Promise<DiscordCollapsibleItem | null> {
  const label = translate(t, "notifications.discordReportedLabel");
  if (messageId !== null) {
    const [message] = await db
      .select({
        threadId: forumMessages.threadId,
        body: forumMessages.body,
        hiddenAt: forumMessages.hiddenAt,
        deletedAt: forumMessages.deletedAt,
        author: users.username,
      })
      .from(forumMessages)
      .leftJoin(users, eq(users.id, forumMessages.userId))
      .where(eq(forumMessages.id, messageId))
      .limit(1);
    if (!message || message.hiddenAt || message.deletedAt) {
      return { label, expanded: false, blocks: [{ kind: "text", content: translate(t, "notifications.discordReportedUnavailable") }] };
    }
    const author = message.author ?? "?";
    const quoted = truncate(message.body, EXCERPT_LENGTH)
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n");
    const path = await resolveForumThreadLink(message.threadId, messageId);
    return {
      label,
      description: truncate(translate(t, "notifications.discordReportedMessage", { author }), 100),
      expanded: false,
      blocks: [
        { kind: "text", content: `**${translate(t, "notifications.discordReportedMessage", { author })}**\n${quoted}` },
        { kind: "buttons", buttons: [{ label: translate(t, "notifications.discordReportedOpen"), url: `${baseUrl}/en${path}` }] },
      ],
    };
  }
  if (userId !== null) {
    const [user] = await db.select({ username: users.username }).from(users).where(eq(users.id, userId)).limit(1);
    if (!user?.username) {
      return { label, expanded: false, blocks: [{ kind: "text", content: translate(t, "notifications.discordReportedUnavailable") }] };
    }
    const description = translate(t, "notifications.discordReportedUser", { username: user.username });
    return {
      label,
      description: truncate(description, 100),
      expanded: false,
      blocks: [
        { kind: "text", content: `**${description}**` },
        {
          kind: "buttons",
          buttons: [{ label: translate(t, "notifications.discordProfileButton"), url: `${baseUrl}/en/user/${encodeURIComponent(user.username)}` }],
        },
      ],
    };
  }
  return null;
}

function fieldLabel(field: string, t: Translator): string {
  if (field.startsWith("socials.")) return translate(t, `suggestEdit.field.${field.slice("socials.".length)}`);
  if (tHas(t, `admin.changeRequests.detail.field.${field}`)) return translate(t, `admin.changeRequests.detail.field.${field}`);
  if (tHas(t, `suggestEdit.field.${field}`)) return translate(t, `suggestEdit.field.${field}`);
  return field;
}

/** Best-effort human rendering of an item's old/new value — full fidelity with the admin panel's rich renderer isn't worth reproducing here. */
function formatFieldValue(value: unknown, t: Translator): string {
  if (value === null || value === undefined) return translate(t, "admin.changeRequests.detail.noValue");
  if (typeof value === "boolean") return translate(t, value ? "admin.changeRequests.detail.yes" : "admin.changeRequests.detail.no");
  if (typeof value === "string") return value.trim().length > 0 ? value : translate(t, "admin.changeRequests.detail.noValue");
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.length > 0 ? value.map(String).join(", ") : translate(t, "admin.changeRequests.detail.noValue");
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== null && v !== undefined && v !== "");
    if (entries.length === 0) return translate(t, "admin.changeRequests.detail.noValue");
    return entries
      .map(([key, v]) => {
        if (key === "role" && typeof v === "string")
          return tHas(t, `suggestEdit.roster.roleOption.${v}`) ? translate(t, `suggestEdit.roster.roleOption.${v}`) : v;
        return String(v);
      })
      .join(", ");
  }
  return String(value);
}

const ITEM_STATUS_ICON: Record<string, string> = { approved: "✅", rejected: "❌", failed: "⚠️" };
const ITEM_STATUS_KEY: Record<string, string> = {
  approved: "admin.changeRequests.detail.itemStatusApproved",
  rejected: "admin.changeRequests.detail.itemStatusRejected",
  failed: "admin.changeRequests.detail.itemStatusFailed",
};

/** One item of the change request, closed by default: the field and its verdict on the header, the values inside. */
function itemEntry(
  item: { field: string; oldValue: unknown; newValue: unknown; status: string; resolutionNote: string | null },
  t: Translator,
): DiscordCollapsibleItem {
  const icon = ITEM_STATUS_ICON[item.status] ?? "•";
  const statusKey = ITEM_STATUS_KEY[item.status];
  const statusLabel = statusKey ? translate(t, statusKey) : item.status;
  const oldText = truncate(formatFieldValue(item.oldValue, t), 150);
  const newText = truncate(formatFieldValue(item.newValue, t), 150);

  let body = `${translate(t, "admin.changeRequests.detail.oldValue")}: ${oldText} → ${translate(t, "admin.changeRequests.detail.newValue")}: ${newText}`;
  if (item.resolutionNote) body += `\n> ${truncate(item.resolutionNote, 200)}`;
  return {
    label: truncate(`${icon} ${fieldLabel(item.field, t)}`, 100),
    description: truncate(statusLabel, 100),
    expanded: false,
    blocks: [{ kind: "text", content: body }],
  };
}

const FORUM_CONTAINER_TYPES = ["forum.reply", "forum.mention", "forum.reaction"] as const;
type ForumContainerType = (typeof FORUM_CONTAINER_TYPES)[number];

export function isForumContainerType(type: string): type is ForumContainerType {
  return (FORUM_CONTAINER_TYPES as readonly string[]).includes(type);
}

/**
 * Builds the reply/mention/reaction container straight from the snapshot
 * taken at notify() time (`sourceExcerpt`/`replyExcerpt`/`emoteName`/`emoteImageUrl`
 * in `notify.ts`'s data payload) — no DB read here, so it still renders the
 * message as it was when the notification fired even if since edited/deleted.
 */
export function buildForumContainer(
  t: Translator,
  type: ForumContainerType,
  data: Record<string, unknown>,
  link: string,
  buttonLabel: string,
): DiscordContainer {
  const title = translate(t, `notifications.type.${type}.title`);
  const blocks: DiscordContainerBlock[] = [
    { kind: "text", content: `**${ATTRIBUTION}**\n${title}` },
    { kind: "separator", divider: true },
  ];

  const sourceExcerpt = typeof data.sourceExcerpt === "string" ? data.sourceExcerpt : null;
  if (sourceExcerpt) {
    const quoted = sourceExcerpt
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n");
    blocks.push({ kind: "text", content: `**${translate(t, "notifications.discordSourceLabel")}**\n${quoted}` });
  }

  if (type === "forum.reaction") {
    const emoteName = typeof data.emoteName === "string" ? data.emoteName : null;
    blocks.push({ kind: "text", content: `**${translate(t, "notifications.discordReactionLabel")}**\n${emoteName ? `:${emoteName}:` : "?"}` });
    const emoteImageUrl = typeof data.emoteImageUrl === "string" ? data.emoteImageUrl : null;
    if (emoteImageUrl) blocks.push({ kind: "images", urls: [emoteImageUrl] });
  } else {
    const replyExcerpt = typeof data.replyExcerpt === "string" ? data.replyExcerpt : null;
    if (replyExcerpt) blocks.push({ kind: "text", content: `**${translate(t, "notifications.discordReplyLabel")}**\n${replyExcerpt}` });
  }

  blocks.push({ kind: "separator", divider: true }, { kind: "buttons", buttons: [{ label: buttonLabel, url: link }] });
  return { blocks };
}

export type ChangeRequestDecision = { recipientId: string; container: DiscordContainer } | null;

/**
 * Builds the change request decision container from the current DB state
 * (never from the event that triggered it) — the debounce in notify.ts may
 * coalesce several item resolutions, so this always reflects every item's
 * latest status, not just the one that last fired.
 */
export async function buildChangeRequestDecisionContainer(
  game: GameSlug,
  t: Translator,
  changeRequestId: number,
  link: string,
  viewButtonLabel: string,
  baseUrl: string,
): Promise<ChangeRequestDecision> {
  const { changeRequests, changeRequestItems, teams, people } = gameTables(game);
  const [request] = await db
    .select({
      subjectType: changeRequests.subjectType,
      subjectId: changeRequests.subjectId,
      requestedBy: changeRequests.requestedBy,
      status: changeRequests.status,
    })
    .from(changeRequests)
    .where(eq(changeRequests.id, changeRequestId))
    .limit(1);
  if (!request?.requestedBy || request.status === "pending") return null;
  const status = request.status as "approved" | "rejected" | "partial";

  const items = await db
    .select({
      field: changeRequestItems.field,
      oldValue: changeRequestItems.oldValue,
      newValue: changeRequestItems.newValue,
      status: changeRequestItems.status,
      resolutionNote: changeRequestItems.resolutionNote,
    })
    .from(changeRequestItems)
    .where(eq(changeRequestItems.changeRequestId, changeRequestId));
  if (items.length === 0) return null;

  // The name and the photo of the team or player, and the page the first button opens.
  let subjectName: string;
  let subjectLabel: string;
  let profileUrl: string | null = null;
  let photo: string | null = null;
  if (request.subjectType === "team") {
    const [team] = await db.select({ name: teams.name }).from(teams).where(eq(teams.id, request.subjectId)).limit(1);
    subjectLabel = translate(t, "admin.changeRequests.subjectTeam");
    subjectName = team?.name ?? translate(t, "admin.changeRequests.unknownSubject", { id: request.subjectId });
    if (team) {
      profileUrl = `${baseUrl}/en/${game}/team/${request.subjectId}`;
      photo = (await getCurrentLogoUrls("team", [request.subjectId], game)).get(request.subjectId) ?? null;
    }
  } else {
    const [person] = await db.select({ handle: people.handle }).from(people).where(eq(people.id, request.subjectId)).limit(1);
    subjectLabel = translate(t, "admin.changeRequests.subjectPerson");
    subjectName = person?.handle ?? translate(t, "admin.changeRequests.unknownSubject", { id: request.subjectId });
    if (person) {
      profileUrl = `${baseUrl}/en/${game}/player/${request.subjectId}`;
      photo = (await getCurrentLogoUrls("person", [request.subjectId])).get(request.subjectId) ?? null;
    }
  }

  const headerTexts = [`**${ATTRIBUTION}**\n${translate(t, `notifications.type.change_request.${status}.title`)}`, `${subjectLabel} · **${subjectName}**`];
  const blocks: DiscordContainerBlock[] = [
    photo?.startsWith("https://")
      ? { kind: "section", texts: headerTexts, accessory: { thumbnail: { url: photo, description: subjectName, size: "medium" } } }
      : { kind: "text", content: headerTexts.join("\n") },
    { kind: "separator", divider: true },
  ];

  // Every item is a closed collapsible. The text shown is capped, the rest is on the page of the request.
  const entries: DiscordCollapsibleItem[] = [];
  let used = headerTexts.join("").length;
  for (const item of items.slice(0, CHANGE_REQUEST_MAX_ITEMS)) {
    const entry = itemEntry(item, t);
    const size =
      entry.label.length + (entry.description?.length ?? 0) + entry.blocks.reduce((sum, block) => sum + (block.kind === "text" ? block.content.length : 0), 0);
    if (used + size > CONTAINER_TEXT_BUDGET) break;
    used += size;
    entries.push(entry);
  }
  for (let index = 0; index < entries.length; index += COLLAPSIBLE_MAX_ITEMS) {
    blocks.push({ kind: "collapsible", items: entries.slice(index, index + COLLAPSIBLE_MAX_ITEMS) });
  }
  if (entries.length < items.length) {
    blocks.push({ kind: "text", content: `-# ${translate(t, "notifications.discordMoreItems", { count: items.length - entries.length })}` });
  }

  const buttons = [{ label: viewButtonLabel, url: link }];
  if (profileUrl) buttons.unshift({ label: translate(t, "notifications.discordProfileButton"), url: profileUrl });
  blocks.push({ kind: "separator", divider: true }, { kind: "buttons", buttons });

  return { recipientId: request.requestedBy, container: { accentColor: CHANGE_REQUEST_STATUS_COLORS[status], blocks } };
}
