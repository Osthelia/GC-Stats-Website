/**
 * GC-Stats - forum-message-status-badge
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { useTranslations } from "next-intl";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import type { ForumMessageStatus } from "@/lib/admin-forum-messages";

const VARIANTS: Record<ForumMessageStatus, "success" | "warning" | "destructive"> = {
  visible: "success",
  hidden: "warning",
  deleted: "destructive",
};

export function ForumMessageStatusBadge({ status }: { status: ForumMessageStatus }) {
  const t = useTranslations("admin.forum");
  return <Badge variant={VARIANTS[status]}>{t(`status.${status}`)}</Badge>;
}
