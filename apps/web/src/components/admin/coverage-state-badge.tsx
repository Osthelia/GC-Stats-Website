/**
 * GC-Stats - coverage-state-badge
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { Badge } from "@osthelia/dashboard-ui/components/badge";

/** Where a followed tournament stands. */
export function CoverageStateBadge({
  status,
  hasChanges,
  synced,
  failed,
}: {
  status: "active" | "revoked";
  hasChanges: boolean;
  synced: boolean;
  failed: boolean;
}) {
  const t = useTranslations("admin.coverage.state");
  if (status === "revoked") return <Badge variant="secondary">{t("revoked")}</Badge>;
  if (failed) return <Badge variant="destructive">{t("error")}</Badge>;
  if (!synced) return <Badge variant="secondary">{t("waiting")}</Badge>;
  return hasChanges ? <Badge variant="default">{t("pending")}</Badge> : <Badge variant="success">{t("upToDate")}</Badge>;
}
