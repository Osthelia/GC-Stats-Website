/**
 * GC-Stats - role-name-badge
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { Badge } from "@osthelia/dashboard-ui/components/badge";

/** Global role chip, shared by the users list and a user's own roles panel. Super admin gets a distinct color. */
export function RoleNameBadge({ name, isSuperAdmin }: { name: string; isSuperAdmin: boolean }) {
  return <Badge variant={isSuperAdmin ? "default" : "info"}>{name}</Badge>;
}
