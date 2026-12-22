/**
 * GC-Stats - role-permissions-form
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { GAME_PERMISSIONS, PERMISSION_GAMES, PERMISSION_GROUPS, gamePermission } from "@gc-stats/db";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { updateRolePermissions } from "@/actions/admin-roles";

/** "teams.edit" -> "teams_edit", to key into admin.roles.permissionNames (i18n keys can't contain dots — they're read as nesting). */
function permissionKey(name: string): string {
  return name.replace(/[^a-zA-Z0-9]/g, "_");
}

export function RolePermissionsForm({ roleId, isSuperAdmin, initialPermissions }: { roleId: number; isSuperAdmin: boolean; initialPermissions: string[] }) {
  const t = useTranslations("admin.roles");
  const tGame = useTranslations("game");
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initialPermissions));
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
      const result = await updateRolePermissions(roleId, [...selected]);
      if (!result.ok) {
        toast.error(t(`error.${result.error}`));
        return;
      }
      toast.success(t("saveSuccess"));
      router.refresh();
    });
  }

  const box = (name: string, label: string) => (
    <label key={name} className="flex cursor-pointer items-center gap-2.5 text-sm">
      <Checkbox checked={isSuperAdmin || selected.has(name)} disabled={isSuperAdmin} onCheckedChange={() => toggle(name)} />
      {label}
    </label>
  );

  return (
    <AdminSectionCard title={t("sectionPermissions")} description={isSuperAdmin ? t("protectedRoleHint") : undefined} contentClassName="flex flex-col gap-5">
      {PERMISSION_GROUPS.map((group) => (
        <div key={group.key} className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t(`permissionGroups.${group.key}`)}</h3>
          <div className="flex flex-col gap-1.5">
            {group.permissions.map((name) => {
              const label = t(`permissionNames.${permissionKey(name)}`);
              if (!GAME_PERMISSIONS.includes(name)) return box(name, label);
              return (
                <div key={name} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
                  <span>{label}</span>
                  <div className="flex gap-4">{PERMISSION_GAMES.map((game) => box(gamePermission(name, game), tGame(game)))}</div>
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {!isSuperAdmin && (
        <div>
          <Button size="sm" onClick={handleSave} disabled={isPending}>
            {isPending && <Spinner />}
            {t("save")}
          </Button>
        </div>
      )}
    </AdminSectionCard>
  );
}
