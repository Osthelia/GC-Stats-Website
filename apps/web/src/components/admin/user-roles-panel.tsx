/**
 * GC-Stats - user-roles-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@osthelia/dashboard-ui/components/card";
import { RoleNameBadge } from "@/components/admin/role-name-badge";
import type { AdminUserRole } from "@/lib/admin-users";

export function UserRolesPanel({ roles }: { roles: AdminUserRole[] }) {
  const t = useTranslations("admin.users");

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("columnRoles")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {roles.length === 0 ? (
          <span className="text-sm text-muted-foreground">{t("noRoles")}</span>
        ) : (
          <div className="flex flex-wrap gap-1">
            {roles.map((role) => (
              <RoleNameBadge key={role.id} name={role.name} isSuperAdmin={role.isSuperAdmin} />
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground">{t("rolesManagedOnOsthelia")}</p>
      </CardContent>
    </Card>
  );
}
