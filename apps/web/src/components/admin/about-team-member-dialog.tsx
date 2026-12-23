/**
 * GC-Stats - about-team-member-dialog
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
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { saveAboutTeamMemberSettings, type MemberFieldErrors } from "@/actions/admin-about-team";
import type { AboutTeamMemberRow, AboutTeamCategoryRow } from "@/lib/admin-about-team";

const NO_CATEGORY = "__none__";

type FormState = { categoryId: string; displayRoleFr: string; displayRoleEn: string; isVisible: boolean; order: string };

function stateFromMember(member: AboutTeamMemberRow): FormState {
  return {
    categoryId: member.categoryId !== null ? String(member.categoryId) : NO_CATEGORY,
    displayRoleFr: member.displayRole?.fr ?? "",
    displayRoleEn: member.displayRole?.en ?? "",
    isVisible: member.isVisible,
    order: String(member.order),
  };
}

export function AboutTeamMemberDialog({
  member,
  categories,
  open,
  onOpenChange,
}: {
  member: AboutTeamMemberRow | null;
  categories: AboutTeamCategoryRow[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("admin.about.team.members");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<MemberFieldErrors>({});
  const [form, setForm] = useState<FormState>({ categoryId: NO_CATEGORY, displayRoleFr: "", displayRoleEn: "", isVisible: true, order: "0" });

  useEffect(() => {
    if (open && member) {
      setForm(stateFromMember(member));
      setFieldErrors({});
    }
  }, [open, member]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  function handleSubmit() {
    if (!member) return;
    setFieldErrors({});
    startTransition(async () => {
      const result = await saveAboutTeamMemberSettings({
        userId: member.userId,
        categoryId: form.categoryId === NO_CATEGORY ? null : Number(form.categoryId),
        displayRoleFr: form.displayRoleFr,
        displayRoleEn: form.displayRoleEn,
        isVisible: form.isVisible,
        order: form.order,
      });
      if (!result.ok) {
        if ("error" in result) {
          toast.error(t("error.notFound"));
          return;
        }
        setFieldErrors(result.fieldErrors);
        return;
      }
      onOpenChange(false);
      router.refresh();
      toast.success(t("saveSuccess"));
    });
  }

  const err = (field: keyof MemberFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}`) : undefined);
  const categoryOptions = [{ value: NO_CATEGORY, label: t("noCategory") }, ...categories.map((c) => ({ value: String(c.id), label: c.label.fr || c.key }))];

  return (
    <AdminFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={member ? member.name || member.username : ""}
      description={t("editDescription")}
      submitLabel={isPending ? t("saving") : t("save")}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
      submitDisabled={!member}
    >
      <AdminField label={t("fieldCategory")} htmlFor="atm-category">
        <AdminSelectField
          id="atm-category"
          value={form.categoryId}
          onValueChange={(value) => set("categoryId", value || NO_CATEGORY)}
          options={categoryOptions}
        />
      </AdminField>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AdminField label={t("fieldDisplayRoleFr")} htmlFor="atm-role-fr" error={err("displayRoleFr")} hint={t("fieldDisplayRoleHint")}>
          <Input
            id="atm-role-fr"
            value={form.displayRoleFr}
            onChange={(e) => set("displayRoleFr", e.target.value)}
            aria-invalid={!!fieldErrors.displayRoleFr}
          />
        </AdminField>
        <AdminField label={t("fieldDisplayRoleEn")} htmlFor="atm-role-en" error={err("displayRoleEn")}>
          <Input
            id="atm-role-en"
            value={form.displayRoleEn}
            onChange={(e) => set("displayRoleEn", e.target.value)}
            aria-invalid={!!fieldErrors.displayRoleEn}
          />
        </AdminField>
      </div>

      <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2">
        <AdminField label={t("fieldOrder")} htmlFor="atm-order" error={err("order")}>
          <Input id="atm-order" type="number" min="0" value={form.order} onChange={(e) => set("order", e.target.value)} aria-invalid={!!fieldErrors.order} />
        </AdminField>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <Checkbox checked={form.isVisible} onCheckedChange={(checked) => set("isVisible", checked === true)} />
          {t("fieldIsVisible")}
        </label>
      </div>
    </AdminFormDialog>
  );
}
