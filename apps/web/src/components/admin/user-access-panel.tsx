/**
 * GC-Stats - user-access-panel
 *
 * Grants or removes a personal access (news author, Data Explorer).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@osthelia/dashboard-ui/components/card";
import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { setUserAuthorAccess, setUserDataExplorerAccess } from "@/actions/admin-user-detail";

/**
 * Individual "can author news" grant — independent of any organization
 * (the other way to get it is through an organization's own
 * organization.news.edit/publish permission, see /dashboard's role/
 * permission matrix).
 */
const ACCESS = { author: setUserAuthorAccess, dataExplorer: setUserDataExplorerAccess };

export function UserAccessPanel({ kind, userId, granted, canManage }: { kind: keyof typeof ACCESS; userId: string; granted: boolean; canManage: boolean }) {
  // Both written out: the unused keys check cannot follow a built namespace.
  const author = useTranslations("admin.users.author");
  const dataExplorer = useTranslations("admin.users.dataExplorer");
  const t = kind === "author" ? author : dataExplorer;
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function handleToggle() {
    startTransition(async () => {
      const result = await ACCESS[kind](userId, !granted);
      if (!result.ok) {
        toast.error(t("error.notFound"));
        return;
      }
      router.refresh();
      toast.success(granted ? t("revokeSuccess") : t("grantSuccess"));
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("heading")}</CardTitle>
        <CardDescription>{t("hint")}</CardDescription>
      </CardHeader>
      <CardContent className="flex items-center justify-between gap-3">
        <ActiveStatusBadge active={granted} activeLabel={t("statusGranted")} inactiveLabel={t("statusNotGranted")} />
        {canManage && (
          <Button variant="outline" size="sm" disabled={isPending} onClick={handleToggle}>
            {granted ? t("revokeButton") : t("grantButton")}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
