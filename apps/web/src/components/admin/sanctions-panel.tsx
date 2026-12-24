/**
 * GC-Stats - sanctions-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PlusIcon, Undo2 } from "lucide-react";
import { useRouter, Link } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminSortHead } from "@/components/admin/admin-sort-head";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import type { AdminListFilterDef } from "@/components/admin/admin-list-toolbar";
import { SanctionTypeBadge } from "@/components/admin/sanction-type-badge";
import { SanctionStatusBadge } from "@/components/admin/sanction-status-badge";
import { SanctionDialog } from "@/components/admin/sanction-dialog";
import { FormattedDate } from "@/components/formatted-date";
import { revokeSanction } from "@/actions/admin-sanctions";
import { cn } from "@/lib/utils";
import { GAME_INFO } from "@gc-stats/db/game";
import type { AdminSanctionRow, SortDirection } from "@/lib/admin-sanctions";

/** Table of the sanctions: search and filters in the card header, issue button on the right, sortable columns, pager in the footer. */
export function SanctionsPanel({
  rows,
  canManage,
  sortable,
  pagination,
  search,
}: {
  rows: AdminSanctionRow[];
  canManage: boolean;
  sortable: { pathname: string; sort: string; direction: SortDirection; query: Record<string, string> };
  pagination: { page: number; totalPages: number; total: number };
  search: { placeholder: string; value: string; filters?: AdminListFilterDef[] };
}) {
  const t = useTranslations("admin.sanctions");
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<AdminSanctionRow | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleRevoke() {
    if (!revoking) return;
    const row = revoking;
    startTransition(async () => {
      const result = await revokeSanction(row.id);
      setRevoking(null);
      if (!result.ok) {
        toast.error(t(`error.${result.error}`));
        return;
      }
      router.refresh();
      toast.success(t("revokeSuccess"));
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
        actions={
          canManage ? (
            <Button onClick={() => setCreating(true)}>
              <PlusIcon />
              {t("createButton")}
            </Button>
          ) : undefined
        }
        pager={{ pathname: sortable.pathname, ...pagination, query: sortable.query }}
      >
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead>{t("columnTarget")}</TableHead>
              {head("type", t("columnType"))}
              <TableHead>{t("columnReason")}</TableHead>
              {head("startsAt", t("columnStartsAt"))}
              <TableHead>{t("columnEndsAt")}</TableHead>
              {head("status", t("columnStatus"))}
              <TableHead className="text-right" />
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
              <TableRow key={row.id} className={cn(row.status === "active" && row.type === "ban" && "bg-destructive/5")}>
                <TableCell>
                  <div className="flex flex-col">
                    {row.userId ? (
                      <Link href={`/admin/users/${row.userId}`} className="w-fit font-medium underline-offset-4 hover:underline focus-visible:underline">
                        {row.username ?? t("unknownTarget")}
                      </Link>
                    ) : row.teamId ? (
                      <Link
                        href={`/admin/${row.teamGame ?? "valorant"}/teams/${row.teamId}`}
                        className="w-fit font-medium underline-offset-4 hover:underline focus-visible:underline"
                      >
                        {row.teamName ?? t("unknownTarget")}
                      </Link>
                    ) : (
                      <span className="font-medium">{t("unknownTarget")}</span>
                    )}
                    <span className="text-xs text-muted-foreground">
                      {row.teamId ? (row.teamGame ? `${t("targetTeam")} · ${GAME_INFO[row.teamGame].shortName}` : t("targetTeam")) : t("targetUser")}
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <SanctionTypeBadge type={row.type} />
                </TableCell>
                <TableCell className="max-w-64">
                  <p className="truncate text-sm text-muted-foreground" title={row.reason}>
                    {row.reason}
                  </p>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  <FormattedDate date={row.startsAt} mode="datetime" />
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {row.endsAt ? <FormattedDate date={row.endsAt} mode="datetime" /> : t("noExpiry")}
                </TableCell>
                <TableCell>
                  <SanctionStatusBadge status={row.status} />
                </TableCell>
                <TableCell className="text-right">
                  {canManage && row.status !== "revoked" ? (
                    <Button size="sm" variant="outline" disabled={isPending} onClick={() => setRevoking(row)}>
                      <Undo2 />
                      {t("revokeButton")}
                    </Button>
                  ) : (
                    row.revokedByUsername && <span className="text-xs text-muted-foreground">{t("revokedBy", { username: row.revokedByUsername })}</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminTableCard>

      <SanctionDialog open={creating} onOpenChange={setCreating} />

      <AdminConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => !open && setRevoking(null)}
        title={t("revokeTitle")}
        description={t("revokeConfirm")}
        confirmLabel={t("revokeButton")}
        cancelLabel={t("cancel")}
        onConfirm={handleRevoke}
        pending={isPending}
        destructive
      />
    </>
  );
}
