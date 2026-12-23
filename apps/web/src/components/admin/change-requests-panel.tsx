/**
 * GC-Stats - change-requests-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import type { AdminListFilterDef } from "@/components/admin/admin-list-toolbar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AdminSortHead } from "@/components/admin/admin-sort-head";
import { ChangeRequestStatusBadge } from "@/components/admin/change-request-status-badge";
import type { AdminChangeRequestRow, SortDirection } from "@/lib/admin-change-requests";
import { FormattedDate } from "@/components/formatted-date";

/** Server component: the list is read only (approving or rejecting happens on the detail page). */
export function ChangeRequestsPanel({
  rows,
  sortable,
  pagination,
  search,
}: {
  rows: AdminChangeRequestRow[];
  sortable: { pathname: string; sort: string; direction: SortDirection; query: Record<string, string> };
  pagination: { page: number; totalPages: number; total: number };
  /** Search bar in the table header, omitted to hide it. */
  search?: { placeholder: string; value: string; filters?: AdminListFilterDef[] };
}) {
  const t = useTranslations("admin.changeRequests");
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
            <TableHead>{t("columnSubject")}</TableHead>
            <TableHead>{t("columnRequester")}</TableHead>
            <TableHead>{t("columnItems")}</TableHead>
            {head("status", t("columnStatus"))}
            {head("createdAt", t("columnCreatedAt"))}
            <TableHead className="text-right" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                {t("empty")}
              </TableCell>
            </TableRow>
          )}
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell>
                <div className="flex flex-col">
                  <Link
                    href={`/admin/change-requests/${row.id}`}
                    className="font-medium underline-offset-4 hover:underline focus-visible:underline active:opacity-70"
                  >
                    {row.subjectLabel ?? t("unknownSubject", { id: row.subjectId })}
                  </Link>
                  <span className="text-xs text-muted-foreground">{row.subjectType === "team" ? t("subjectTeam") : t("subjectPerson")}</span>
                </div>
              </TableCell>
              <TableCell>{row.requestedByUsername ?? t("requesterSystem")}</TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {t("itemsSummary", { approved: row.approvedItems, rejected: row.rejectedItems, pending: row.pendingItems })}
              </TableCell>
              <TableCell>
                <ChangeRequestStatusBadge status={row.status} />
              </TableCell>
              <TableCell className="text-sm text-muted-foreground">
                <FormattedDate date={row.createdAt} />
              </TableCell>
              <TableCell className="text-right">
                <Button variant="outline" size="sm" asChild>
                  <Link href={`/admin/change-requests/${row.id}`}>{t("viewButton")}</Link>
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </AdminTableCard>
  );
}
