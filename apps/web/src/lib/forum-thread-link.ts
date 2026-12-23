/**
 * GC-Stats - forum-thread-link
 *
 * Resolves the public URL of a forum thread for use in notification links. A
 * "general" thread has its own route; a linked thread (match/news/tournament)
 * is only ever embedded on that subject's page, so this points there instead.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, sql } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { forumMessages, forumThreads, gameTables } from "@gc-stats/db";
import { isGameSlug } from "@gc-stats/db/game";
import { FORUM_MESSAGES_PAGE_SIZE, visibleMessage } from "@/lib/forum-data";

/**
 * Public URL for a thread, for notification links. A "general" thread has
 * its own standalone route; a linked thread (match/news/tournament) is only
 * ever embedded on that subject's own page (see forum-thread-panel.tsx
 * callers), so the notification has to point there instead. Tournament/team
 * slugs are cosmetic only (lib/entity-id.ts), a placeholder works.
 */
export async function resolveForumThreadLink(threadId: number, messageId: number): Promise<string> {
  const [thread] = await db
    .select({ category: forumThreads.category, subjectType: forumThreads.subjectType, subjectId: forumThreads.subjectId, game: forumThreads.game })
    .from(forumThreads)
    .where(eq(forumThreads.id, threadId))
    .limit(1);

  if (!thread) return "/forum";

  // Messages are paginated oldest first: without the page number, the anchor is missing past page 1.
  const [before] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(forumMessages)
    .where(
      and(
        eq(forumMessages.threadId, threadId),
        visibleMessage(),
        sql`${forumMessages.createdAt} < (select created_at from ${forumMessages} where id = ${messageId})`,
      ),
    );
  const page = Math.floor((before?.count ?? 0) / FORUM_MESSAGES_PAGE_SIZE) + 1;
  const anchor = `#message-${messageId}`;
  // Embedded discussions and the standalone thread page use different query parameters.
  const embedded = `${page > 1 ? `?discussionPage=${page}` : ""}${anchor}`;
  const standalone = `/forum/threads/${threadId}${page > 1 ? `?page=${page}` : ""}${anchor}`;
  const game = thread.game;
  if (!isGameSlug(game)) return standalone;

  if (thread.subjectType === "match" && thread.subjectId) return `/${game}/match/${thread.subjectId}${embedded}`;
  if (thread.subjectType === "tournament" && thread.subjectId) return `/${game}/tournaments/${thread.subjectId}/discussion${embedded}`;

  if (thread.subjectType === "news" && thread.subjectId) {
    const { news } = gameTables(game);
    const [article] = await db.select({ slug: news.slug }).from(news).where(eq(news.id, thread.subjectId)).limit(1);
    if (article) return `/${game}/news/${article.slug}${embedded}`;
  }

  return standalone;
}
