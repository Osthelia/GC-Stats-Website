/**
 * GC-Stats - reports-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { CheckCircle2, RotateCcw, XCircle } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AdminSortHead } from "@/components/admin/admin-sort-head";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import type { AdminListFilterDef } from "@/components/admin/admin-list-toolbar";
import { ReportStatusBadge } from "@/components/admin/report-status-badge";
import { ReportReviewDialog } from "@/components/admin/report-review-dialog";
import { reopenReport } from "@/actions/admin-reports";
import { cn } from "@/lib/utils";
import type { AdminReportRow, SortDirection } from "@/lib/admin-reports";

function ReportTarget({ row }: { row: AdminReportRow }) {
  const t = useTranslations("admin.reports");
  if (row.reportedUsername || row.reportedUserId) {
    return (
      <div className="flex flex-col gap-1">
        <Badge variant="info">{t("targetUser")}</Badge>
        {row.reportedUserId ? (
          <Link href={`/admin/users/${row.reportedUserId}`} className="text-sm font-medium underline-offset-4 hover:underline active:opacity-70">
            {row.reportedUsername ?? `#${row.reportedUserId}`}
          </Link>
        ) : (
          <span className="text-sm font-medium">{row.reportedUsername}</span>
        )}
      </div>
    );
  }
  if (row.reportedMessagePreview !== null) {
    return (
      <div className="flex flex-col gap-1">
        <Badge variant="default">{t("targetMessage")}</Badge>
        <span className="max-w-64 truncate text-sm text-muted-foreground" title={row.reportedMessagePreview}>
          {row.reportedMessagePreview}
        </span>
      </div>
    );
  }
  if (row.emoteName || row.reactableType) {
    return (
      <Badge variant="secondary">{row.emoteName ? t("targetEmote", { name: row.emoteName }) : t("targetReaction", { type: row.reactableType ?? "?" })}</Badge>
    );
  }
  return <span className="text-sm text-muted-foreground">{t("targetUnknown")}</span>;
}

/** Table of the reports: search and status filter in the card header, sortable columns, pager in the footer. */
export function ReportsPanel({
  rows,
  canManage,
  sortable,
  pagination,
  search,
}: {
  rows: AdminReportRow[];
  canManage: boolean;
  sortable: { pathname: string; sort: string; direction: SortDirection; query: Record<string, string> };
  pagination: { page: number; totalPages: number; total: number };
  search: { placeholder: string; value: string; filters?: AdminListFilterDef[] };
}) {
  const t = useTranslations("admin.reports");
  const router = useRouter();
  const [reviewing, setReviewing] = useState<{ report: AdminReportRow; action: "resolved" | "dismissed" } | null>(null);
  const [reopeningId, setReopeningId] = useState<number | null>(null);
  const [isReopening, startReopen] = useTransition();

  function handleReopen(id: number) {
    setReopeningId(id);
    startReopen(async () => {
      const result = await reopenReport(id);
      setReopeningId(null);
      if (!result.ok) {
        toast.error(t("reopenError"));
        return;
      }
      router.refresh();
      toast.success(t("reopenSuccess"));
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
    <>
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
              {head("category", t("columnCategory"))}
              <TableHead>{t("columnTarget")}</TableHead>
              <TableHead>{t("columnReason")}</TableHead>
              <TableHead>{t("columnReporter")}</TableHead>
              <TableHead>{t("columnOrganization")}</TableHead>
              {head("status", t("columnStatus"))}
              <TableHead className="text-right">{t("columnActions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                  {t("empty")}
                </TableCell>
              </TableRow>
            )}
            {rows.map((row) => (
              <TableRow key={row.id} className={cn(row.status === "pending" && "bg-warning/5")}>
                <TableCell className="font-medium">{row.category}</TableCell>
                <TableCell>
                  <ReportTarget row={row} />
                </TableCell>
                <TableCell className="max-w-72">
                  <p className="truncate text-sm" title={row.reason}>
                    {row.reason}
                  </p>
                  {row.status !== "pending" && row.resolutionNote && (
                    <p className="mt-1 truncate text-xs text-muted-foreground" title={row.resolutionNote}>
                      {t("noteLabel")}: {row.resolutionNote}
                    </p>
                  )}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {row.reporterId ? (
                    <Link href={`/admin/users/${row.reporterId}`} className="underline-offset-4 hover:underline active:opacity-70">
                      {row.reporterUsername ?? t("unknownUser")}
                    </Link>
                  ) : (
                    (row.reporterUsername ?? t("unknownUser"))
                  )}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{row.organizationName ?? "-"}</TableCell>
                <TableCell>
                  <ReportStatusBadge status={row.status} />
                </TableCell>
                <TableCell className="text-right">
                  {canManage && row.status === "pending" ? (
                    <div className="flex justify-end gap-2">
                      <Button size="sm" onClick={() => setReviewing({ report: row, action: "resolved" })}>
                        <CheckCircle2 />
                        {t("resolveButton")}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setReviewing({ report: row, action: "dismissed" })}>
                        <XCircle />
                        {t("dismissButton")}
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-col items-end gap-1">
                      {row.reviewedByUsername && <span className="text-xs text-muted-foreground">{t("reviewedBy", { username: row.reviewedByUsername })}</span>}
                      {canManage && (
                        <Button size="sm" variant="outline" disabled={isReopening} onClick={() => handleReopen(row.id)}>
                          {reopeningId === row.id ? <Spinner /> : <RotateCcw />}
                          {t("reopenButton")}
                        </Button>
                      )}
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminTableCard>

      <ReportReviewDialog
        report={reviewing?.report ?? null}
        action={reviewing?.action ?? "resolved"}
        open={reviewing !== null}
        onOpenChange={(open) => !open && setReviewing(null)}
      />
    </>
  );
}
