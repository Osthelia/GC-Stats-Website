/**
 * GC-Stats - user-sanctions-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@osthelia/dashboard-ui/components/card";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { SanctionTypeBadge } from "@/components/admin/sanction-type-badge";
import { SanctionStatusBadge } from "@/components/admin/sanction-status-badge";
import { SanctionDialog } from "@/components/admin/sanction-dialog";
import type { AdminUserSanctionRow } from "@/lib/admin-user-detail";
import { FormattedDate } from "@/components/formatted-date";
import { GAME_INFO } from "@gc-stats/db/game";

/** Sanctions of the user, with the button to issue a new one. */
export function UserSanctionsPanel({
  userId,
  username,
  sanctions,
  canIssue,
}: {
  userId: string;
  username: string | null;
  sanctions: AdminUserSanctionRow[];
  canIssue: boolean;
}) {
  const t = useTranslations("admin.users.sanctionsPanel");
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle>{t("title")}</CardTitle>
        {canIssue && (
          <Button size="sm" variant="outline" className="text-destructive hover:text-destructive" onClick={() => setDialogOpen(true)}>
            {t("issueSanction")}
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {sanctions.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <div className="-mx-2 flex flex-col gap-0.5">
            {sanctions.map((s) => (
              <Link
                key={s.id}
                href="/admin/sanctions"
                className="flex items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-sm transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-px"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <SanctionTypeBadge type={s.type} />
                  <span className="truncate text-muted-foreground">{s.reason}</span>
                </div>
                <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                  {s.teamName && <span>{s.teamGame ? `${s.teamName} (${GAME_INFO[s.teamGame].shortName})` : s.teamName}</span>}
                  <span>{s.endsAt ? <FormattedDate date={s.endsAt} /> : t("permanent")}</span>
                  <SanctionStatusBadge status={s.status} />
                </div>
              </Link>
            ))}
          </div>
        )}
      </CardContent>

      {canIssue && <SanctionDialog open={dialogOpen} onOpenChange={setDialogOpen} initialUser={{ id: userId, username }} />}
    </Card>
  );
}
