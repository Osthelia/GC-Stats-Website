/**
 * GC-Stats - change-request-status-badge
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { useTranslations } from "next-intl";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import type { ChangeRequestStatus } from "@/lib/admin-change-requests";

const VARIANTS: Record<ChangeRequestStatus, "warning" | "success" | "destructive" | "info" | "secondary"> = {
  pending: "warning",
  approved: "success",
  rejected: "destructive",
  partial: "info",
  withdrawn: "secondary",
};

const LABEL_KEYS: Record<ChangeRequestStatus, "statusPending" | "statusApproved" | "statusRejected" | "statusPartial" | "statusWithdrawn"> = {
  pending: "statusPending",
  approved: "statusApproved",
  rejected: "statusRejected",
  partial: "statusPartial",
  withdrawn: "statusWithdrawn",
};

export function ChangeRequestStatusBadge({ status }: { status: ChangeRequestStatus }) {
  const t = useTranslations("admin.changeRequests");
  return <Badge variant={VARIANTS[status]}>{t(LABEL_KEYS[status])}</Badge>;
}
