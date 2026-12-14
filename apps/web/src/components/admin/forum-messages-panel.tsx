/**
 * GC-Stats - forum-messages-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { EyeOff, Eye, Trash2, RotateCcw, ExternalLink, ShieldAlert } from "lucide-react";
import { useRouter, Link } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AdminSortHead } from "@/components/admin/admin-sort-head";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import type { AdminListFilterDef } from "@/components/admin/admin-list-toolbar";
import { ForumMessageStatusBadge } from "@/components/admin/forum-message-status-badge";
import { SanctionDialog } from "@/components/admin/sanction-dialog";
import { hideForumMessage, unhideForumMessage, deleteForumMessage, restoreForumMessage } from "@/actions/admin-forum";
import { cn } from "@/lib/utils";
import type { AdminForumMessageRow, SortDirection } from "@/lib/admin-forum-messages";
import { FormattedDate } from "@/components/formatted-date";

const CATEGORY_VARIANTS: Record<string, "info" | "default" | "warning" | "secondary"> = {
  tournament: "info",
  match: "default",
  news: "warning",
  general: "secondary",
};

export function ForumMessagesPanel({
  rows,
  canManage,
  canSanction = false,
  sortable,
  pagination,
  search,
}: {
  rows: AdminForumMessageRow[];
  canManage: boolean;
  /** Adds a per-row "Sanction" button targeting that message's author (hidden on system/deleted-account messages). */
  canSanction?: boolean;
  sortable: { pathname: string; sort: string; direction: SortDirection; query: Record<string, string> };
  pagination: { page: number; totalPages: number; total: number };
  /** Search bar in the table header, omitted to hide it (user detail page). */
  search?: { placeholder: string; value: string; filters?: AdminListFilterDef[] };
}) {
  const t = useTranslations("admin.forum");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [deleting, setDeleting] = useState<AdminForumMessageRow | null>(null);
  const [sanctionTarget, setSanctionTarget] = useState<{ id: string; username: string | null } | null>(null);

  function run(action: () => Promise<{ ok: true } | { ok: false; error: "notFound" }>, successKey: string) {
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        toast.error(t("error.notFound"));
        return;
      }
      router.refresh();
      toast.success(t(successKey));
    });
  }

  function handleDelete() {
    if (!deleting) return;
    const target = deleting;
    setDeleting(null);
    run(() => deleteForumMessage(target.id), "deleteSuccess");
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
              <TableHead>{t("columnThread")}</TableHead>
              <TableHead>{t("columnAuthor")}</TableHead>
              <TableHead>{t("columnMessage")}</TableHead>
              {head("createdAt", t("columnCreatedAt"))}
              {head("status", t("columnStatus"))}
              <TableHead className="text-right">{t("columnActions")}</TableHead>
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
              <TableRow key={row.id} className={cn(row.status === "deleted" && "opacity-60")}>
                <TableCell>
                  <div className="flex flex-col gap-1">
                    <Badge variant={CATEGORY_VARIANTS[row.threadCategory] ?? "secondary"}>
                      {t.has(`category.${row.threadCategory}`) ? t(`category.${row.threadCategory}`) : row.threadCategory}
                    </Badge>
                    {row.threadTitle && <span className="max-w-48 truncate text-xs text-muted-foreground">{row.threadTitle}</span>}
                  </div>
                </TableCell>
                <TableCell className="text-sm font-medium">
                  {row.userId ? (
                    <Link href={`/admin/users/${row.userId}`} className="hover:underline">
                      {row.username ?? t("unknownUser")}
                    </Link>
                  ) : (
                    (row.username ?? t("unknownUser"))
                  )}
                </TableCell>
                <TableCell className="max-w-80">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm text-muted-foreground" title={row.body}>
                      {row.body}
                    </p>
                    <a
                      href={row.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={t("viewMessageButton")}
                      className="shrink-0 rounded-md text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-px"
                    >
                      <ExternalLink className="size-4" />
                    </a>
                  </div>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  <FormattedDate date={row.createdAt} mode="datetime" />
                </TableCell>
                <TableCell>
                  <ForumMessageStatusBadge status={row.status} />
                </TableCell>
                <TableCell className="text-right">
                  {(canManage || canSanction) && (
                    <div className="flex justify-end gap-2">
                      {canSanction && row.userId && (
                        <Button size="sm" variant="outline" onClick={() => setSanctionTarget({ id: row.userId!, username: row.username })}>
                          <ShieldAlert />
                          {t("sanctionButton")}
                        </Button>
                      )}
                      {canManage && row.status !== "deleted" && row.status !== "hidden" && (
                        <Button size="sm" variant="outline" disabled={isPending} onClick={() => run(() => hideForumMessage(row.id), "hideSuccess")}>
                          <EyeOff />
                          {t("hideButton")}
                        </Button>
                      )}
                      {canManage && row.status === "hidden" && (
                        <Button size="sm" variant="outline" disabled={isPending} onClick={() => run(() => unhideForumMessage(row.id), "unhideSuccess")}>
                          <Eye />
                          {t("unhideButton")}
                        </Button>
                      )}
                      {canManage &&
                        (row.status !== "deleted" ? (
                          <Button size="sm" variant="destructive" disabled={isPending} onClick={() => setDeleting(row)}>
                            <Trash2 />
                            {t("deleteButton")}
                          </Button>
                        ) : (
                          <Button size="sm" variant="outline" disabled={isPending} onClick={() => run(() => restoreForumMessage(row.id), "restoreSuccess")}>
                            <RotateCcw />
                            {t("restoreButton")}
                          </Button>
                        ))}
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminTableCard>

      <AdminConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("deleteButton")}
        description={t("deleteConfirm")}
        confirmLabel={t("deleteButton")}
        cancelLabel={t("cancel")}
        onConfirm={handleDelete}
        destructive
      />

      {canSanction && <SanctionDialog open={sanctionTarget !== null} onOpenChange={(open) => !open && setSanctionTarget(null)} initialUser={sanctionTarget} />}
    </>
  );
}
