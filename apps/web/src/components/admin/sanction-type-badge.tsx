/**
 * GC-Stats - sanction-type-badge
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { useTranslations } from "next-intl";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import type { SanctionType } from "@/lib/admin-sanctions";

const VARIANTS: Record<SanctionType, "info" | "warning" | "default" | "secondary" | "destructive"> = {
  note: "info",
  warning: "warning",
  mute: "default",
  suspension: "secondary",
  ban: "destructive",
};

export function SanctionTypeBadge({ type }: { type: SanctionType }) {
  const t = useTranslations("admin.sanctions");
  return <Badge variant={VARIANTS[type]}>{t(`type.${type}`)}</Badge>;
}
