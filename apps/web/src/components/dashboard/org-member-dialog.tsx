/**
 * GC-Stats - org-member-dialog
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
import { DateInput } from "@osthelia/dashboard-ui/components/date-input";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { CountryFlag } from "@/components/admin/country-flag";
import { PersonPicker } from "@/components/admin/person-picker";
import { CreatePersonDialog } from "@/components/dashboard/create-person-dialog";
import {
  addDashboardOrganizationMember,
  hasOpenDashboardOrganizationMemberConflict,
  searchPeopleForNewOrganizationMember,
  updateDashboardOrganizationMember,
  type AddMemberFieldErrors,
  type MemberEntryFieldErrors,
} from "@/actions/dashboard-organizations";
import { ORGANIZATION_MEMBER_ROLES } from "@/lib/organization-roles";
import type { AdminOrganizationMember } from "@/lib/admin-organizations";
import { useGame } from "@/lib/use-game";

type MemberRole = (typeof ORGANIZATION_MEMBER_ROLES)[number];
type Person = { id: number; handle: string; countryCode?: string | null; secondaryCountryCode?: string | null };
type FormState = { person: Person | null; role: MemberRole; from: string; until: string };

const today = () => new Date().toISOString().slice(0, 10);

function emptyState(): FormState {
  return { person: null, role: "owner", from: today(), until: "" };
}

function stateFromMember(member: AdminOrganizationMember): FormState {
  return {
    person: { id: member.personId, handle: member.handle, countryCode: member.countryCode, secondaryCountryCode: member.secondaryCountryCode },
    role: member.role as MemberRole,
    from: member.since ?? today(),
    until: member.until ?? "",
  };
}

/** Dashboard sibling of admin's OrganizationMemberDialog: adds a roster member (no `member`) or edits one, scoped to this organization's own permissions. */
export function OrgMemberDialog({
  organizationId,
  member,
  open,
  onOpenChange,
  canCreatePerson,
}: {
  organizationId: number;
  member: AdminOrganizationMember | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canCreatePerson: boolean;
}) {
  const game = useGame();
  const t = useTranslations("admin.organizations.edit");
  const tMembers = useTranslations("dashboard.members");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState<FormState>(emptyState());
  const [errors, setErrors] = useState<AddMemberFieldErrors & MemberEntryFieldErrors>({});
  const [confirmingClose, setConfirmingClose] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(member ? stateFromMember(member) : emptyState());
      setErrors({});
    }
  }, [open, member]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));
  const err = (field: keyof (AddMemberFieldErrors & MemberEntryFieldErrors)) => (errors[field] ? t(`error.${errors[field]}` as "error.invalid") : undefined);
  const idPrefix = member ? `dashboard-member-edit-${member.membershipId}` : "dashboard-member-add";

  function save(confirmClose: boolean) {
    setErrors({});
    startTransition(async () => {
      const result = member
        ? await updateDashboardOrganizationMember(game, organizationId, member.membershipId, form.role, form.from, form.until, confirmClose)
        : await addDashboardOrganizationMember(game, organizationId, form.person?.id ?? null, form.role, form.from, form.until, confirmClose);
      setConfirmingClose(false);
      if (!result.ok) {
        setErrors(result.fieldErrors);
        return;
      }
      onOpenChange(false);
      router.refresh();
      toast.success(member ? tMembers("saveSuccess") : tMembers("addSuccess"));
    });
  }

  // An ongoing entry closes the open one of the same role: ask before doing it.
  function handleSubmit() {
    const personId = member?.personId ?? form.person?.id ?? null;
    if (form.until || personId === null) return save(false);
    startTransition(async () => {
      const conflict = await hasOpenDashboardOrganizationMemberConflict(game, organizationId, personId, form.role, member?.membershipId);
      if (conflict) setConfirmingClose(true);
      else save(false);
    });
  }

  return (
    <>
      <AdminFormDialog
        open={open}
        onOpenChange={onOpenChange}
        title={member ? t("memberEditTitle", { handle: member.handle }) : t("memberAddTitle")}
        description={member ? t("memberEditDescription") : t("memberAddDescription")}
        submitLabel={member ? t("save") : t("memberAddSubmit")}
        cancelLabel={t("cancel")}
        onSubmit={handleSubmit}
        pending={isPending}
      >
        {member ? (
          <div className="flex items-center gap-2 rounded-xl bg-muted/40 px-3 py-2 text-sm font-medium">
            <CountryFlag code={member.countryCode} secondaryCode={member.secondaryCountryCode} className="size-3.5 shrink-0" />
            {member.handle}
          </div>
        ) : (
          <AdminField label={t("memberAddPersonLabel")} htmlFor={`${idPrefix}-person`} required error={err("person")}>
            <div className="flex items-center gap-2">
              <PersonPicker
                id={`${idPrefix}-person`}
                value={form.person}
                onChange={(person) => set("person", person)}
                placeholder={t("memberAddPersonPlaceholder")}
                searchPlaceholder={t("memberAddPersonSearchPlaceholder")}
                noResultsLabel={t("memberAddPersonNoResults")}
                search={(q) => searchPeopleForNewOrganizationMember(game, organizationId, q)}
                invalid={!!errors.person}
              />
              {canCreatePerson && <CreatePersonDialog organizationId={organizationId} onCreated={(person) => set("person", person)} />}
            </div>
          </AdminField>
        )}

        <AdminField label={t("memberAddRole")} htmlFor={`${idPrefix}-role`} required error={err("role")}>
          <AdminSelectField
            id={`${idPrefix}-role`}
            invalid={!!errors.role}
            value={form.role}
            options={ORGANIZATION_MEMBER_ROLES.map((r) => ({ value: r, label: t(`role.${r}` as "role.owner") }))}
            onValueChange={(next) => set("role", next as MemberRole)}
          />
        </AdminField>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <AdminField label={t("memberAddFromLabel")} htmlFor={`${idPrefix}-from`} required error={err("from")}>
            <DateInput id={`${idPrefix}-from`} value={form.from} onChange={(v) => set("from", v)} aria-invalid={!!errors.from} />
          </AdminField>
          <AdminField label={t("memberAddUntilLabel")} htmlFor={`${idPrefix}-until`} error={err("until")}>
            <DateInput id={`${idPrefix}-until`} value={form.until} onChange={(v) => set("until", v)} aria-invalid={!!errors.until} />
          </AdminField>
        </div>
      </AdminFormDialog>
      <AdminConfirmDialog
        open={confirmingClose}
        onOpenChange={setConfirmingClose}
        title={t("memberConflictTitle")}
        description={t("memberConflictDescription", { handle: member?.handle ?? form.person?.handle ?? "", role: t(`role.${form.role}` as "role.owner") })}
        confirmLabel={t("memberConflictConfirm")}
        cancelLabel={t("cancel")}
        onConfirm={() => save(true)}
        pending={isPending}
      />
    </>
  );
}
