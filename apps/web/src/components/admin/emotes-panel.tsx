/**
 * GC-Stats - emotes-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@osthelia/dashboard-ui/components/alert-dialog";
import { AdminSortHead } from "@/components/admin/admin-sort-head";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import type { AdminListFilterDef } from "@/components/admin/admin-list-toolbar";
import { AboutProjectLogo } from "@/components/admin/about-project-logo";
import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { EmoteDialog } from "@/components/admin/emote-dialog";
import { deleteEmote } from "@/actions/admin-emotes";
import type { AdminEmoteRow, SortDirection } from "@/lib/admin-emotes";

export function EmotesPanel({
  emotes,
  canManage,
  sortable,
  pagination,
  existingSources,
  search,
}: {
  emotes: AdminEmoteRow[];
  canManage: boolean;
  sortable: { pathname: string; sort: string; direction: SortDirection; query: Record<string, string> };
  pagination: { page: number; totalPages: number; total: number };
  existingSources: string[];
  search: { placeholder: string; value: string; filters?: AdminListFilterDef[] };
}) {
  const t = useTranslations("admin.emotes");
  const router = useRouter();
  const [editing, setEditing] = useState<AdminEmoteRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<AdminEmoteRow | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleDelete() {
    if (!deleting) return;
    const emote = deleting;
    startTransition(async () => {
      const result = await deleteEmote(emote.id);
      setDeleting(null);
      if (!result.ok) {
        toast.error(t("error.notFound"));
        return;
      }
      router.refresh();
      toast.success(t("deleteSuccess"));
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
    <div className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold">{t("heading")}</h2>

      <AdminTableCard
        actions={canManage && <Button onClick={() => setCreating(true)}>{t("createButton")}</Button>}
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
              {head("name", t("columnName"))}
              {head("source", t("columnSource"))}
              {head("status", t("columnStatus"))}
              <TableHead className="text-right" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {emotes.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                  {t("empty")}
                </TableCell>
              </TableRow>
            )}
            {emotes.map((emote) => (
              <TableRow key={emote.id}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <AboutProjectLogo src={emote.imagePath} alt={emote.name} />
                    <span className="font-medium">{emote.name}</span>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant="outline">{emote.source}</Badge>
                </TableCell>
                <TableCell>
                  <ActiveStatusBadge active={emote.isActive} activeLabel={t("statusActive")} inactiveLabel={t("statusInactive")} />
                </TableCell>
                <TableCell className="text-right">
                  {canManage && (
                    <div className="flex justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => setEditing(emote)}>
                        {t("editButton")}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isPending}
                        onClick={() => setDeleting(emote)}
                        className="text-destructive hover:text-destructive"
                      >
                        {t("deleteButton")}
                      </Button>
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminTableCard>

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && !isPending && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteButton")}</AlertDialogTitle>
            <AlertDialogDescription>{deleting && t("deleteConfirm", { name: deleting.name })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={isPending}
              onClick={(e) => {
                e.preventDefault();
                handleDelete();
              }}
            >
              {t("deleteButton")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <EmoteDialog emote={editing} open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} existingSources={existingSources} />
      <EmoteDialog emote={null} open={creating} onOpenChange={setCreating} existingSources={existingSources} />
    </div>
  );
}
