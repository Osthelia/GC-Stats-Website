/**
 * GC-Stats - partner-accounts-panel
 *
 * Grant, change and remove partner API access with its global rate limit.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { DataTable, SortHeader, type ColumnDef } from "@osthelia/dashboard-ui/components/data-table";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { OwnerPicker } from "@/components/admin/owner-picker";
import { removePartnerAccount, savePartnerAccount } from "@/actions/admin-api-keys";
import type { ApiKeyOwner } from "@/lib/partner-api/accounts";
import type { AdminPartnerAccountRow } from "@/lib/admin-partner-accounts";

/** Mounted only while open. `account` null grants access to a new owner. */
function PartnerAccountDialog({ account, onClose }: { account: AdminPartnerAccountRow | null; onClose: () => void }) {
  const t = useTranslations("admin.partnerAccounts");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [pickedOwner, setPickedOwner] = useState<ApiKeyOwner | null>(null);
  const [ownerError, setOwnerError] = useState(false);
  const [rateLimit, setRateLimit] = useState(account?.rateLimit?.toString() ?? "");
  const [rateLimitError, setRateLimitError] = useState(false);

  function handleSubmit() {
    setOwnerError(false);
    setRateLimitError(false);
    const owner = account?.owner ?? pickedOwner;
    if (!owner) {
      setOwnerError(true);
      return;
    }
    startTransition(async () => {
      const result = await savePartnerAccount(owner, rateLimit, account ? "edit" : "create");
      if (!result.ok) {
        if (result.error) toast.error(t(`error.${result.error}`));
        setRateLimitError(!!result.fieldErrors.rateLimit);
        return;
      }
      onClose();
      router.refresh();
      toast.success(t("saveSuccess"));
    });
  }

  return (
    <AdminFormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={account ? t("editTitle", { name: account.ownerName }) : t("createTitle")}
      description={t("dialogDescription")}
      submitLabel={t("save")}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
    >
      {!account && <OwnerPicker onChange={setPickedOwner} invalid={ownerError} />}
      <AdminField label={t("fieldRateLimit")} htmlFor="pa-rate-limit" error={rateLimitError ? t("error.invalid") : undefined} hint={t("fieldRateLimitHint")}>
        <Input id="pa-rate-limit" type="number" min="1" value={rateLimit} onChange={(e) => setRateLimit(e.target.value)} aria-invalid={rateLimitError} />
      </AdminField>
    </AdminFormDialog>
  );
}

export function PartnerAccountsPanel({ accounts, canManage }: { accounts: AdminPartnerAccountRow[]; canManage: boolean }) {
  const t = useTranslations("admin.partnerAccounts");
  const router = useRouter();
  const [dialog, setDialog] = useState<{ account: AdminPartnerAccountRow | null } | null>(null);
  const [removing, setRemoving] = useState<AdminPartnerAccountRow | null>(null);
  const [isPending, startTransition] = useTransition();

  function confirmRemove() {
    if (!removing) return;
    const { owner } = removing;
    startTransition(async () => {
      const result = await removePartnerAccount(owner);
      setRemoving(null);
      if (!result.ok) {
        toast.error(t("error.notFound"));
        return;
      }
      router.refresh();
      toast.success(t("removeSuccess"));
    });
  }

  const columns = useMemo<ColumnDef<AdminPartnerAccountRow>[]>(
    () => [
      {
        accessorKey: "ownerName",
        header: ({ column }) => <SortHeader column={column}>{t("columnOwner")}</SortHeader>,
        cell: ({ row }) => {
          const { owner, ownerName } = row.original;
          return (
            <Link
              href={owner.type === "user" ? `/admin/users/${owner.userId}` : `/admin/organizations/${owner.organizationId}`}
              className="font-medium hover:underline active:opacity-70"
            >
              {ownerName}
            </Link>
          );
        },
      },
      {
        id: "rateLimit",
        accessorFn: (account) => account.rateLimit ?? Number.MAX_SAFE_INTEGER,
        header: ({ column }) => <SortHeader column={column}>{t("columnRateLimit")}</SortHeader>,
        cell: ({ row }) => <span className="text-muted-foreground">{row.original.rateLimit ?? t("unlimited")}</span>,
      },
      {
        accessorKey: "keyCount",
        header: ({ column }) => <SortHeader column={column}>{t("columnKeys")}</SortHeader>,
        cell: ({ row }) => <span className="text-muted-foreground">{row.original.keyCount}</span>,
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) =>
          canManage && (
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" disabled={isPending} onClick={() => setDialog({ account: row.original })}>
                <PencilIcon />
                {t("editButton")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={isPending}
                onClick={() => setRemoving(row.original)}
                className="text-destructive hover:text-destructive"
              >
                <Trash2Icon />
                {t("removeButton")}
              </Button>
            </div>
          ),
      },
    ],
    [t, canManage, isPending],
  );

  return (
    <div className="flex flex-col gap-3">
      {canManage && (
        <div className="flex justify-end">
          <Button onClick={() => setDialog({ account: null })}>
            <PlusIcon />
            {t("grantButton")}
          </Button>
        </div>
      )}

      <DataTable
        columns={columns}
        data={accounts}
        getRowId={(row) => String(row.id)}
        empty={t("empty")}
        initialSorting={[{ id: "ownerName", desc: false }]}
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

      {dialog && <PartnerAccountDialog account={dialog.account} onClose={() => setDialog(null)} />}

      <AdminConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t("removeButton")}
        description={removing ? t("removeConfirm", { name: removing.ownerName }) : undefined}
        confirmLabel={t("removeButton")}
        cancelLabel={t("cancel")}
        onConfirm={confirmRemove}
        pending={isPending}
        destructive
      />
    </div>
  );
}
