/**
 * GC-Stats - user-auth-methods-panel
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
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@osthelia/dashboard-ui/components/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@osthelia/dashboard-ui/components/alert-dialog";
import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { adminDisableTwoFactor, adminRevokeUserSessions } from "@/actions/admin-user-detail";
import type { AdminUserAuthMethods } from "@/lib/admin-user-detail";

export function UserAuthMethodsPanel({ userId, methods, canManage }: { userId: string; methods: AdminUserAuthMethods; canManage: boolean }) {
  const t = useTranslations("admin.users.authMethods");
  const router = useRouter();
  const tUsers = useTranslations("admin.users");
  const [isPending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState<"twoFactor" | "sessions" | null>(null);

  function handleConfirm() {
    const action = confirming;
    if (!action) return;
    startTransition(async () => {
      const result = action === "twoFactor" ? await adminDisableTwoFactor(userId) : await adminRevokeUserSessions(userId);
      setConfirming(null);
      if (!result.ok) {
        toast.error(t(`error.${result.error}`));
        return;
      }
      router.refresh();
      toast.success(t(action === "twoFactor" ? "disableTwoFactorSuccess" : "revokeSessionsSuccess"));
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("heading")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">{t("password")}</span>
          <ActiveStatusBadge active={methods.hasPassword} activeLabel={t("set")} inactiveLabel={t("notSet")} />
        </div>

        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">{t("twoFactor")}</span>
          <div className="flex items-center gap-2">
            <ActiveStatusBadge active={methods.twoFactorEnabled} activeLabel={t("enabled")} inactiveLabel={t("disabled")} />
            {canManage && methods.twoFactorEnabled && (
              <Button variant="outline" size="sm" disabled={isPending} onClick={() => setConfirming("twoFactor")}>
                {t("disableTwoFactorButton")}
              </Button>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">{t("passkeys")}</span>
          <span>{t("passkeyCount", { count: methods.passkeyCount })}</span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">{t("oauthAccounts")}</span>
          {methods.oauthAccounts.length === 0 ? (
            <span className="text-muted-foreground">{t("none")}</span>
          ) : (
            <div className="flex flex-wrap justify-end gap-1">
              {methods.oauthAccounts.map((a) => (
                <Badge key={a.provider} variant="outline">
                  {a.provider}: {a.providerUsername ?? "-"}
                </Badge>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">{t("activeSessions")}</span>
          <div className="flex items-center gap-2">
            <span>{methods.activeSessionCount}</span>
            {canManage && methods.activeSessionCount > 0 && (
              <Button variant="outline" size="sm" disabled={isPending} onClick={() => setConfirming("sessions")}>
                {t("revokeSessionsButton")}
              </Button>
            )}
          </div>
        </div>
      </CardContent>

      <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && !isPending && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirming === "twoFactor" ? t("disableTwoFactorButton") : t("revokeSessionsButton")}</AlertDialogTitle>
            <AlertDialogDescription>{confirming === "twoFactor" ? t("disableTwoFactorConfirm") : t("revokeSessionsConfirm")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>{tUsers("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={isPending}
              onClick={(e) => {
                e.preventDefault();
                handleConfirm();
              }}
            >
              {confirming === "twoFactor" ? t("disableTwoFactorButton") : t("revokeSessionsButton")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
