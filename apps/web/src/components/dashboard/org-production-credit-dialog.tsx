/**
 * GC-Stats - org-production-credit-dialog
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
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { CountryFlag } from "@/components/admin/country-flag";
import { PersonPicker } from "@/components/admin/person-picker";
import { ProductionTargetPicker, type SelectedTarget } from "@/components/dashboard/production-target-picker";
import { addProductionCredits, updateProductionCredit, type ProductionCreditFieldErrors } from "@/actions/dashboard-production-credits";
import { searchPeopleForOrganization } from "@/actions/dashboard-organizations";
import { PRODUCTION_CREDIT_ROLES, PRODUCTION_CREDIT_ROLE_OTHER } from "@/lib/production-credit-roles";
import type { OrgProductionCredit } from "@/lib/production-credits-data";
import { useGame } from "@/lib/use-game";

type Person = { id: number; handle: string; countryCode?: string | null; secondaryCountryCode?: string | null };
type FormState = { person: Person | null; targets: SelectedTarget[]; role: string; roleOther: string; titleOverride: string };

/** credit.role is free text (see production-credit-roles.ts), splits it back into a known select value plus the "other" free text field. */
function decodeRole(role: string): { role: string; roleOther: string } {
  if ((PRODUCTION_CREDIT_ROLES as readonly string[]).includes(role)) return { role, roleOther: "" };
  return { role: PRODUCTION_CREDIT_ROLE_OTHER, roleOther: role };
}

function emptyState(): FormState {
  return { person: null, targets: [], role: PRODUCTION_CREDIT_ROLES[0], roleOther: "", titleOverride: "" };
}

function stateFromCredit(credit: OrgProductionCredit): FormState {
  return {
    person: { id: credit.personId, handle: credit.handle, countryCode: credit.countryCode, secondaryCountryCode: credit.secondaryCountryCode },
    targets: [],
    ...decodeRole(credit.role),
    titleOverride: credit.titleOverride ?? "",
  };
}

/** Adds credits (no `credit`, one row per selected target) or edits the role and displayed title of one. The person and target of a credit are fixed once created. */
export function OrgProductionCreditDialog({
  organizationId,
  credit,
  open,
  onOpenChange,
}: {
  organizationId: number;
  credit: OrgProductionCredit | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const game = useGame();
  const t = useTranslations("dashboard.credits");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState<FormState>(emptyState());
  const [errors, setErrors] = useState<ProductionCreditFieldErrors>({});

  useEffect(() => {
    if (open) {
      setForm(credit ? stateFromCredit(credit) : emptyState());
      setErrors({});
    }
  }, [open, credit]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));
  const err = (field: keyof ProductionCreditFieldErrors) => (errors[field] ? t(`error.${errors[field]}` as "error.required") : undefined);
  const idPrefix = credit ? `credit-edit-${credit.id}` : "credit-add";

  const roleOptions = [
    ...PRODUCTION_CREDIT_ROLES.map((r) => ({ value: r, label: t(`role.${r}` as "role.caster") })),
    { value: PRODUCTION_CREDIT_ROLE_OTHER, label: t("role.other") },
  ];

  function handleSubmit() {
    setErrors({});
    startTransition(async () => {
      if (credit) {
        const result = await updateProductionCredit(game, organizationId, credit.id, {
          role: form.role,
          roleOther: form.roleOther,
          titleOverride: form.titleOverride,
        });
        if (!result.ok) {
          setErrors(result.fieldErrors);
          return;
        }
        toast.success(t("saveSuccess"));
      } else {
        const result = await addProductionCredits(game, organizationId, {
          personId: form.person?.id ?? null,
          role: form.role,
          roleOther: form.roleOther,
          titleOverride: form.titleOverride,
          targets: form.targets.map((x) => ({ scope: x.scope, id: x.id })),
        });
        if (!result.ok) {
          setErrors(result.fieldErrors);
          return;
        }
        toast.success(t("addSuccess", { created: result.created }));
        if (result.skipped > 0) toast.info(t("addSkipped", { skipped: result.skipped }));
      }
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <AdminFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={credit ? t("editTitle", { handle: credit.handle }) : t("addTitle")}
      description={credit ? t("editDescription") : t("hint")}
      submitLabel={credit ? t("save") : t("addSubmit", { count: form.targets.length })}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
      size={credit ? "md" : "lg"}
    >
      {credit ? (
        <div className="flex items-center gap-2 rounded-xl bg-muted/40 px-3 py-2 text-sm font-medium">
          <CountryFlag code={credit.countryCode} secondaryCode={credit.secondaryCountryCode} className="size-3.5 shrink-0" />
          {credit.handle}
        </div>
      ) : (
        <AdminField label={t("personLabel")} htmlFor={`${idPrefix}-person`} required error={err("person")}>
          <PersonPicker
            id={`${idPrefix}-person`}
            value={form.person}
            onChange={(person) => set("person", person)}
            placeholder={t("personPlaceholder")}
            searchPlaceholder={t("personSearchPlaceholder")}
            noResultsLabel={t("personNoResults")}
            search={(q) => searchPeopleForOrganization(game, organizationId, q)}
            invalid={!!errors.person}
          />
        </AdminField>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AdminField label={t("roleLabel")} htmlFor={`${idPrefix}-role`} required error={err("role")}>
          <AdminSelectField
            id={`${idPrefix}-role`}
            invalid={!!errors.role}
            value={form.role}
            options={roleOptions}
            onValueChange={(next) => set("role", next)}
          />
        </AdminField>

        {form.role === PRODUCTION_CREDIT_ROLE_OTHER && (
          <AdminField label={t("roleOtherLabel")} htmlFor={`${idPrefix}-role-other`} required error={err("roleOther")}>
            <Input id={`${idPrefix}-role-other`} value={form.roleOther} onChange={(e) => set("roleOther", e.target.value)} aria-invalid={!!errors.roleOther} />
          </AdminField>
        )}

        <AdminField label={t("titleOverrideLabel")} htmlFor={`${idPrefix}-title`} error={err("titleOverride")}>
          <Input
            id={`${idPrefix}-title`}
            value={form.titleOverride}
            onChange={(e) => set("titleOverride", e.target.value)}
            placeholder={t("titleOverridePlaceholder")}
            aria-invalid={!!errors.titleOverride}
          />
        </AdminField>
      </div>

      {!credit && (
        <AdminField label={t("targetsLabel")} htmlFor={`${idPrefix}-targets`} required error={err("targets")}>
          <div id={`${idPrefix}-targets`}>
            <ProductionTargetPicker
              organizationId={organizationId}
              value={form.targets}
              onChange={(targets) => set("targets", targets)}
              invalid={!!errors.targets}
            />
          </div>
        </AdminField>
      )}
    </AdminFormDialog>
  );
}
