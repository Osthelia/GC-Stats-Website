/**
 * GC-Stats - users-table
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Link, useRouter } from "@/i18n/navigation";
import { Avatar, AvatarFallback, AvatarImage } from "@osthelia/dashboard-ui/components/avatar";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import type { AdminListFilterDef } from "@/components/admin/admin-list-toolbar";
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@osthelia/dashboard-ui/components/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { RoleNameBadge } from "@/components/admin/role-name-badge";
import { AdminSortHead } from "@/components/admin/admin-sort-head";
import { FormattedDate } from "@/components/formatted-date";
import { updateUserGlobalRoles } from "@/actions/admin-users";
import type { AdminUserRole, AdminUserRow, SortDirection } from "@/lib/admin-users";

export function UsersTable({
  users,
  globalRoles,
  canManageRoles,
  canViewConnections,
  sortable,
  pagination,
  search,
}: {
  users: AdminUserRow[];
  globalRoles: AdminUserRole[];
  /** Role assignment is super admin only (see actions/admin-users.ts::updateUserGlobalRoles). */
  canManageRoles: boolean;
  /** users.view-connections, hides the email column. */
  canViewConnections: boolean;
  sortable: { pathname: string; sort: string; direction: SortDirection; query: Record<string, string> };
  pagination: { page: number; totalPages: number; total: number };
  /** Search bar in the table header, omitted to hide it. */
  search?: { placeholder: string; value: string; filters?: AdminListFilterDef[] };
}) {
  const t = useTranslations("admin.users");
  const [editing, setEditing] = useState<AdminUserRow | null>(null);

  const head = (col: string, label: string) => (
    <AdminSortHead
      pathname={sortable.pathname}
      col={col}
      label={label}
      currentSort={sortable.sort}
      currentDirection={sortable.direction}
      query={sortable.query}
    />
  );

  return (
    <>
      <AdminTableCard
        search={
          search && {
            searchPlaceholder: search.placeholder,
            searchValue: search.value,
            filters: search.filters,
            query: { sort: sortable.sort, direction: sortable.direction },
          }
        }
        pager={{ pathname: sortable.pathname, ...pagination, query: sortable.query }}
      >
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              {head("username", t("columnUser"))}
              {canViewConnections && head("email", t("columnEmail"))}
              <TableHead>{t("columnRoles")}</TableHead>
              {head("createdAt", t("columnJoined"))}
              {head("lastLoginAt", t("columnLastLogin"))}
              <TableHead className="text-right" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={canViewConnections ? 6 : 5} className="h-24 text-center text-muted-foreground">
                  {t("noResults")}
                </TableCell>
              </TableRow>
            )}
            {users.map((user) => (
              <TableRow key={user.id}>
                <TableCell>
                  <Link href={`/admin/users/${user.id}`} className="flex w-fit items-center gap-2.5 hover:underline">
                    <Avatar className="size-7">
                      <AvatarImage src={user.image ?? undefined} alt="" />
                      <AvatarFallback>{(user.username ?? "?").charAt(0).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <span className="font-medium">{user.username ?? "-"}</span>
                  </Link>
                </TableCell>
                {canViewConnections && <TableCell className="text-muted-foreground">{user.email ?? "-"}</TableCell>}
                <TableCell>
                  {user.roles.length === 0 ? (
                    <span className="text-sm text-muted-foreground">{t("noRoles")}</span>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {user.roles.map((role) => (
                        <RoleNameBadge key={role.id} name={role.name} isSuperAdmin={role.isSuperAdmin} />
                      ))}
                    </div>
                  )}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  <FormattedDate date={user.createdAt} dateOptions={{ dateStyle: "medium" }} />
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {user.lastLoginAt ? <FormattedDate date={user.lastLoginAt} dateOptions={{ dateStyle: "medium" }} /> : t("never")}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2">
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/admin/users/${user.id}`}>{t("view")}</Link>
                    </Button>
                    {canManageRoles && (
                      <Button variant="outline" size="sm" onClick={() => setEditing(user)}>
                        {t("editRoles")}
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminTableCard>

      <EditRolesDialog key={editing?.id ?? "none"} user={editing} globalRoles={globalRoles} onClose={() => setEditing(null)} />
    </>
  );
}

function EditRolesDialog({ user, globalRoles, onClose }: { user: AdminUserRow | null; globalRoles: AdminUserRole[]; onClose: () => void }) {
  const t = useTranslations("admin.users");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selected, setSelected] = useState<Set<number>>(() => new Set(user?.roles.map((r) => r.id)));
  const [error, setError] = useState<string | null>(null);

  function toggle(roleId: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(roleId)) next.delete(roleId);
      else next.add(roleId);
      return next;
    });
  }

  function handleSave() {
    if (!user) return;
    setError(null);
    startTransition(async () => {
      const result = await updateUserGlobalRoles(user.id, [...selected]);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
      toast.success(t("saveSuccess"));
      onClose();
    });
  }

  return (
    <Dialog open={user !== null} onOpenChange={(open) => !open && !isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{user ? t("editRolesTitle", { username: user.username ?? user.email ?? "" }) : ""}</DialogTitle>
          <DialogDescription>{t("editRolesDescription")}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 py-2">
          {globalRoles.map((role) => (
            <label key={role.id} className="flex cursor-pointer items-center gap-2.5 text-sm">
              <Checkbox checked={selected.has(role.id)} onCheckedChange={() => toggle(role.id)} />
              {role.name}
            </label>
          ))}
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {t(`error.${error}`)}
          </p>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            {t("cancel")}
          </Button>
          <Button onClick={handleSave} disabled={isPending}>
            {t("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
