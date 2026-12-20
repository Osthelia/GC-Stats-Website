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
import { Loader2 } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormField } from "@/components/admin/form-field";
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
    <Dialog open onOpenChange={(next) => !next && !isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{category ? t("editCategory") : t("createCategory")}</DialogTitle>
          <DialogDescription>{t("dialogDescription")}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-2">
          <FormField
            label={t("fieldTitleEn")}
            htmlFor="rc-title-en"
            required
            error={err("titleEn")}
            hint={t("keepHint", { example: "{Challengers}", names: RESOURCE_KEPT_TERMS.join(", ") })}
          >
            <Input id="rc-title-en" value={form.titleEn} onChange={(e) => set("titleEn", e.target.value)} aria-invalid={!!fieldErrors.titleEn} />
          </FormField>
          <FormField label={t("fieldOrder")} htmlFor="rc-order" error={err("order")}>
            <Input id="rc-order" type="number" min="0" value={form.order} onChange={(e) => set("order", e.target.value)} aria-invalid={!!fieldErrors.order} />
          </FormField>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            {t("cancel")}
          </Button>
          <Button onClick={handleSubmit} disabled={isPending}>
            {isPending && <Loader2 className="size-4 animate-spin" />}
            {isPending ? t("saving") : t("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
