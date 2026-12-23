/**
 * GC-Stats - organization-access-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ORGANIZATION_PERMISSION_GROUPS } from "@gc-stats/db";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { updateOrganizationMaxPermissions } from "@/actions/admin-organizations";

/** "organization.news.publish" -> "organization_news_publish", to key into admin.organizations.edit.accessPermissionNames (i18n keys can't contain dots, they're read as nesting). Mirrors RolePermissionsForm::permissionKey. */
function permissionKey(name: string): string {
  return name.replace(/[^a-zA-Z0-9]/g, "_");
}

/**
 * The "access" side of the 2 level org edit (content vs. access): the ceiling of
 * `ORGANIZATION_PERMISSIONS` this organization own role system could ever grant its members.
 * Mirrors V1's Publisher max_permissions editor.
 */
export function OrganizationAccessPanel({
  organizationId,
  initialMaxPermissions,
  canManage,
}: {
  organizationId: number;
  initialMaxPermissions: string[];
  canManage: boolean;
}) {
  const t = useTranslations("admin.organizations.edit");
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initialMaxPermissions));
  const [isPending, startTransition] = useTransition();

  function toggle(name: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  function handleSave() {
    startTransition(async () => {
      const result = await updateOrganizationMaxPermissions(organizationId, [...selected]);
      if (!result.ok) {
        toast.error(t(`accessError.${result.error}`));
        return;
      }
      toast.success(t("accessSaveSuccess"));
    });
  }

  return (
    <AdminSectionCard
      title={t("sectionAccess")}
      description={t("accessHint")}
      contentClassName="flex flex-col gap-5"
      actions={
        canManage && (
          <Button onClick={handleSave} disabled={isPending}>
            {isPending && <Spinner />}
            {t("save")}
          </Button>
        )
      }
    >
      <div className="grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-2 xl:grid-cols-3">
        {ORGANIZATION_PERMISSION_GROUPS.map((group) => (
          <div key={group.key} className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{t(`accessPermissionGroups.${group.key}`)}</h3>
            <div className="flex flex-col gap-1.5">
              {group.permissions.map((name) => (
                <label key={name} className="flex items-center gap-2.5 text-sm">
                  <Checkbox checked={selected.has(name)} disabled={!canManage} onCheckedChange={() => toggle(name)} />
                  {t(`accessPermissionNames.${permissionKey(name)}`)}
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
    </AdminSectionCard>
  );
}
