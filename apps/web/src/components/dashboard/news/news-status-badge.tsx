/**
 * GC-Stats - news-status-badge
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { Badge } from "@osthelia/dashboard-ui/components/badge";

const VARIANTS = {
  draft: "outline",
  in_review: "info",
  changes_requested: "warning",
  approved: "info",
  published: "success",
  scheduled: "warning",
  archived: "secondary",
} as const;

/** Status pill of an article, a publication still in the future reads as "scheduled". */
export function NewsStatusBadge({ status, isScheduled }: { status: string; isScheduled: boolean }) {
  const t = useTranslations("dashboard.news.status");
  // The column is a plain string in the database types.
  const shown = isScheduled ? "scheduled" : (status as keyof typeof VARIANTS);
  return <Badge variant={VARIANTS[shown]}>{t(shown)}</Badge>;
}
