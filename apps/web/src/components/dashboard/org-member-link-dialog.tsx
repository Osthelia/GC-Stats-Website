/**
 * GC-Stats - org-member-link-dialog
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
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { UserPicker } from "@/components/admin/user-picker";
import { linkDashboardOrganizationMemberUser, searchUsersForPersonLink, unlinkDashboardOrganizationMemberUser } from "@/actions/dashboard-organizations";
import type { AdminOrganizationMember } from "@/lib/admin-organizations";
import { useGame } from "@/lib/use-game";

/** Links a site account to a roster person, or unlinks the current one. Gated by the separate peopleLinkUser permission. */
export function OrgMemberLinkDialog({
  organizationId,
  member,
  onOpenChange,
}: {
  organizationId: number;
  member: AdminOrganizationMember | null;
  onOpenChange: (open: boolean) => void;
}) {
  const game = useGame();
  const t = useTranslations("dashboard.members");
  const tEdit = useTranslations("admin.organizations.edit");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [picked, setPicked] = useState<{ id: string; username: string | null } | null>(null);
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    setPicked(null);
    setError(undefined);
  }, [member]);

  function run(action: () => ReturnType<typeof linkDashboardOrganizationMemberUser>, successLabel: string) {
    setError(undefined);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        const message = t(`error.${result.error}` as "error.invalid");
        setError(message);
        toast.error(message);
        return;
      }
      onOpenChange(false);
      router.refresh();
      toast.success(successLabel);
    });
  }

  const linked = member?.linkedUserId ?? null;

  // Linked: only an unlink confirmation. Not linked: a picker.
  if (member && linked) {
    return (
      <AdminConfirmDialog
        open
        onOpenChange={onOpenChange}
        title={t("linkedAccountUnlink")}
        description={t("linkedAccountUnlinkConfirm", { username: member.linkedUsername ?? linked, handle: member.handle })}
        confirmLabel={t("linkedAccountUnlink")}
        cancelLabel={tEdit("cancel")}
        onConfirm={() => run(() => unlinkDashboardOrganizationMemberUser(game, organizationId, member.personId), t("linkedAccountUnlink"))}
        pending={isPending}
        destructive
      />
    );
  }

  return (
    <AdminFormDialog
      open={member !== null}
      onOpenChange={onOpenChange}
      title={t("linkedAccountLabel")}
      description={member?.handle}
      submitLabel={t("linkedAccountLink")}
      cancelLabel={tEdit("cancel")}
      onSubmit={() =>
        member && picked && run(() => linkDashboardOrganizationMemberUser(game, organizationId, member.personId, picked.id), t("linkedAccountLink"))
      }
      submitDisabled={!picked}
      pending={isPending}
    >
      <AdminField label={t("linkedAccountLabel")} htmlFor="dashboard-member-link-user" required error={error}>
        <UserPicker
          id="dashboard-member-link-user"
          value={picked}
          onChange={setPicked}
          placeholder={t("linkedAccountPlaceholder")}
          searchPlaceholder={t("linkedAccountSearchPlaceholder")}
          noResultsLabel={t("linkedAccountNoResults")}
          search={(q) => searchUsersForPersonLink(organizationId, q)}
          invalid={!!error}
        />
      </AdminField>
    </AdminFormDialog>
  );
}
