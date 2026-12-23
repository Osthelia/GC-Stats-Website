/**
 * GC-Stats - role-delete-button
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
import { Button } from "@osthelia/dashboard-ui/components/button";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { deleteRole } from "@/actions/admin-roles";

export function RoleDeleteButton({ roleId, roleName }: { roleId: number; roleName: string }) {
  const t = useTranslations("admin.roles");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [confirming, setConfirming] = useState(false);

  function handleDelete() {
    startTransition(async () => {
      const result = await deleteRole(roleId);
      if (!result.ok) {
        setConfirming(false);
        toast.error(t(`error.${result.error}`));
        return;
      }
      toast.success(t("deleteSuccess"));
      router.push("/admin/roles");
    });
  }

  return (
    <>
      <Button variant="outline" size="sm" disabled={isPending} onClick={() => setConfirming(true)} className="text-destructive hover:text-destructive">
        {t("delete")}
      </Button>
      <AdminConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t("delete")}
        description={t("deleteConfirm", { name: roleName })}
        confirmLabel={t("delete")}
        cancelLabel={t("create.cancel")}
        onConfirm={handleDelete}
        pending={isPending}
        destructive
      />
    </>
  );
}
