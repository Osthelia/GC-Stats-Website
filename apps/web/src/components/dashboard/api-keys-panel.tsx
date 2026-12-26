/**
 * GC-Stats - api-keys-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { BarChart3, PencilIcon, PlusIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Link } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { DataTable, SortHeader, type ColumnDef } from "@osthelia/dashboard-ui/components/data-table";
import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { RevealApiKeyDialog } from "@/components/dashboard/reveal-api-key-dialog";
import { PartnerKeyDialog } from "@/components/dashboard/partner-key-dialog";
import { deletePartnerApiKey, regeneratePartnerApiKey } from "@/actions/partner-api-keys";
import type { DashboardApiKeyRow } from "@/lib/dashboard-api-keys";

/** Shared table of self-service API keys, used by both the org-scoped space (/dashboard/{id}/api-keys) and the personal one (/dashboard/api-keys). */
export function ApiKeysPanel({
  keys,
  canManage,
  statsBasePath,
  organizationId,
  hasPartnerAccess,
}: {
  keys: DashboardApiKeyRow[];
  canManage: boolean;
  statsBasePath: string;
  /** `null` for the personal keys. */
  organizationId: number | null;
  /** Without partner access no key can be created. */
  hasPartnerAccess: boolean;
}) {
  const t = useTranslations("dashboard.apiKeys");
  const router = useRouter();
  const [revealKey, setRevealKey] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState<DashboardApiKeyRow | null>(null);
  const [deleting, setDeleting] = useState<DashboardApiKeyRow | null>(null);
  const [dialog, setDialog] = useState<{ apiKey: DashboardApiKeyRow | null } | null>(null);
  const [isPending, startTransition] = useTransition();

  function confirmDelete() {
    if (!deleting) return;
    const key = deleting;
    startTransition(async () => {
      const result = await deletePartnerApiKey(organizationId, key.id);
      setDeleting(null);
      if (!result.ok) {
        toast.error(t("error.notFound"));
        return;
      }
      router.refresh();
      toast.success(t("deleteSuccess"));
    });
  }

  function confirmRegenerate() {
    if (!regenerating) return;
    const key = regenerating;
    startTransition(async () => {
      const result = await regeneratePartnerApiKey(organizationId, key.id);
      setRegenerating(null);
      if (!result.ok) {
        toast.error(t("error.notFound"));
        return;
      }
      setRevealKey(result.plainKey);
    });
  }

  const columns = useMemo<ColumnDef<DashboardApiKeyRow>[]>(
    () => [
      {
        accessorKey: "clientName",
        header: ({ column }) => <SortHeader column={column}>{t("columnClientName")}</SortHeader>,
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <span className="font-medium">{row.original.clientName}</span>
            {row.original.kind === "public" && <Badge variant="outline">{t("kindPublic")}</Badge>}
          </div>
        ),
      },
      {
        accessorKey: "keyHashPreview",
        header: t("columnKey"),
        enableSorting: false,
        cell: ({ row }) => <span className="font-mono text-xs text-muted-foreground">{row.original.keyHashPreview}…</span>,
      },
      {
        id: "rateLimit",
        accessorFn: (key) => (key.kind === "public" ? 0 : (key.rateLimit ?? 0)),
        header: ({ column }) => <SortHeader column={column}>{t("columnRateLimit")}</SortHeader>,
        cell: ({ row }) => (
          <span className="text-muted-foreground">{row.original.kind === "public" ? t("publicRateLimit") : (row.original.rateLimit ?? t("noRateLimit"))}</span>
        ),
      },
      {
        accessorKey: "requestCount",
        header: ({ column }) => <SortHeader column={column}>{t("columnRequests")}</SortHeader>,
        cell: ({ row }) => <span className="text-muted-foreground">{row.original.requestCount}</span>,
      },
      {
        id: "status",
        accessorFn: (key) => (key.isActive ? 1 : 0),
        header: ({ column }) => <SortHeader column={column}>{t("columnStatus")}</SortHeader>,
        cell: ({ row }) => <ActiveStatusBadge active={row.original.isActive} activeLabel={t("statusActive")} inactiveLabel={t("statusInactive")} />,
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href={`${statsBasePath}/${row.original.id}`}>
                <BarChart3 />
                {t("statsButton")}
              </Link>
            </Button>
            {canManage && row.original.kind === "partner" && (
              <>
                <Button variant="outline" size="sm" disabled={isPending} onClick={() => setDialog({ apiKey: row.original })}>
                  <PencilIcon />
                  {t("editButton")}
                </Button>
                <Button variant="outline" size="sm" disabled={isPending} onClick={() => setRegenerating(row.original)}>
                  <RefreshCwIcon />
                  {t("regenerateButton")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isPending}
                  onClick={() => setDeleting(row.original)}
                  className="text-destructive hover:text-destructive"
                >
                  <Trash2Icon />
                  {t("deleteButton")}
                </Button>
              </>
            )}
          </div>
        ),
      },
    ],
    [t, canManage, statsBasePath, isPending],
  );

  return (
    <>
      {canManage && hasPartnerAccess && (
        <div className="flex justify-end">
          <Button onClick={() => setDialog({ apiKey: null })}>
            <PlusIcon />
            {t("createButton")}
          </Button>
        </div>
      )}

      <DataTable
        columns={columns}
        data={keys}
        getRowId={(row) => String(row.id)}
        empty={t("empty")}
        initialSorting={[{ id: "clientName", desc: false }]}
        toolbar={(table) => (
          <Input
            value={(table.getState().globalFilter as string) ?? ""}
            onChange={(e) => table.setGlobalFilter(e.target.value)}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchPlaceholder")}
            className="max-w-64"
          />
        )}
      />

      <RevealApiKeyDialog plainKey={revealKey} onClose={() => setRevealKey(null)} />

      {dialog && <PartnerKeyDialog apiKey={dialog.apiKey} organizationId={organizationId} onClose={() => setDialog(null)} onCreated={setRevealKey} />}

      <AdminConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("deleteButton")}
        description={deleting ? t("deleteConfirm", { name: deleting.clientName }) : undefined}
        confirmLabel={t("deleteButton")}
        cancelLabel={t("cancel")}
        onConfirm={confirmDelete}
        pending={isPending}
        destructive
      />

      <AdminConfirmDialog
        open={regenerating !== null}
        onOpenChange={(open) => !open && setRegenerating(null)}
        title={t("regenerateButton")}
        description={regenerating ? t("regenerateConfirm", { name: regenerating.clientName }) : undefined}
        confirmLabel={t("regenerateButton")}
        cancelLabel={t("cancel")}
        onConfirm={confirmRegenerate}
        pending={isPending}
        destructive
      />
    </>
  );
}
