/**
 * GC-Stats - users-table
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Avatar, AvatarFallback, AvatarImage } from "@osthelia/dashboard-ui/components/avatar";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import type { AdminListFilterDef } from "@/components/admin/admin-list-toolbar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { RoleNameBadge } from "@/components/admin/role-name-badge";
import { AdminSortHead } from "@/components/admin/admin-sort-head";
import { FormattedDate } from "@/components/formatted-date";
import type { AdminUserRow, SortDirection } from "@/lib/admin-users";

export function UsersTable({
  users,
  canViewConnections,
  sortable,
  pagination,
  search,
}: {
  users: AdminUserRow[];
  /** users.view-connections, hides the email column. */
  canViewConnections: boolean;
  sortable: { pathname: string; sort: string; direction: SortDirection; query: Record<string, string> };
  pagination: { page: number; totalPages: number; total: number };
  /** Search bar in the table header, omitted to hide it. */
  search?: { placeholder: string; value: string; filters?: AdminListFilterDef[] };
}) {
  const t = useTranslations("admin.users");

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
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminTableCard>
    </>
  );
}
