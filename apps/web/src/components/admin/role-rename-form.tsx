/**
 * GC-Stats - role-rename-form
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
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { AdminField } from "@/components/admin/admin-field";
import { renameRole } from "@/actions/admin-roles";

export function RoleRenameForm({ roleId, initialName }: { roleId: number; initialName: string }) {
  const t = useTranslations("admin.roles");
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleSave() {
    setError(null);
    startTransition(async () => {
      const result = await renameRole(roleId, name);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(t("saveSuccess"));
      router.refresh();
    });
  }

  return (
    <AdminSectionCard title={t("sectionName")} contentClassName="flex flex-col gap-3">
      <AdminField label={t("fieldName")} htmlFor="role-name" required error={error ? t(`error.${error}`) : undefined}>
        <Input id="role-name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!error} />
      </AdminField>
      <div>
        <Button size="sm" onClick={handleSave} disabled={isPending || !name.trim() || name.trim() === initialName}>
          {isPending && <Spinner />}
          {t("save")}
        </Button>
      </div>
    </AdminSectionCard>
  );
}
