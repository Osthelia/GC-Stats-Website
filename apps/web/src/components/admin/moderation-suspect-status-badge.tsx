/**
 * GC-Stats - moderation-suspect-status-badge
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { useTranslations } from "next-intl";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import type { ModerationSuspectStatus } from "@/lib/admin-moderation-suspects";

const VARIANTS: Record<ModerationSuspectStatus, "warning" | "destructive" | "secondary"> = {
  pending: "warning",
  actioned: "destructive",
  dismissed: "secondary",
};

export function ModerationSuspectStatusBadge({ status }: { status: ModerationSuspectStatus }) {
  const t = useTranslations("admin.moderation");
  return <Badge variant={VARIANTS[status]}>{t(`status.${status}`)}</Badge>;
}
