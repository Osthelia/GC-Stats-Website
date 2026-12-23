/**
 * GC-Stats - user-reports-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@osthelia/dashboard-ui/components/card";
import { ReportStatusBadge } from "@/components/admin/report-status-badge";
import type { AdminUserReportReceivedRow, AdminUserReportSubmittedRow } from "@/lib/admin-user-detail";

/** Reports received and submitted, side by side. */
export async function UserReportsPanel({ received, submitted }: { received: AdminUserReportReceivedRow[]; submitted: AdminUserReportSubmittedRow[] }) {
  const t = await getTranslations("admin.users.reportsPanel");

  return (
    <Card className="sm:col-span-2">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div>
          <p className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("received")}</p>
          {received.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("emptyReceived")}</p>
          ) : (
            <div className="-mx-2.5 flex flex-col gap-0.5">
              {received.map((r) => (
                <Link
                  key={r.id}
                  href="/admin/reports"
                  className="flex items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-sm transition-colors hover:bg-accent active:translate-y-px"
                >
                  <div className="min-w-0">
                    <span>{r.category}</span>
                    <span className="ml-2 truncate text-muted-foreground">{r.reason}</span>
                  </div>
                  <ReportStatusBadge status={r.status} />
                </Link>
              ))}
            </div>
          )}
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("submitted")}</p>
          {submitted.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("emptySubmitted")}</p>
          ) : (
            <div className="-mx-2.5 flex flex-col gap-0.5">
              {submitted.map((r) => (
                <Link
                  key={r.id}
                  href="/admin/reports"
                  className="flex items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-sm transition-colors hover:bg-accent active:translate-y-px"
                >
                  <div className="min-w-0">
                    <span className="truncate">{r.reportedUsername ?? "-"}</span>
                    <span className="ml-2 truncate text-muted-foreground">{r.category}</span>
                  </div>
                  <ReportStatusBadge status={r.status} />
                </Link>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
