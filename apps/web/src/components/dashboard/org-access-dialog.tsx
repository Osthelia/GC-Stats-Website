/**
 * GC-Stats - org-access-dialog
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { RoleChecklist, type RoleChecklistSelection } from "@/components/admin/role-checklist";
import { UserPicker } from "@/components/admin/user-picker";
import {
  addDashboardOrganizationAccess,
  searchUsersForOrganization,
  updateDashboardOrganizationAccessRoles,
  type AccessEntryFieldErrors,
  type AddAccessFieldErrors,
} from "@/actions/dashboard-organizations";
import type { OrganizationRoleSummary } from "@/lib/organization-roles-data";
import type { OrganizationAccessGrant } from "@/lib/organization-access-data";

/** Email is admin only (see /admin/organizations), never sent to the dashboard. */
export type DashboardAccessGrant = Omit<OrganizationAccessGrant, "email">;

type PickedUser = { id: string; username: string | null };

// Defaults to no role rather than "Owner": granting ownership must be a deliberate pick.
const EMPTY_SELECTION: RoleChecklistSelection = { isOwner: false, roleIds: [] };

/** Grants dashboard access to an account (no `grant`) or edits the roles of an existing grant. Server side validation is authoritative, errors come back per field. */
export function OrgAccessDialog({
  organizationId,
  grant,
  initialUser = null,
  open,
  onOpenChange,
  roles,
  canGrantOwner,
}: {
  organizationId: number;
  grant: DashboardAccessGrant | null;
  /** Account already chosen when a new access is opened from elsewhere. */
  initialUser?: PickedUser | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roles: OrganizationRoleSummary[];
  canGrantOwner: boolean;
}) {
  const t = useTranslations("admin.organizations.edit");
  const tAccess = useTranslations("dashboard.access");
  const tExplainer = useTranslations("dashboard.explainer");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [user, setUser] = useState<PickedUser | null>(null);
  const [selection, setSelection] = useState<RoleChecklistSelection>(EMPTY_SELECTION);
  const [errors, setErrors] = useState<AddAccessFieldErrors & AccessEntryFieldErrors>({});

  useEffect(() => {
    if (!open) return;
    setUser(initialUser);
    setSelection(grant ? { isOwner: grant.isOwner, roleIds: grant.roleIds } : EMPTY_SELECTION);
    setErrors({});
  }, [open, grant, initialUser]);

  const err = (field: keyof (AddAccessFieldErrors & AccessEntryFieldErrors)) => (errors[field] ? t(`error.${errors[field]}` as "error.invalid") : undefined);
  const idPrefix = grant ? `dashboard-access-edit-${grant.accessId}` : "dashboard-access-add";
  const name = grant ? (grant.username ?? tAccess("noUsername")) : "";

  function handleSubmit() {
    setErrors({});
    startTransition(async () => {
      const result = grant
        ? await updateDashboardOrganizationAccessRoles(organizationId, grant.accessId, selection)
        : await addDashboardOrganizationAccess(organizationId, user?.id ?? null, selection);
      if (!result.ok) {
        setErrors(result.fieldErrors);
        return;
      }
      onOpenChange(false);
      router.refresh();
      toast.success(grant ? tAccess("saveSuccess") : tAccess("addSuccess"));
    });
  }

  return (
    <AdminFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={grant ? tAccess("editTitle", { name }) : tAccess("addTitle")}
      description={grant ? tAccess("editDescription") : tAccess("addDescription")}
      submitLabel={grant ? t("save") : tAccess("addSubmit")}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
    >
      {grant ? (
        <div className="flex items-center gap-2 rounded-xl bg-muted/40 px-3 py-2 text-sm font-medium">{name}</div>
      ) : (
        <AdminField label={tAccess("addUserLabel")} htmlFor={`${idPrefix}-user`} required error={err("user")}>
          <UserPicker
            id={`${idPrefix}-user`}
            value={user}
            onChange={setUser}
            placeholder={tAccess("addUserPlaceholder")}
            searchPlaceholder={tAccess("addUserSearchPlaceholder")}
            noResultsLabel={tAccess("addUserNoResults")}
            search={(q) => searchUsersForOrganization(organizationId, q)}
            invalid={!!errors.user}
          />
        </AdminField>
      )}

      <AdminField label={tExplainer("accessRoleColumn")} htmlFor={`${idPrefix}-roles`} required error={err("role")}>
        <div id={`${idPrefix}-roles`}>
          {roles.length === 0 && !canGrantOwner && !grant?.isOwner ? (
            <p className="text-sm text-muted-foreground">{tAccess("noRolesYet")}</p>
          ) : (
            <RoleChecklist
              roles={roles}
              ownerLabel={t("role.owner")}
              showOwnerOption={canGrantOwner || !!grant?.isOwner}
              selection={selection}
              onChange={setSelection}
            />
          )}
        </div>
      </AdminField>
    </AdminFormDialog>
  );
}
