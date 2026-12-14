/**
 * GC-Stats - org-role-manager
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PencilIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { ORGANIZATION_PERMISSION_GROUPS } from "@gc-stats/db";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminInfoHint } from "@/components/admin/admin-info-hint";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { cn } from "@/lib/utils";
import {
  createOrganizationRole,
  renameOrganizationRole,
  deleteOrganizationRole,
  updateOrganizationRolePermissions,
  setOrganizationMemberRoleLink,
  type RoleFieldErrors,
} from "@/actions/dashboard-organizations";
import { ORGANIZATION_MEMBER_ROLES } from "@/lib/organization-roles";
import type { OrganizationMemberRoleLink, OrganizationRoleWithPermissions } from "@/lib/organization-roles-data";

const OWNER_TAB = "owner";

/** "organization.news.publish" -> "organization_news_publish", to key into admin.organizations.edit.accessPermissionNames, same i18n keys the admin ceiling editor already uses (dots can't nest in i18n paths), so the two share one translated permission-name catalog. */
function permissionKey(name: string): string {
  return name.replace(/[^a-zA-Z0-9]/g, "_");
}

/**
 * Fully self-service role manager for this organization's owner: 'Owner'
 * is a fixed, immutable tab (always every permission up to the ceiling a
 * site admin unlocked, can't be renamed/deleted/edited), every other role
 * is created, renamed, deleted, and permission-edited here, entirely by the
 * organization itself. Each tab also lists the public roster roles that
 * auto-grant it, added through a select. See organization_roles,
 * organization_access and organization_member_role_links in
 * packages/db/src/schema/people.ts.
 */
