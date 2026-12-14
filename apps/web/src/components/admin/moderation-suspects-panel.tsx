/**
 * GC-Stats - moderation-suspects-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ShieldCheck, ShieldOff } from "lucide-react";
import { useRouter, Link } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AdminSortHead } from "@/components/admin/admin-sort-head";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import type { AdminListFilterDef } from "@/components/admin/admin-list-toolbar";
import { ModerationSuspectStatusBadge } from "@/components/admin/moderation-suspect-status-badge";
import { resolveModerationSuspect } from "@/actions/admin-moderation";
import { cn } from "@/lib/utils";
import type { AdminModerationSuspectRow, SortDirection } from "@/lib/admin-moderation-suspects";

/** Table of the messages flagged by the automatic filter: search and status filter in the card header, sortable columns, pager in the footer. */
export function ModerationSuspectsPanel({
  rows,
  canManage,
  sortable,
  pagination,
  search,
}: {
  rows: AdminModerationSuspectRow[];
  canManage: boolean;
  sortable: { pathname: string; sort: string; direction: SortDirection; query: Record<string, string> };
  pagination: { page: number; totalPages: number; total: number };
  search: { placeholder: string; value: string; filters?: AdminListFilterDef[] };
}) {
  const t = useTranslations("admin.moderation");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  // Row and decision being processed, so only the clicked button shows its spinner.
  const [busy, setBusy] = useState<{ id: number; status: "dismissed" | "actioned" } | null>(null);

  function handleResolve(row: AdminModerationSuspectRow, status: "dismissed" | "actioned") {
    setBusy({ id: row.id, status });
    startTransition(async () => {
      const result = await resolveModerationSuspect(row.id, status);
      setBusy(null);
      if (!result.ok) {
        toast.error(t("error.notFound"));
        return;
      }
      router.refresh();
      toast.success(status === "actioned" ? t("actionedSuccess") : t("dismissSuccess"));
    });
  }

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
      search={{
        searchPlaceholder: search.placeholder,
        searchValue: search.value,
        filters: search.filters,
        query: { sort: sortable.sort, direction: sortable.direction },
      }}
      pager={{ pathname: sortable.pathname, ...pagination, query: sortable.query }}
    >
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/40 hover:bg-muted/40">
            {head("source", t("columnSource"))}
            <TableHead>{t("columnUser")}</TableHead>
            <TableHead>{t("columnMatch")}</TableHead>
            <TableHead>{t("columnSnippet")}</TableHead>
            {head("status", t("columnStatus"))}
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
            <TableRow key={row.id} className={cn(row.status === "pending" && "bg-warning/5")}>
              <TableCell className="text-sm text-muted-foreground">{row.source ?? "-"}</TableCell>
              <TableCell className="font-medium">
                {row.userId ? (
                  <Link href={`/admin/users/${row.userId}`} className="underline-offset-4 hover:underline focus-visible:underline active:opacity-70">
                    {row.username ?? t("unknownUser")}
                  </Link>
                ) : (
                  (row.username ?? t("unknownUser"))
                )}
              </TableCell>
              <TableCell>{row.matchedTerm ? <Badge variant="destructive">{row.matchedTerm}</Badge> : "-"}</TableCell>
              <TableCell className="max-w-80">
                <p className="truncate text-sm text-muted-foreground" title={row.bodySnapshot}>
                  {row.bodySnapshot}
                </p>
              </TableCell>
              <TableCell>
                <ModerationSuspectStatusBadge status={row.status} />
              </TableCell>
              <TableCell className="text-right">
                {canManage && row.status === "pending" ? (
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="destructive" disabled={isPending} onClick={() => handleResolve(row, "actioned")}>
                      {busy?.id === row.id && busy.status === "actioned" ? <Spinner /> : <ShieldOff />}
                      {t("actionButton")}
                    </Button>
                    <Button size="sm" variant="outline" disabled={isPending} onClick={() => handleResolve(row, "dismissed")}>
                      {busy?.id === row.id && busy.status === "dismissed" ? <Spinner /> : <ShieldCheck />}
                      {t("dismissButton")}
                    </Button>
                  </div>
                ) : (
                  row.reviewedByUsername && <span className="text-xs text-muted-foreground">{t("reviewedBy", { username: row.reviewedByUsername })}</span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </AdminTableCard>
  );
}
