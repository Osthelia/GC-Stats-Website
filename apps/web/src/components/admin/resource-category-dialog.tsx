/**
 * GC-Stats - resource-category-dialog
 *
 * Create or edit a resource category. Mounted only while open.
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
import { Input } from "@osthelia/dashboard-ui/components/input";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { saveResourceCategory, type ResourceFieldErrors } from "@/actions/admin-resources";
import { RESOURCE_KEPT_TERMS, type ResourceCategoryRow } from "@/lib/resources";
import { useGame } from "@/lib/use-game";

export function ResourceCategoryDialog({ category, onClose }: { category: ResourceCategoryRow | null; onClose: () => void }) {
  const t = useTranslations("admin.resources");
  const game = useGame();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<ResourceFieldErrors>({});
  const [form, setForm] = useState({
    titleEn: category?.titleEn ?? "",
    order: String(category?.order ?? 0),
  });

  const set = (key: keyof typeof form, value: string) => setForm((prev) => ({ ...prev, [key]: value }));
  const err = (field: keyof ResourceFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}`) : undefined);

  function handleSubmit() {
    setFieldErrors({});
    startTransition(async () => {
      const result = await saveResourceCategory(game, category?.id ?? null, form);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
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
      onOpenChange={(next) => !next && onClose()}
      title={category ? t("editCategory") : t("createCategory")}
      description={t("dialogDescription")}
      submitLabel={isPending ? t("saving") : t("save")}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
    >
      <AdminField
        label={t("fieldTitleEn")}
        htmlFor="rc-title-en"
        required
        error={err("titleEn")}
        hint={t("keepHint", { example: "{Challengers}", names: RESOURCE_KEPT_TERMS.join(", ") })}
      >
        <Input id="rc-title-en" value={form.titleEn} onChange={(e) => set("titleEn", e.target.value)} aria-invalid={!!fieldErrors.titleEn} />
      </AdminField>
      <AdminField label={t("fieldOrder")} htmlFor="rc-order" error={err("order")}>
        <Input id="rc-order" type="number" min="0" value={form.order} onChange={(e) => set("order", e.target.value)} aria-invalid={!!fieldErrors.order} />
      </AdminField>
    </AdminFormDialog>
  );
}