export function OrgRoleManager({
  organizationId,
  maxPermissions,
  initialRoles,
  initialLinks,
}: {
  organizationId: number;
  maxPermissions: string[];
  initialRoles: OrganizationRoleWithPermissions[];
  initialLinks: OrganizationMemberRoleLink[];
}) {
  const t = useTranslations("admin.organizations.edit");
  const tDash = useTranslations("dashboard.permissions");
  const [roles, setRoles] = useState(initialRoles);
  const [links, setLinks] = useState(initialLinks);
  const [activeTab, setActiveTab] = useState<string>(roles[0] ? String(roles[0].id) : OWNER_TAB);
  const [selectedByRole, setSelectedByRole] = useState<Record<number, Set<string>>>(() =>
    Object.fromEntries(initialRoles.map((r) => [r.id, new Set(r.permissions)])),
  );
  const [isPending, startTransition] = useTransition();
  const [savingPermissions, setSavingPermissions] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createErrors, setCreateErrors] = useState<RoleFieldErrors>({});

  const [renaming, setRenaming] = useState<OrganizationRoleWithPermissions | null>(null);
  const [renameName, setRenameName] = useState("");
  const [renameErrors, setRenameErrors] = useState<RoleFieldErrors>({});

  const [deleting, setDeleting] = useState<OrganizationRoleWithPermissions | null>(null);

  const ceiling = useMemo(() => new Set(maxPermissions), [maxPermissions]);
  const activeRole = activeTab === OWNER_TAB ? null : (roles.find((r) => String(r.id) === activeTab) ?? null);
  const selected = activeRole ? (selectedByRole[activeRole.id] ?? new Set<string>()) : ceiling;
  const roleNameError = (errors: RoleFieldErrors) => (errors.name ? tDash(`error.${errors.name}` as "error.required") : undefined);

  // Links of the active tab: owner is stored as a null permissionRoleId.
  const activeTargetId = activeRole ? activeRole.id : null;
  const linkedRoles = links.filter((l) => l.permissionRoleId === activeTargetId).map((l) => l.memberRole);
  const roleNameOf = (id: number | null) => (id === null ? t("role.owner") : (roles.find((r) => r.id === id)?.name ?? ""));
  const addOptions = ORGANIZATION_MEMBER_ROLES.filter((memberRole) => !linkedRoles.includes(memberRole)).map((memberRole) => {
    const current = links.find((l) => l.memberRole === memberRole);
    const label = t(`role.${memberRole}` as "role.owner");
    return { value: memberRole, label: current ? `${label} (${roleNameOf(current.permissionRoleId)})` : label };
  });

  function toggle(name: string) {
    if (!activeRole) return;
    setSelectedByRole((prev) => {
      const next = new Set(prev[activeRole.id] ?? []);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return { ...prev, [activeRole.id]: next };
    });
  }

  function handleSave() {
    if (!activeRole) return;
    setSavingPermissions(true);
    startTransition(async () => {
      const result = await updateOrganizationRolePermissions(organizationId, activeRole.id, [...selected]);
      setSavingPermissions(false);
      if (!result.ok) {
        toast.error(t(`error.${result.error}` as "error.invalidRole"));
        return;
      }
      toast.success(tDash("saveSuccess"));
    });
  }

  function handleCreate() {
    setCreateErrors({});
    startTransition(async () => {
      const result = await createOrganizationRole(organizationId, createName);
      if (!result.ok) {
        setCreateErrors(result.fieldErrors);
        return;
      }
      const created: OrganizationRoleWithPermissions = { id: result.id, name: createName.trim(), permissions: [] };
      setRoles((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setSelectedByRole((prev) => ({ ...prev, [created.id]: new Set() }));
      setActiveTab(String(created.id));
      setCreateOpen(false);
      setCreateName("");
      toast.success(tDash("roleCreated"));
    });
  }

  function openRename(role: OrganizationRoleWithPermissions) {
    setRenaming(role);
    setRenameName(role.name);
    setRenameErrors({});
  }

  function handleRename() {
    if (!renaming) return;
    startTransition(async () => {
      const result = await renameOrganizationRole(organizationId, renaming.id, renameName);
      if (!result.ok) {
        setRenameErrors(result.fieldErrors);
        return;
      }
      const trimmed = renameName.trim();
      setRoles((prev) => prev.map((r) => (r.id === renaming.id ? { ...r, name: trimmed } : r)).sort((a, b) => a.name.localeCompare(b.name)));
      setRenaming(null);
      toast.success(tDash("roleRenamed"));
    });
  }

  function confirmDelete() {
    if (!deleting) return;
    const role = deleting;
    startTransition(async () => {
      const result = await deleteOrganizationRole(organizationId, role.id);
      setDeleting(null);
      if (!result.ok) {
        toast.error(tDash(`error.${result.error}` as "error.roleInUse"));
        return;
      }
      setRoles((prev) => prev.filter((r) => r.id !== role.id));
      setLinks((prev) => prev.filter((l) => l.permissionRoleId !== role.id));
      setSelectedByRole((prev) => {
        const next = { ...prev };
        delete next[role.id];
        return next;
      });
      if (activeTab === String(role.id)) setActiveTab(OWNER_TAB);
      toast.success(tDash("roleDeleted"));
    });
  }

  /** Points a public roster role at the active tab (null target meaning owner), or unlinks it. */
  function changeLink(memberRole: string, target: "none" | "owner" | number) {
    startTransition(async () => {
      const result = await setOrganizationMemberRoleLink(organizationId, memberRole, target);
      if (!result.ok) {
        toast.error(t(`error.${result.error}` as "error.invalid"));
        return;
      }
      setLinks((prev) => {
        const rest = prev.filter((l) => l.memberRole !== memberRole);
        if (target === "none") return rest;
        return [...rest, { memberRole, permissionRoleId: target === "owner" ? null : target }];
      });
      toast.success(tDash("memberRoleLinkSaved"));
    });
  }

  const pill = "rounded-full border px-3 py-1 text-sm font-medium transition-all hover:-translate-y-0.5 active:translate-y-0 active:scale-95";

  return (
    <AdminSectionCard title={tDash("title")} description={tDash("hint")} contentClassName="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={tDash("roleColumn")}>
        <button
          type="button"
          aria-pressed={activeTab === OWNER_TAB}
          onClick={() => setActiveTab(OWNER_TAB)}
          className={cn(
            pill,
            activeTab === OWNER_TAB ? "border-amber-400 bg-amber-400 text-black" : "border-border text-muted-foreground hover:text-foreground",
          )}
        >
          {t("role.owner")}
        </button>

        {roles.map((role) => (
          <button
            key={role.id}
            type="button"
            aria-pressed={activeTab === String(role.id)}
            onClick={() => setActiveTab(String(role.id))}
            className={cn(
              pill,
              activeTab === String(role.id) ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {role.name}
          </button>
        ))}

        <Button type="button" variant="outline" size="sm" className="ml-1 rounded-full" onClick={() => setCreateOpen(true)}>
          <PlusIcon />
          {tDash("createRole")}
        </Button>
      </div>

      {activeRole && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => openRename(activeRole)} disabled={isPending}>
            <PencilIcon />
            {tDash("renameButton")}
          </Button>
          <Button type="button" variant="destructive" size="sm" onClick={() => setDeleting(activeRole)} disabled={isPending}>
            <Trash2Icon />
            {tDash("deleteButton")}
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-3">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          {tDash("permissionsTitle")}
          <AdminInfoHint>{tDash("ceilingHint")}</AdminInfoHint>
        </h3>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {ORGANIZATION_PERMISSION_GROUPS.map((group) => (
            <div key={group.key} className="flex flex-col gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t(`accessPermissionGroups.${group.key}`)}</h4>
              <div className="flex flex-col gap-1.5">
                {group.permissions.map((name) => {
                  const allowed = ceiling.has(name);
                  const checked = activeRole ? allowed && selected.has(name) : allowed;
                  return (
                    <label key={name} className={cn("flex items-center gap-2.5 text-sm", !allowed && "opacity-40")}>
                      <Checkbox checked={checked} disabled={!allowed || !activeRole} onCheckedChange={() => toggle(name)} />
                      {t(`accessPermissionNames.${permissionKey(name)}`)}
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        {activeRole ? (
          <div>
            <Button size="sm" onClick={handleSave} disabled={isPending}>
              {savingPermissions && <Spinner />}
              {tDash("save")}
            </Button>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">{tDash("ownerNote")}</p>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          {tDash("memberRoleLinksTitle")}
          <AdminInfoHint>{tDash("memberRoleLinksHint")}</AdminInfoHint>
        </h3>
        <div className="flex flex-wrap items-center gap-1.5">
          {linkedRoles.length === 0 && <span className="text-sm text-muted-foreground">{tDash("memberRoleLinksEmpty")}</span>}
          {linkedRoles.map((memberRole) => (
            <Badge key={memberRole} variant="outline" className="gap-1 pr-1">
              {t(`role.${memberRole}` as "role.owner")}
              <button
                type="button"
                aria-label={tDash("memberRoleLinkRemove")}
                disabled={isPending}
                onClick={() => changeLink(memberRole, "none")}
                className="rounded-full p-0.5 text-muted-foreground transition-colors hover:text-destructive active:scale-90 disabled:opacity-50"
              >
                <XIcon className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
        <AdminSelectField
          // Always empty: picking an option adds it to the list, then the select resets.
          value=""
          options={addOptions}
          onValueChange={(next) => next && changeLink(next, activeRole ? activeRole.id : "owner")}
          labels={{ placeholder: tDash("memberRoleLinkAdd") }}
          disabled={isPending || addOptions.length === 0}
          className="w-full sm:max-w-xs"
        />
      </div>

      <AdminFormDialog
        open={createOpen}
        onOpenChange={(next) => {
          setCreateOpen(next);
          if (!next) {
            setCreateName("");
            setCreateErrors({});
          }
        }}
        title={tDash("createRoleDialogTitle")}
        description={tDash("createRoleDialogDescription")}
        submitLabel={tDash("createRoleSubmit")}
        cancelLabel={tDash("cancel")}
        onSubmit={handleCreate}
        pending={isPending}
        size="sm"
      >
        <AdminField label={tDash("roleNameLabel")} htmlFor="dashboard-role-create-name" required error={roleNameError(createErrors)}>
          <Input id="dashboard-role-create-name" value={createName} onChange={(e) => setCreateName(e.target.value)} aria-invalid={!!createErrors.name} />
        </AdminField>
      </AdminFormDialog>

      <AdminFormDialog
        open={renaming !== null}
        onOpenChange={(next) => {
          if (!next) setRenaming(null);
        }}
        title={tDash("renameRoleDialogTitle")}
        submitLabel={tDash("save")}
        cancelLabel={tDash("cancel")}
        onSubmit={handleRename}
        pending={isPending}
        size="sm"
      >
        <AdminField label={tDash("roleNameLabel")} htmlFor="dashboard-role-rename-name" required error={roleNameError(renameErrors)}>
          <Input id="dashboard-role-rename-name" value={renameName} onChange={(e) => setRenameName(e.target.value)} aria-invalid={!!renameErrors.name} />
        </AdminField>
      </AdminFormDialog>

      <AdminConfirmDialog
        open={deleting !== null}
        onOpenChange={(next) => {
          if (!next) setDeleting(null);
        }}
        title={tDash("deleteButton")}
        description={deleting ? tDash("deleteConfirm", { name: deleting.name }) : ""}
        confirmLabel={tDash("deleteButton")}
        cancelLabel={tDash("cancel")}
        onConfirm={confirmDelete}
        pending={isPending}
        destructive
      />
    </AdminSectionCard>
  );
}
