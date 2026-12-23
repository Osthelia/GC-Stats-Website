/**
 * GC-Stats - organization-access-grant-dialog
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
  addOrganizationAccess,
  updateOrganizationAccessRoles,
  type AddOrgAccessFieldErrors,
  type OrgAccessEntryFieldErrors,
} from "@/actions/admin-organizations";
import type { OrganizationRoleSummary } from "@/lib/organization-roles-data";
import type { OrganizationAccessGrant } from "@/lib/organization-access-data";

type PickedUser = { id: string; username: string | null };

// Defaults to no roles selected rather than "Owner": granting ownership should be a deliberate pick.
const EMPTY_SELECTION: RoleChecklistSelection = { isOwner: false, roleIds: [] };

/** Grants dashboard access (no `grant`) or edits the roles of an existing grant. */
export function OrganizationAccessGrantDialog({
  organizationId,
  roles,
  grant,
  open,
  onOpenChange,
}: {
  organizationId: number;
  roles: OrganizationRoleSummary[];
  grant: OrganizationAccessGrant | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("admin.organizations.edit");
  const tAccess = useTranslations("dashboard.access");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [user, setUser] = useState<PickedUser | null>(null);
  const [selection, setSelection] = useState<RoleChecklistSelection>(EMPTY_SELECTION);
  const [errors, setErrors] = useState<AddOrgAccessFieldErrors & OrgAccessEntryFieldErrors>({});

  useEffect(() => {
    if (open) {
      setUser(null);
      setSelection(grant ? { isOwner: grant.isOwner, roleIds: grant.roleIds } : EMPTY_SELECTION);
      setErrors({});
    }
  }, [open, grant]);

  const err = (field: keyof (AddOrgAccessFieldErrors & OrgAccessEntryFieldErrors)) =>
    errors[field] ? t(`error.${errors[field]}` as "error.invalid") : undefined;
  const idPrefix = grant ? `org-access-edit-${grant.accessId}` : "org-access-add";

  function handleSubmit() {
    setErrors({});
    startTransition(async () => {
      const result = grant
        ? await updateOrganizationAccessRoles(organizationId, grant.accessId, selection)
        : await addOrganizationAccess(organizationId, user?.id ?? null, selection);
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
      title={grant ? t("accessEditTitle", { name: grant.username ?? grant.email ?? grant.userId }) : tAccess("addTitle")}
      description={grant ? t("accessEditDescription") : t("accessAddDescription")}
      submitLabel={grant ? t("save") : tAccess("addSubmit")}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
    >
      {!grant && (
        <AdminField label={tAccess("addUserLabel")} htmlFor={`${idPrefix}-user`} required error={err("user")}>
          <UserPicker
            id={`${idPrefix}-user`}
            value={user}
            onChange={setUser}
            placeholder={tAccess("addUserPlaceholder")}
            searchPlaceholder={tAccess("addUserSearchPlaceholder")}
            noResultsLabel={tAccess("addUserNoResults")}
            invalid={!!errors.user}
          />
        </AdminField>
      )}

      <AdminField label={tAccess("roleColumn")} htmlFor={`${idPrefix}-roles`} required error={err("role")}>
        <RoleChecklist roles={roles} ownerLabel={t("role.owner")} showOwnerOption selection={selection} onChange={setSelection} />
      </AdminField>
    </AdminFormDialog>
  );
}
