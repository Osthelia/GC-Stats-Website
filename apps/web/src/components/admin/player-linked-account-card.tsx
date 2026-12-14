/**
 * GC-Stats - player-linked-account-card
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
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { UserPicker } from "@/components/admin/user-picker";
import { linkUserToPlayer, unlinkUserFromPlayer } from "@/actions/admin-players";
import type { AdminLinkedUser } from "@/lib/admin-players";
import { useGame } from "@/lib/use-game";

export function PlayerLinkedAccountCard({ playerId, linkedUser, canEdit }: { playerId: number; linkedUser: AdminLinkedUser | null; canEdit: boolean }) {
  const game = useGame();
  const t = useTranslations("admin.players.edit");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [picked, setPicked] = useState<{ id: string; username: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unlinkConfirmOpen, setUnlinkConfirmOpen] = useState(false);

  function handleLink() {
    if (!picked) return;
    setError(null);
    startTransition(async () => {
      const result = await linkUserToPlayer(game, playerId, picked.id);
      if (!result.ok) {
        setError(t(`error.${result.error}` as "error.invalid"));
        return;
      }
      setPicked(null);
      toast.success(t("linkedAccountLinked"));
      router.refresh();
    });
  }

  function confirmUnlink() {
    startTransition(async () => {
      const result = await unlinkUserFromPlayer(game, playerId);
      setUnlinkConfirmOpen(false);
      if (!result.ok) {
        toast.error(t(`error.${result.error}` as "error.invalid"));
        return;
      }
      toast.success(t("linkedAccountUnlinked"));
      router.refresh();
    });
  }

  return (
    <AdminSectionCard title={t("sectionLinkedAccount")} contentClassName="flex flex-col gap-3">
      {linkedUser ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-border/60 px-3 py-2">
          <div className="flex min-w-0 flex-col">
            <span className="truncate font-medium">{linkedUser.username ?? "-"}</span>
            {linkedUser.email && <span className="truncate text-xs text-muted-foreground">{linkedUser.email}</span>}
          </div>
          {canEdit && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPending}
              onClick={() => setUnlinkConfirmOpen(true)}
              className="text-destructive hover:text-destructive"
            >
              {t("linkedAccountUnlink")}
            </Button>
          )}
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{t("linkedAccountNone")}</p>
          {canEdit && (
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <UserPicker
                  value={picked}
                  onChange={setPicked}
                  placeholder={t("linkedAccountPlaceholder")}
                  searchPlaceholder={t("linkedAccountSearchPlaceholder")}
                  noResultsLabel={t("linkedAccountNoResults")}
                />
              </div>
              <Button type="button" variant="outline" disabled={isPending || !picked} onClick={handleLink}>
                {isPending && <Spinner />}
                {t("linkedAccountLink")}
              </Button>
            </div>
          )}
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
        </>
      )}

      {linkedUser && (
        <AdminConfirmDialog
          open={unlinkConfirmOpen}
          onOpenChange={setUnlinkConfirmOpen}
          title={t("confirmTitle")}
          description={t("linkedAccountUnlinkConfirm", { username: linkedUser.username ?? linkedUser.email ?? linkedUser.id })}
          confirmLabel={t("linkedAccountUnlink")}
          cancelLabel={t("cancel")}
          onConfirm={confirmUnlink}
          pending={isPending}
          destructive
        />
      )}
    </AdminSectionCard>
  );
}
