/**
 * GC-Stats - change-request-message-thread
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { Chat, type ChatMessage } from "@osthelia/dashboard-ui/components/chat";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { postChangeRequestMessage } from "@/actions/change-requests";
import type { ChangeRequestMessageRow } from "@/lib/change-request-messages";
import { useGame } from "@/lib/use-game";

const MESSAGE_MAX_LENGTH = 2000;
const ERROR_CODES = ["bodyRequired", "bodyTooLong", "notFound", "notAuthorized", "resolved"] as const;

/** Admin side of the discussion with the requester (the public counterpart lives in components/settings). */
export function AdminChangeRequestMessageThread({
  changeRequestId,
  requesterUserId,
  messages,
  canPost,
}: {
  changeRequestId: number;
  requesterUserId: string | null;
  messages: ChangeRequestMessageRow[];
  canPost: boolean;
}) {
  const game = useGame();
  const t = useTranslations("admin.changeRequests.detail.thread");
  const router = useRouter();

  const chatMessages: ChatMessage[] = messages.map((message) => {
    const fromRequester = message.userId !== null && message.userId === requesterUserId;
    return {
      id: message.id,
      author: message.username ?? t("deletedAccount"),
      body: message.body,
      side: fromRequester ? "start" : "end",
      tag: fromRequester ? t("requesterTag") : undefined,
    };
  });

  return (
    <AdminSectionCard title={t("heading")}>
      <Chat
        messages={chatMessages}
        emptyLabel={t("empty")}
        placeholder={t("replyPlaceholder")}
        sendLabel={t("send")}
        maxLength={MESSAGE_MAX_LENGTH}
        readOnlyLabel={t("closed")}
        onSend={
          canPost
            ? async (body) => {
                const result = await postChangeRequestMessage(game, changeRequestId, body);
                if (!result.ok) {
                  const known = (ERROR_CODES as readonly string[]).includes(result.error);
                  return { ok: false, error: known ? t(`errors.${result.error}` as "errors.bodyRequired") : t("error") };
                }
                router.refresh();
                return { ok: true };
              }
            : undefined
        }
      />
    </AdminSectionCard>
  );
}
