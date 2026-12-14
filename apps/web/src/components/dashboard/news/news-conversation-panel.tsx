/**
 * GC-Stats - news-conversation-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { Chat, type ChatMessage } from "@osthelia/dashboard-ui/components/chat";
import { FormattedDate } from "@/components/formatted-date";
import { postDashboardNewsMessage } from "@/actions/dashboard-news";
import type { DashboardNewsMessage } from "@/lib/dashboard-news-data";
import { useGame } from "@/lib/use-game";

const MESSAGE_MAX_LENGTH = 4000;
const SYSTEM_TYPES = ["submitted", "approved", "changes_requested", "published", "scheduled", "unpublished"] as const;

/** Private conversation attached to one article, never shown on the public site, only to whoever can reach this editor. Also doubles as the review timeline: submit/approve/request-changes/publish each drop a system row here alongside free-text comments. */
export function NewsConversationPanel({
  organizationId,
  newsId,
  messages,
  readOnly = false,
}: {
  organizationId: number | null;
  newsId: number;
  messages: DashboardNewsMessage[];
  /** Admin browsing someone else's article: shows the timeline without the reply box. */
  readOnly?: boolean;
}) {
  const game = useGame();
  const t = useTranslations("dashboard.news.conversation");
  const router = useRouter();

  const chatMessages = messages.flatMap((message): ChatMessage[] => {
    const author = message.authorName ?? t("unknownUser");
    const side = message.isMine ? "end" : "start";
    const meta = <FormattedDate date={message.createdAt} mode="datetime" />;
    if (!(SYSTEM_TYPES as readonly string[]).includes(message.type)) return [{ id: message.id, author, side, meta, body: message.body }];

    const dated = message.type === "published" || message.type === "scheduled";
    const step: ChatMessage = {
      id: message.id,
      author,
      side,
      meta,
      event: true,
      body: (
        <>
          {t(`event.${message.type}`)}
          {dated && (
            <>
              {" "}
              <FormattedDate date={message.body} mode="datetime" />
            </>
          )}
        </>
      ),
    };
    // The note of a change request is a message of its own, under the step.
    if (message.type !== "changes_requested" || !message.body) return [step];
    return [step, { id: `${message.id}-note`, author, side, body: message.body }];
  });

  return (
    <Chat
      messages={chatMessages}
      emptyLabel={t("empty")}
      placeholder={t("placeholder")}
      sendLabel={t("postButton")}
      maxLength={MESSAGE_MAX_LENGTH}
      onSend={
        readOnly
          ? undefined
          : async (body) => {
              const result = await postDashboardNewsMessage(game, organizationId, newsId, body);
              if (!result.ok) return { ok: false, error: t(`error.${result.error}`) };
              router.refresh();
              return { ok: true };
            }
      }
    />
  );
}
