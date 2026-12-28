/**
 * GC-Stats - api-keys-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { BarChart3 } from "lucide-react";
import { useRouter, Link } from "@/i18n/navigation";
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
import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { ApiKeyDialog } from "@/components/admin/api-key-dialog";
import { RevealApiKeyDialog } from "@/components/admin/reveal-api-key-dialog";
import { regenerateApiKey, toggleApiKeyActive, deleteApiKey } from "@/actions/admin-api-keys";
import type { AdminApiKeyRow, SortDirection } from "@/lib/admin-api-keys";

type PendingAction = { kind: "regenerate" | "toggle" | "delete"; key: AdminApiKeyRow };

export function ApiKeysPanel({
  keys,
  canManage,
  showUser,
  /** Fixed target user for creation, only relevant when `showUser` is false (scoped to one user's page). */
  userId,
  /** Server sorted column headers (global list), omitted on the user scoped panel which has too few rows to need sorting. */
  sortable,
  /** Omitted on the user scoped panel, same reasoning as `sortable`. */
  pagination,
  search,
}: {
  keys: AdminApiKeyRow[];
  canManage: boolean;
  showUser: boolean;
  userId?: string;
  sortable?: { pathname: string; sort: string; direction: SortDirection; query: Record<string, string> };
  pagination?: { page: number; totalPages: number; total: number };
  /** Search bar in the table header, omitted to hide it. */
  search?: { placeholder: string; value: string };
}) {
  const t = useTranslations("admin.apiKeys");
  const router = useRouter();
  const [editing, setEditing] = useState<AdminApiKeyRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [revealKey, setRevealKey] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<PendingAction | null>(null);
  const [isPending, startTransition] = useTransition();

  const head = (col: string, label: string) =>
    sortable ? (
      <AdminSortHead
        pathname={sortable.pathname}
        col={col}
        label={label}
        currentSort={sortable.sort}
        currentDirection={sortable.direction}
        query={sortable.query}
      />
    ) : (
      <TableHead>{label}</TableHead>
    );

  function handleConfirm() {
    if (!confirming) return;
    const { kind, key } = confirming;
    startTransition(async () => {
      if (kind === "regenerate") {
        const result = await regenerateApiKey(key.id);
        setConfirming(null);
        if (!result.ok) {
          toast.error(t("error.notFound"));
          return;
        }
        setRevealKey(result.plainKey);
        return;
      }
      const result = kind === "toggle" ? await toggleApiKeyActive(key.id, !key.isActive) : await deleteApiKey(key.id);
      setConfirming(null);
      if (!result.ok) {
        toast.error(t("error.notFound"));
        return;
      }
      router.refresh();
      toast.success(kind === "delete" ? t("deleteSuccess") : key.isActive ? t("deactivateSuccess") : t("activateSuccess"));
    });
  }

  function handleToggle(key: AdminApiKeyRow) {
    // Activating is harmless, only deactivating asks for a confirmation.
    if (key.isActive) {
      setConfirming({ kind: "toggle", key });
      return;
    }
    startTransition(async () => {
      const result = await toggleApiKeyActive(key.id, true);
      if (!result.ok) {
        toast.error(t("error.notFound"));
        return;
      }
      router.refresh();
      toast.success(t("activateSuccess"));
    });
  }

  const confirmCopy = confirming
    ? {
        regenerate: { title: t("regenerateButton"), text: t("regenerateConfirm", { name: confirming.key.clientName }) },
        toggle: { title: t("deactivateButton"), text: t("deactivateConfirm", { name: confirming.key.clientName }) },
        delete: { title: t("deleteButton"), text: t("deleteConfirm", { name: confirming.key.clientName }) },
      }[confirming.kind]
    : null;

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold">{t("heading")}</h2>

      <AdminTableCard
        actions={canManage && <Button onClick={() => setCreating(true)}>{t("createButton")}</Button>}
        search={
          search && {
            searchPlaceholder: search.placeholder,
            searchValue: search.value,
            query: sortable ? { sort: sortable.sort, direction: sortable.direction } : {},
          }
        }
        pager={pagination && sortable ? { pathname: sortable.pathname, ...pagination, query: sortable.query } : undefined}
      >
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              {showUser && head("user", t("columnUser"))}
              {head("clientName", t("columnClientName"))}
              <TableHead>{t("columnKey")}</TableHead>
              <TableHead>{t("columnRateLimit")}</TableHead>
              <TableHead>{t("columnRequests")}</TableHead>
              {head("status", t("columnStatus"))}
              <TableHead className="text-right" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {keys.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={showUser ? 7 : 6} className="h-24 text-center text-muted-foreground">
                  {t("empty")}
                </TableCell>
              </TableRow>
            )}
            {keys.map((key) => (
              <TableRow key={key.id}>
                {showUser && (
                  <TableCell>
                    {key.userId ? (
                      <Link href={`/admin/users/${key.userId}`} className="font-medium hover:underline">
                        {key.username ?? key.email ?? key.userId}
                      </Link>
                    ) : (
                      <Link href={`/admin/organizations/${key.organizationId}`} className="font-medium hover:underline">
                        {key.organizationName}
                      </Link>
                    )}
                  </TableCell>
                )}
                <TableCell className="font-medium">{key.clientName}</TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">{key.keyHashPreview}…</TableCell>
                <TableCell className="text-muted-foreground">{key.kind === "public" ? t("publicRateLimit") : (key.rateLimit ?? t("noRateLimit"))}</TableCell>
                <TableCell className="text-muted-foreground">{key.requestCount}</TableCell>
                <TableCell>
                  <ActiveStatusBadge active={key.isActive} activeLabel={t("statusActive")} inactiveLabel={t("statusInactive")} />
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2">
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/admin/api-keys/${key.id}`}>
                        <BarChart3 />
                        {t("statsButton")}
                      </Link>
                    </Button>
                    {canManage && (
                      <>
                        <Button variant="outline" size="sm" disabled={isPending} onClick={() => setEditing(key)}>
                          {t("editButton")}
                        </Button>
                        <Button variant="outline" size="sm" disabled={isPending} onClick={() => setConfirming({ kind: "regenerate", key })}>
                          {t("regenerateButton")}
                        </Button>
                        {(key.kind === "public" || !key.isActive) && (
                          <Button variant="outline" size="sm" disabled={isPending} onClick={() => handleToggle(key)}>
                            {key.isActive ? t("deactivateButton") : t("activateButton")}
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isPending}
                          onClick={() => setConfirming({ kind: "delete", key })}
                          className="text-destructive hover:text-destructive"
                        >
                          {t("deleteButton")}
                        </Button>
                      </>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminTableCard>

      <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && !isPending && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmCopy?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirmCopy?.text}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={isPending}
              onClick={(e) => {
                e.preventDefault();
                handleConfirm();
              }}
            >
              {confirmCopy?.title}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ApiKeyDialog apiKey={editing} open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} />
      <ApiKeyDialog
        apiKey={null}
        userId={userId}
        open={creating}
        onOpenChange={setCreating}
        onCreated={(plainKey) => {
          setRevealKey(plainKey);
          toast.success(t("createSuccess"));
        }}
      />
      <RevealApiKeyDialog plainKey={revealKey} onClose={() => setRevealKey(null)} />
    </div>
  );
}
