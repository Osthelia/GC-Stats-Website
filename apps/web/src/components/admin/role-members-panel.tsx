/**
 * GC-Stats - role-members-panel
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
import { Avatar, AvatarFallback, AvatarImage } from "@osthelia/dashboard-ui/components/avatar";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { UserPicker } from "@/components/admin/user-picker";
import { addRoleMember, removeRoleMember } from "@/actions/admin-roles";
import type { AdminRoleMember } from "@/lib/admin-roles";

export function RoleMembersPanel({ roleId, initialMembers }: { roleId: number; initialMembers: AdminRoleMember[] }) {
  const t = useTranslations("admin.roles");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [picked, setPicked] = useState<{ id: string; username: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<AdminRoleMember | null>(null);

  function handleAdd() {
    if (!picked) return;
    setError(null);
    startTransition(async () => {
      const result = await addRoleMember(roleId, picked.id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setPicked(null);
      router.refresh();
      toast.success(t("memberAdded"));
    });
  }

  function handleRemove() {
    if (!removing) return;
    const member = removing;
    setError(null);
    startTransition(async () => {
      const result = await removeRoleMember(roleId, member.id);
      setRemoving(null);
      if (!result.ok) {
        toast.error(t(`error.${result.error}`));
        return;
      }
      router.refresh();
      toast.success(t("memberRemoved"));
    });
  }

  return (
    <AdminSectionCard title={t("sectionMembers")} contentClassName="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <UserPicker
          value={picked}
          onChange={setPicked}
          placeholder={t("memberAddPlaceholder")}
          searchPlaceholder={t("memberAddSearchPlaceholder")}
          noResultsLabel={t("memberAddNoResults")}
        />
        <Button variant="outline" size="sm" disabled={isPending || !picked} onClick={handleAdd}>
          {isPending && picked && <Spinner />}
          {t("memberAddSubmit")}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {t(`error.${error}`)}
        </p>
      )}

      {initialMembers.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("membersEmpty")}</p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {initialMembers.map((member) => (
            <div key={member.id} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2">
              <div className="flex items-center gap-2.5">
                <Avatar className="h-7 w-7">
                  <AvatarImage src={member.image ?? undefined} alt="" />
                  <AvatarFallback>{(member.username ?? "?").charAt(0).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="flex flex-col">
                  <span className="font-medium">{member.username ?? "-"}</span>
                  {member.email && <span className="text-xs text-muted-foreground">{member.email}</span>}
                </div>
              </div>
              <Button variant="ghost" size="sm" disabled={isPending} onClick={() => setRemoving(member)} className="text-destructive hover:text-destructive">
                {t("memberRemove")}
              </Button>
            </div>
          ))}
        </div>
      )}

      <AdminConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t("memberRemove")}
        description={removing ? t("memberRemoveConfirm", { username: removing.username ?? removing.email ?? removing.id }) : undefined}
        confirmLabel={t("memberRemove")}
        cancelLabel={t("create.cancel")}
        onConfirm={handleRemove}
        pending={isPending}
        destructive
      />
    </AdminSectionCard>
  );
}
