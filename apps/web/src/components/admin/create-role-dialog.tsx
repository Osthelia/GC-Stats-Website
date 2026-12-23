/**
 * GC-Stats - create-role-dialog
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
import { Input } from "@osthelia/dashboard-ui/components/input";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { createRole } from "@/actions/admin-roles";

export function CreateRoleDialog() {
  const t = useTranslations("admin.roles");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  function handleSubmit() {
    setError(null);
    startTransition(async () => {
      const result = await createRole(name);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOpen(false);
      setName("");
      router.push(`/admin/roles/${result.roleId}`);
      toast.success(t("create.success"));
    });
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>{t("create.button")}</Button>
      <AdminFormDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setName("");
            setError(null);
          }
        }}
        title={t("create.title")}
        description={t("create.description")}
        submitLabel={t("create.submit")}
        cancelLabel={t("create.cancel")}
        onSubmit={handleSubmit}
        pending={isPending}
        submitDisabled={!name.trim()}
        size="sm"
      >
        <AdminField label={t("fieldName")} htmlFor="create-role-name" required error={error ? t(`error.${error}`) : undefined}>
          <Input id="create-role-name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!error} />
        </AdminField>
      </AdminFormDialog>
    </>
  );
}
