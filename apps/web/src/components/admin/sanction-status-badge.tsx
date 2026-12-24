/**
 * GC-Stats - sanction-status-badge
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { useTranslations } from "next-intl";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import type { SanctionStatus } from "@/lib/admin-sanctions";

const VARIANTS: Record<SanctionStatus, "success" | "secondary" | "info"> = {
  active: "success",
  expired: "secondary",
  revoked: "info",
};

export function SanctionStatusBadge({ status }: { status: SanctionStatus }) {
  const t = useTranslations("admin.sanctions");
  return <Badge variant={VARIANTS[status]}>{t(`status.${status}`)}</Badge>;
}
