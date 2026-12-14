/**
 * GC-Stats - hidden-badge
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { ReactNode } from "react";
import { Badge } from "@osthelia/dashboard-ui/components/badge";

/** "Hidden from public" marker on a history entry (team name / logo). */
export function HiddenBadge({ children }: { children: ReactNode }) {
  return <Badge variant="warning">{children}</Badge>;
}
