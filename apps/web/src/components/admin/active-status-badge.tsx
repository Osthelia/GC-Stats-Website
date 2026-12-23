/**
 * GC-Stats - active-status-badge
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { ReactNode } from "react";
import { Badge } from "@osthelia/dashboard-ui/components/badge";

/** Shared active/inactive badge. */
export function ActiveStatusBadge({ active, activeLabel, inactiveLabel }: { active: boolean; activeLabel: ReactNode; inactiveLabel: ReactNode }) {
  return <Badge variant={active ? "success" : "secondary"}>{active ? activeLabel : inactiveLabel}</Badge>;
}
