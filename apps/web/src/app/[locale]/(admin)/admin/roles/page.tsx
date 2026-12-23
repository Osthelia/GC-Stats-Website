/**
 * GC-Stats — page
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { Link } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import { AdminSortHead } from "@/components/admin/admin-sort-head";
import { CreateRoleDialog } from "@/components/admin/create-role-dialog";
import { listGlobalRolesWithCounts, ROLES_PAGE_SIZE, type AdminRoleSort, type SortDirection } from "@/lib/admin-roles";
import { requireAdminAccess } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";

const SORT_VALUES: AdminRoleSort[] = ["name", "memberCount", "permissionCount"];

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.roles" });
  return { title: t("title") };
}

export default async function AdminRolesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string; sort?: string; direction?: string; page?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  const search = (sp.q ?? "").trim();
  const sort = (SORT_VALUES as string[]).includes(sp.sort ?? "") ? (sp.sort as AdminRoleSort) : "name";
  const direction: SortDirection = sp.direction === "desc" ? "desc" : "asc";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const t = await getTranslations({ locale, namespace: "admin.roles" });

  // Role/permission management is super-admin-only, not permission-gated —
  // see packages/db/src/permissions.ts. requireAdminAccess() alone isn't
  // enough here (it only checks admin.access), so we re-check explicitly.
  const access = await requireAdminAccess(locale as AppLocale);
  if (!access.isSuperAdmin) redirect({ href: "/admin", locale: locale as AppLocale });

  const { rows, total } = await listGlobalRolesWithCounts({ q: search, sort, direction, page });
  const totalPages = Math.max(1, Math.ceil(total / ROLES_PAGE_SIZE));
  const query = { q: search, sort, direction };
  const head = (col: AdminRoleSort, label: string) => (
    <AdminSortHead pathname="/admin/roles" col={col} label={label} currentSort={sort} currentDirection={direction} query={query} />
  );

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>

      <AdminTableCard
        search={{ searchPlaceholder: t("searchPlaceholder"), searchValue: search, query: { sort, direction } }}
        actions={<CreateRoleDialog />}
        pager={{ pathname: "/admin/roles", page, totalPages, total, query }}
      >
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              {head("name", t("columnName"))}
              {head("memberCount", t("columnMembers"))}
              {head("permissionCount", t("columnPermissions"))}
              <TableHead className="text-right" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                  {t("noResults")}
                </TableCell>
              </TableRow>
            )}
            {rows.map((role) => (
              <TableRow key={role.id}>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Link href={`/admin/roles/${role.id}`} className="font-medium hover:underline">
                      {role.name}
                    </Link>
                    {role.isSuperAdmin && <Badge>{t("protectedBadge")}</Badge>}
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground">{t("membersCount", { count: role.memberCount })}</TableCell>
                <TableCell className="text-muted-foreground">
                  {role.isSuperAdmin ? t("allPermissions") : t("permissionsCount", { count: role.permissionCount })}
                </TableCell>
                <TableCell className="text-right">
                  <Button variant="outline" size="sm" asChild>
                    <Link href={`/admin/roles/${role.id}`}>{t("manage")}</Link>
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminTableCard>
    </div>
  );
}
