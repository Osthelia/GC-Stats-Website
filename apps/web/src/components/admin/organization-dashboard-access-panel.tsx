/**
 * GC-Stats - organization-dashboard-access-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { DataTable, SortHeader, type ColumnDef } from "@osthelia/dashboard-ui/components/data-table";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminEntityLogo } from "@/components/admin/admin-entity-logo";
import { AdminInfoHint } from "@/components/admin/admin-info-hint";
import { OrganizationAccessGrantDialog } from "@/components/admin/organization-access-grant-dialog";
import { removeOrganizationAccess } from "@/actions/admin-organizations";
import type { OrganizationRoleSummary } from "@/lib/organization-roles-data";
import type { OrganizationAccessGrant } from "@/lib/organization-access-data";

const grantLabel = (grant: OrganizationAccessGrant) => grant.username ?? grant.email ?? grant.userId;

/**
 * Who can sign in to /dashboard for this organization, and with what role(s).
 * Entirely separate from OrganizationMembersPanel (that one is the public credit roster,
 * organization_memberships; this one is organization_access, keyed on real user accounts).
 * Roles themselves (organization_roles) are managed from /dashboard by the organization owner,
 * an admin here only picks among whatever already exists.
 */
export function OrganizationDashboardAccessPanel({
  organizationId,
  grants,
  roles,
  canManage,
}: {
  organizationId: number;
  grants: OrganizationAccessGrant[];
  roles: OrganizationRoleSummary[];
  canManage: boolean;
}) {
  const t = useTranslations("admin.organizations.edit");
  const tAccess = useTranslations("dashboard.access");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState<OrganizationAccessGrant | null>(null);
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<OrganizationAccessGrant | null>(null);

  function handleRemove() {
    if (!removing) return;
    const target = removing;
    startTransition(async () => {
      const result = await removeOrganizationAccess(organizationId, target.accessId);
      setRemoving(null);
      if (!result.ok) {
        toast.error(t(`error.${result.error}` as "error.notFound"));
        return;
      }
      router.refresh();
      toast.success(tAccess("removeSuccess"));
    });
  }

  const columns = useMemo<ColumnDef<OrganizationAccessGrant>[]>(
    () => [
      {
        id: "account",
        accessorFn: (grant) => grantLabel(grant).toLowerCase(),
        header: ({ column }) => <SortHeader column={column}>{t("accessColumnAccount")}</SortHeader>,
        cell: ({ row }) => (
          <span className="flex items-center gap-2.5">
            <AdminEntityLogo src={row.original.image} alt="" sizeClassName="size-8" initial={grantLabel(row.original)} />
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{row.original.username ?? tAccess("noUsername")}</span>
              {row.original.email && <span className="truncate text-xs text-muted-foreground">{row.original.email}</span>}
            </span>
          </span>
        ),
      },
      {
        id: "roles",
        accessorFn: (grant) => (grant.isOwner ? "" : grant.roleNames.join(" ")),
        header: ({ column }) => <SortHeader column={column}>{tAccess("roleColumn")}</SortHeader>,
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            {row.original.isOwner && <Badge variant="warning">{t("role.owner")}</Badge>}
            {!row.original.isOwner && row.original.roleNames.length === 0 && <span className="text-muted-foreground">-</span>}
            {!row.original.isOwner &&
              row.original.roleNames.map((name) => (
                <Badge key={name} variant="secondary">
                  {name}
                </Badge>
              ))}
          </div>
        ),
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) =>
          canManage ? (
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setEditing(row.original)}>
                <PencilIcon />
                {t("accessEdit")}
              </Button>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={tAccess("removeButton")}
                onClick={() => setRemoving(row.original)}
                className="text-destructive hover:text-destructive"
              >
                <Trash2Icon />
              </Button>
            </div>
          ) : null,
      },
    ],
    [canManage, t, tAccess],
  );

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          {tAccess("title")}
          {!canManage && <AdminInfoHint>{tAccess("readOnlyHint")}</AdminInfoHint>}
        </h2>
        {canManage && (
          <Button onClick={() => setCreating(true)}>
            <PlusIcon />
            {tAccess("addTitle")}
          </Button>
        )}
      </div>

      <DataTable
        columns={columns}
        data={grants}
        getRowId={(row) => String(row.accessId)}
        empty={tAccess("empty")}
        initialSorting={[{ id: "account", desc: false }]}
        toolbar={(table) => (
          <Input
            value={(table.getState().globalFilter as string) ?? ""}
            onChange={(e) => table.setGlobalFilter(e.target.value)}
            placeholder={t("accessSearchPlaceholder")}
            aria-label={t("accessSearchPlaceholder")}
            className="max-w-64"
          />
        )}
      />

      <OrganizationAccessGrantDialog
        organizationId={organizationId}
        roles={roles}
        grant={editing}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      />
      <OrganizationAccessGrantDialog organizationId={organizationId} roles={roles} grant={null} open={creating} onOpenChange={setCreating} />

      <AdminConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={tAccess("removeButton")}
        description={removing ? tAccess("removeConfirm", { name: grantLabel(removing) }) : undefined}
        confirmLabel={tAccess("removeButton")}
        cancelLabel={t("cancel")}
        onConfirm={handleRemove}
        pending={isPending}
        destructive
      />
    </section>
  );
}
