/**
 * GC-Stats - about-team-category-dialog
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { saveAboutTeamCategory, type CategoryFieldErrors } from "@/actions/admin-about-team";
import type { AboutTeamCategoryRow } from "@/lib/admin-about-team";

type FormState = { key: string; labelFr: string; labelEn: string; order: string };

function emptyState(): FormState {
  return { key: "", labelFr: "", labelEn: "", order: "0" };
}

function stateFromCategory(category: AboutTeamCategoryRow): FormState {
  return { key: category.key, labelFr: category.label.fr ?? "", labelEn: category.label.en ?? "", order: String(category.order) };
}

export function AboutTeamCategoryDialog({
  category,
  open,
  onOpenChange,
}: {
  category: AboutTeamCategoryRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("admin.about.team.categories");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<CategoryFieldErrors>({});
  const [form, setForm] = useState<FormState>(emptyState());

  useEffect(() => {
    if (open) {
      setForm(category ? stateFromCategory(category) : emptyState());
      setFieldErrors({});
    }
  }, [open, category]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  function handleSubmit() {
    setFieldErrors({});
    startTransition(async () => {
      const result = await saveAboutTeamCategory({ ...form, isNew: category === null });
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      onOpenChange(false);
      router.refresh();
      toast.success(t("saveSuccess"));
    });
  }

  const err = (field: keyof CategoryFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}`) : undefined);

  return (
    <AdminFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={category ? t("editTitle", { key: category.key }) : t("createTitle")}
      description={category ? t("editDescription") : t("createDescription")}
      submitLabel={isPending ? t("saving") : t("save")}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
    >
      {!category && (
        <AdminField label={t("fieldKey")} htmlFor="atc-key" required error={err("key")} hint={t("fieldKeyHint")}>
          <Input id="atc-key" value={form.key} onChange={(e) => set("key", e.target.value)} aria-invalid={!!fieldErrors.key} />
        </AdminField>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AdminField label={t("fieldLabelFr")} htmlFor="atc-label-fr" required error={err("labelFr")}>
          <Input id="atc-label-fr" value={form.labelFr} onChange={(e) => set("labelFr", e.target.value)} aria-invalid={!!fieldErrors.labelFr} />
        </AdminField>
        <AdminField label={t("fieldLabelEn")} htmlFor="atc-label-en" required error={err("labelEn")}>
          <Input id="atc-label-en" value={form.labelEn} onChange={(e) => set("labelEn", e.target.value)} aria-invalid={!!fieldErrors.labelEn} />
        </AdminField>
      </div>

      <AdminField label={t("fieldOrder")} htmlFor="atc-order" error={err("order")}>
        <Input id="atc-order" type="number" min="0" value={form.order} onChange={(e) => set("order", e.target.value)} aria-invalid={!!fieldErrors.order} />
      </AdminField>
    </AdminFormDialog>
  );
}
