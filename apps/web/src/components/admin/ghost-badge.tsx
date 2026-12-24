/**
 * GC-Stats - ghost-badge
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { useTranslations } from "next-intl";
import { Badge } from "@osthelia/dashboard-ui/components/badge";

/** Marks a ghost team, player or tournament in admin lists: only visible on its matches publicly. */
export function GhostBadge() {
  const t = useTranslations("admin.ghost");
  return (
    <Badge variant="info" title={t("badgeHint")}>
      {t("badge")}
    </Badge>
  );
}
