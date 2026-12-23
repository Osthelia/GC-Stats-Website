/**
 * GC-Stats - report-status-badge
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { useTranslations } from "next-intl";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import type { ReportStatus } from "@/lib/admin-reports";

const VARIANTS: Record<ReportStatus, "warning" | "success" | "secondary"> = {
  pending: "warning",
  resolved: "success",
  dismissed: "secondary",
};

export function ReportStatusBadge({ status }: { status: ReportStatus }) {
  const t = useTranslations("admin.reports");
  return <Badge variant={VARIANTS[status]}>{t(`status.${status}`)}</Badge>;
}
