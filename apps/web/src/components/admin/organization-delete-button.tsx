/**
 * GC-Stats - organization-delete-button
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Trash2Icon } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { deleteOrganization } from "@/actions/admin-organizations";

export function OrganizationDeleteButton({ organizationId, organizationName }: { organizationId: number; organizationName: string }) {
  const t = useTranslations("admin.organizations.edit");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);

  function handleDelete() {
    startTransition(async () => {
      const result = await deleteOrganization(organizationId);
      if (!result.ok) {
        setConfirmOpen(false);
        toast.error(t(`deleteError.${result.error}`));
        return;
      }
      toast.success(t("deleteSuccess"));
      router.push("/admin/organizations");
    });
  }

  return (
    <>
      <Button variant="outline" disabled={isPending} onClick={() => setConfirmOpen(true)} className="text-destructive hover:text-destructive">
        <Trash2Icon />
        {t("delete")}
      </Button>
      <AdminConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("confirmTitle")}
        description={t("deleteConfirm", { name: organizationName })}
        confirmLabel={t("delete")}
        cancelLabel={t("cancel")}
        onConfirm={handleDelete}
        pending={isPending}
        destructive
      />
    </>
  );
}
