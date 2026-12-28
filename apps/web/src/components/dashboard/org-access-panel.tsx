/**
 * GC-Stats - org-access-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { ImageWithFallback } from "@/components/ui/image-with-fallback";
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
import { AdminInfoHint } from "@/components/admin/admin-info-hint";
import { OrgAccessExplainer } from "@/components/dashboard/org-access-explainer";
import type { getExplainerData } from "@/lib/access-explainer-data";
import { OrgAccessDialog, type DashboardAccessGrant } from "@/components/dashboard/org-access-dialog";
import { removeDashboardOrganizationAccess } from "@/actions/dashboard-organizations";
import type { OrganizationRoleSummary } from "@/lib/organization-roles-data";

/** Accounts that can open this organization's dashboard, with their roles, one table. */
export function OrgAccessPanel({
  organizationId,
  title,
  grants,
  roles,
  canManage,
  canGrantOwner,
  explainer,
  isOwner,
}: {
  organizationId: number;
  title: string;
  grants: DashboardAccessGrant[];
  roles: OrganizationRoleSummary[];
  canManage: boolean;
  canGrantOwner: boolean;
  explainer: Awaited<ReturnType<typeof getExplainerData>>;
  isOwner: boolean;
}) {
  const t = useTranslations("admin.organizations.edit");
  const tAccess = useTranslations("dashboard.access");
  const tExplainer = useTranslations("dashboard.explainer");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [creating, setCreating] = useState(false);
  const [newAccessUser, setNewAccessUser] = useState<{ id: string; username: string | null } | null>(null);
  const [editing, setEditing] = useState<DashboardAccessGrant | null>(null);
  const [removing, setRemoving] = useState<DashboardAccessGrant | null>(null);

  // A non-owner can't touch an owner's grant at all (server enforced too, see assertCanModifyGrant), so those rows show no actions.
  const canModify = (grant: DashboardAccessGrant) => canManage && (grant.isOwner ? canGrantOwner : true);

  function handleRemove() {
    if (!removing) return;
    const target = removing;
    startTransition(async () => {
      const result = await removeDashboardOrganizationAccess(organizationId, target.accessId);
      setRemoving(null);
      if (!result.ok) {
        toast.error(t(`error.${result.error}` as "error.notFound"));
        return;
      }
      router.refresh();
      toast.success(tAccess("removeSuccess"));
    });
  }

  const columns = useMemo<ColumnDef<DashboardAccessGrant>[]>(
    () => [
      {
        id: "user",
        accessorFn: (grant) => grant.username ?? "",
        header: ({ column }) => <SortHeader column={column}>{tAccess("addUserLabel")}</SortHeader>,
        cell: ({ row }) => {
          const grant = row.original;
          const initial = (grant.username ?? "?").trim().charAt(0).toUpperCase() || "?";
          return (
            <span className="flex items-center gap-2.5 font-medium">
              <ImageWithFallback
                src={grant.image}
                className="size-7 shrink-0 rounded-lg object-cover"
                fallback={
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-black text-primary">{initial}</span>
                }
              />
              {grant.username ?? <span className="text-muted-foreground">{tAccess("noUsername")}</span>}
            </span>
          );
        },
      },
      {
        id: "roles",
        // Owners first, then by role names.
        accessorFn: (grant) => (grant.isOwner ? "" : grant.roleNames.join(", ")),
        header: ({ column }) => <SortHeader column={column}>{tExplainer("accessRoleColumn")}</SortHeader>,
        cell: ({ row }) => {
          const grant = row.original;
          if (grant.isOwner) return <Badge variant="outline">{t("role.owner")}</Badge>;
          if (grant.roleNames.length === 0) return <span className="text-muted-foreground">-</span>;
          return (
            <div className="flex flex-wrap gap-1.5">
              {grant.roleNames.map((name) => (
                <Badge key={name} variant="secondary">
                  {name}
                </Badge>
              ))}
            </div>
          );
        },
      },
      ...(canManage
        ? [
            {
              id: "actions",
              header: "",
              enableSorting: false,
              cell: ({ row }) =>
                canModify(row.original) ? (
                  <div className="flex justify-end gap-2">
                    <Button variant="outline" size="sm" onClick={() => setEditing(row.original)}>
                      <PencilIcon />
                      {tAccess("editButton")}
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
            } satisfies ColumnDef<DashboardAccessGrant>,
          ]
        : []),
    ],
    // canModify only depends on canManage and canGrantOwner.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canManage, canGrantOwner, t, tAccess, tExplainer],
  );

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-semibold">
          {title}
          <AdminInfoHint>{tAccess("hint")}</AdminInfoHint>
        </h1>
        <div className="flex flex-wrap gap-2">
          <OrgAccessExplainer
            organizationId={organizationId}
            members={explainer.members}
            grants={explainer.grants}
            rules={explainer.rules}
            isOwner={isOwner}
            onGrantAccess={
              canManage
                ? (account) => {
                    setNewAccessUser({ id: account.userId, username: account.username });
                    setCreating(true);
                  }
                : undefined
            }
          />
          {canManage && (
            <Button onClick={() => setCreating(true)}>
              <PlusIcon />
              {tAccess("addTitle")}
            </Button>
          )}
        </div>
      </div>

      {!canManage && <p className="rounded-lg border border-dashed bg-muted/30 px-3 py-2 text-sm text-muted-foreground">{tAccess("readOnlyHint")}</p>}

      <DataTable
        columns={columns}
        data={grants}
        getRowId={(row) => String(row.accessId)}
        empty={tAccess("empty")}
        initialSorting={[{ id: "roles", desc: false }]}
        toolbar={(table) => (
          <Input
            value={(table.getState().globalFilter as string) ?? ""}
            onChange={(e) => table.setGlobalFilter(e.target.value)}
            placeholder={tAccess("searchPlaceholder")}
            aria-label={tAccess("searchPlaceholder")}
            className="max-w-64"
          />
        )}
      />

      <OrgAccessDialog
        organizationId={organizationId}
        grant={null}
        initialUser={newAccessUser}
        open={creating}
        onOpenChange={(open) => {
          setCreating(open);
          if (!open) setNewAccessUser(null);
        }}
        roles={roles}
        canGrantOwner={canGrantOwner}
      />
      <OrgAccessDialog
        organizationId={organizationId}
        grant={editing}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        roles={roles}
        canGrantOwner={canGrantOwner}
      />

      <AdminConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={tAccess("removeButton")}
        description={removing ? tAccess("removeConfirm", { name: removing.username ?? tAccess("noUsername") }) : undefined}
        confirmLabel={tAccess("removeButton")}
        cancelLabel={t("cancel")}
        onConfirm={handleRemove}
        pending={isPending}
        destructive
      />
    </section>
  );
}
